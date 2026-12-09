import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";

const ASSIGNMENTS_DB = "sales";
const USERS_DB = "internal";
const CRM_DB = "sales";

const ASSIGNMENTS_COLLECTION = "student_batch_assignments";
const USERS_COLLECTION = "users";
const DM_COLLECTION = "dm";
const TARGETS_COLLECTION = "monthly_targets";
const SPLIT_COLLECTION = "targetSplit";

const TIMEZONE_OFFSET_MINUTES = 330; // Asia/Kolkata

// Admin authorization
async function checkAdmin() {
  const session = await getServerSession(authOptions);

  return session?.user?.role === "admin";
}

// Get month boundaries in India time
function getMonthRange(month) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);

  if (!match) {
    throw new Error("Invalid month. Use YYYY-MM");
  }

  const year = Number(match[1]);
  const monthNumber = Number(match[2]);

  const offset = TIMEZONE_OFFSET_MINUTES * 60 * 1000;

  const startDate = new Date(Date.UTC(year, monthNumber - 1, 1) - offset);
  const endDate = new Date(Date.UTC(year, monthNumber, 1) - offset);

  return { startDate, endDate };
}

function formatCurrency(amount) {
  return Math.round(amount || 0);
}

const r2 = (n) => Number((n || 0).toFixed(2));

// ⚠️ ADAPT TO YOUR SCHEMA (same helper as the counsellor API):
// reads assignment.paidAmount / receivedAmount, or sums assignment.payments[].amount
const receivedOf = (a) =>
  Number(a.paidAmount ?? a.receivedAmount) ||
  (Array.isArray(a.payments)
    ? a.payments.reduce((t, x) => t + (Number(x.amount) || 0), 0)
    : 0);

// GET /api/admin/monthly-targets/achievement?month=2026-12

export async function GET(request) {
  try {
    if (!(await checkAdmin())) {
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);

    const month =
      searchParams.get("month") ||
      new Date()
        .toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
        .slice(0, 7);

    const { startDate, endDate } = getMonthRange(month);

    const client = await clientPromise;

    const internalDb = client.db(ASSIGNMENTS_DB);
    const usersDb = client.db(USERS_DB);
    const crmDb = client.db(CRM_DB);

    // ------------------------------------------------
    // 1. Fetch all active counsellors
    // ------------------------------------------------

    const counsellors = await usersDb
      .collection(USERS_COLLECTION)
      .find(
        { role: "counsellor", isBlocked: { $ne: true } },
        { projection: { _id: 1, name: 1 } }
      )
      .sort({ name: 1 })
      .toArray();

    const nameOf = new Map(
      counsellors.map((c) => [c._id.toString(), c.name])
    );

    // ------------------------------------------------
    // 2. Fetch monthly targets
    // ------------------------------------------------

    const targets = await usersDb
      .collection(TARGETS_COLLECTION)
      .find({ month })
      .toArray();

    const targetMap = new Map();

    for (const target of targets) {
      targetMap.set(
        target.counsellorId.toString(),
        Number(target.amount) || 0
      );
    }

    // ------------------------------------------------
    // 3. Fetch qualifying student assignments
    // ------------------------------------------------

    const assignments = await internalDb
      .collection(ASSIGNMENTS_COLLECTION)
      .find(
        {
          assignedAt: { $gte: startDate, $lt: endDate },
          totalFee: { $gt: 0 },
        },
        {
          projection: {
            _id: 1,
            studentId: 1,
            totalFee: 1,
            assignedAt: 1,
            paidAmount: 1,
            receivedAmount: 1,
            payments: 1,
          },
        }
      )
      .sort({ assignedAt: 1, _id: 1 })
      .toArray();

    // ------------------------------------------------
    // 4. Remove duplicate students
    // One student = one achievement per month
    // First qualifying assignment is considered
    // ------------------------------------------------

    const uniqueAssignments = [];
    const seenStudents = new Set();

    for (const assignment of assignments) {
      if (!assignment.studentId) continue;

      const studentId = assignment.studentId.toString();

      if (seenStudents.has(studentId)) continue;

      seenStudents.add(studentId);

      const totalFee = Number(assignment.totalFee) || 0;

      uniqueAssignments.push({
        _id: assignment._id,
        studentId: assignment.studentId,
        totalFee,
        received: Math.min(receivedOf(assignment), totalFee),
        assignedAt: assignment.assignedAt,
      });
    }

    // ------------------------------------------------
    // 5. Fetch student details (sales.dm) and splits (targetSplit)
    // ------------------------------------------------

    const studentIds = uniqueAssignments
      .map((item) => item.studentId)
      .filter((id) => id instanceof ObjectId);

    const [students, splits] = await Promise.all([
      studentIds.length
        ? crmDb
            .collection(DM_COLLECTION)
            .find(
              { _id: { $in: studentIds } },
              { projection: { _id: 1, name: 1, assignedTo: 1 } }
            )
            .toArray()
        : [],
      uniqueAssignments.length
        ? usersDb
            .collection(SPLIT_COLLECTION)
            .find({ assignmentId: { $in: uniqueAssignments.map((a) => a._id) } })
            .toArray()
        : [],
    ]);

    const studentMap = new Map(
      students.map((student) => [student._id.toString(), student])
    );

    const splitMap = new Map(
      splits.map((s) => [s.assignmentId.toString(), s])
    );

    // ------------------------------------------------
    // 6. Calculate counsellor-wise achievements (split-aware)
    //
    // Owner counsellor  -> fee * (100 - split%)
    // Split counsellor  -> fee * split%
    // "No counsellor"   -> split portion is not credited to anyone
    // Received fees are split with the same percentage.
    // ------------------------------------------------

    const achievementMap = new Map();

    const getRecord = (counsellorId) => {
      if (!achievementMap.has(counsellorId)) {
        achievementMap.set(counsellorId, {
          achievement: 0,
          received: 0,
          splitGiven: 0,
          splitReceived: 0,
          students: [],
        });
      }
      return achievementMap.get(counsellorId);
    };

    let unallocatedSplit = 0;

    for (const assignment of uniqueAssignments) {
      const studentId = assignment.studentId.toString();
      const student = studentMap.get(studentId);

      if (!student?.assignedTo?._id) continue;

      const ownerId = student.assignedTo._id.toString();
      const split = splitMap.get(assignment._id.toString());

      const pct = split?.splitPercentage || 0;
      const splitToId = split?.splitCounsellorId?.toString() || null;

      const fee = assignment.totalFee;
      const ownerCredit = r2((fee * (100 - pct)) / 100);
      const ownerReceived = r2((assignment.received * (100 - pct)) / 100);

      const base = {
        assignmentId: assignment._id.toString(),
        studentId,
        studentName: student.name || "Unknown",
        totalFee: fee,
        assignedAt: assignment.assignedAt,
      };

      // Owner share
      const owner = getRecord(ownerId);
      owner.achievement += ownerCredit;
      owner.received += ownerReceived;
      owner.splitGiven += fee - ownerCredit;
      owner.students.push({
        ...base,
        type: "own",
        creditedAmount: ownerCredit,
        receivedAmount: ownerReceived,
        pendingAmount: r2(Math.max(ownerCredit - ownerReceived, 0)),
        split: split
          ? {
              percentage: pct,
              counsellorId: splitToId,
              counsellorName: splitToId
                ? nameOf.get(splitToId) || "Unknown"
                : "No counsellor",
            }
          : null,
      });

      if (!split) continue;

      // Split share
      if (!splitToId) {
        unallocatedSplit += fee - ownerCredit; // no counsellor
      } else if (splitToId !== ownerId) {
        const splitCredit = r2((fee * pct) / 100);
        const splitReceivedAmt = r2((assignment.received * pct) / 100);

        const receiver = getRecord(splitToId);
        receiver.achievement += splitCredit;
        receiver.received += splitReceivedAmt;
        receiver.splitReceived += splitCredit;
        receiver.students.push({
          ...base,
          type: "received",
          fromCounsellorId: ownerId,
          fromCounsellorName: nameOf.get(ownerId) || "Unknown",
          creditedAmount: splitCredit,
          receivedAmount: splitReceivedAmt,
          pendingAmount: r2(Math.max(splitCredit - splitReceivedAmt, 0)),
          split: {
            percentage: pct,
            counsellorId: splitToId,
            counsellorName: nameOf.get(splitToId) || "Unknown",
          },
        });
      }
    }

    // ------------------------------------------------
    // 7. Build final counsellor report
    // ------------------------------------------------

    const counsellorStats = counsellors.map((counsellor) => {
      const counsellorId = counsellor._id.toString();

      const target = targetMap.get(counsellorId) || 0;

      const achievementData = achievementMap.get(counsellorId) || {
        achievement: 0,
        received: 0,
        splitGiven: 0,
        splitReceived: 0,
        students: [],
      };

      const achievement = achievementData.achievement;
      const received = achievementData.received;
      const pending = Math.max(achievement - received, 0);

      const percentage = target > 0 ? (achievement / target) * 100 : 0;
      const collectionPercentage =
        achievement > 0 ? (received / achievement) * 100 : 0;

      const remaining = Math.max(target - achievement, 0);

      return {
        counsellorId,
        counsellorName: counsellor.name,

        target,

        achievement: formatCurrency(achievement),

        received: formatCurrency(received),

        pending: formatCurrency(pending),

        collectionPercentage: Number(collectionPercentage.toFixed(2)),

        remaining: formatCurrency(remaining),

        percentage: Number(percentage.toFixed(2)),

        studentCount: achievementData.students.length,

        splitGiven: formatCurrency(achievementData.splitGiven),

        splitReceived: formatCurrency(achievementData.splitReceived),

        targetAssigned: target > 0,

        targetAchieved: target > 0 && achievement >= target,

        status:
          target === 0
            ? "target_not_assigned"
            : achievement >= target
              ? "achieved"
              : "pending",

        students: achievementData.students,
      };
    });

    // ------------------------------------------------
    // 8. Overall dashboard statistics
    // ------------------------------------------------

    const totalCounsellors = counsellorStats.length;

    const totalTarget = counsellorStats.reduce((sum, i) => sum + i.target, 0);

    const totalAchievement = counsellorStats.reduce(
      (sum, i) => sum + i.achievement,
      0
    );

    const totalReceived = counsellorStats.reduce(
      (sum, i) => sum + i.received,
      0
    );

    const totalPending = counsellorStats.reduce(
      (sum, i) => sum + i.pending,
      0
    );

    const achievedCounsellors = counsellorStats.filter(
      (i) => i.targetAchieved
    ).length;

    const pendingCounsellors = counsellorStats.filter(
      (i) => i.targetAssigned && !i.targetAchieved
    ).length;

    const targetNotAssigned = counsellorStats.filter(
      (i) => !i.targetAssigned
    ).length;

    const totalStudents = counsellorStats.reduce(
      (sum, i) => sum + i.studentCount,
      0
    );

    const overallPercentage =
      totalTarget > 0 ? (totalAchievement / totalTarget) * 100 : 0;

    const overallCollectionPercentage =
      totalAchievement > 0 ? (totalReceived / totalAchievement) * 100 : 0;

    const totalRemaining = Math.max(totalTarget - totalAchievement, 0);

    // ------------------------------------------------
    // 9. Response
    // ------------------------------------------------

    return NextResponse.json({
      success: true,

      month,

      period: {
        startDate,
        endDate: new Date(endDate.getTime() - 1),
        timezone: "Asia/Kolkata",
      },

      summary: {
        totalCounsellors,

        achievedCounsellors,

        pendingCounsellors,

        targetNotAssigned,

        totalStudents,

        totalTarget: formatCurrency(totalTarget),

        totalAchievement: formatCurrency(totalAchievement),

        totalReceived: formatCurrency(totalReceived),

        totalPending: formatCurrency(totalPending),

        // split portions given to "No counsellor" (not credited to anyone)
        unallocatedSplit: formatCurrency(unallocatedSplit),

        totalRemaining: formatCurrency(totalRemaining),

        overallPercentage: Number(overallPercentage.toFixed(2)),

        overallCollectionPercentage: Number(
          overallCollectionPercentage.toFixed(2)
        ),
      },

      data: counsellorStats,
    });
  } catch (error) {
    console.error("Monthly achievement API error:", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to calculate monthly achievement",
      },
      { status: 500 }
    );
  }
}