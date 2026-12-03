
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

  const startDate = new Date(
    Date.UTC(year, monthNumber - 1, 1) - offset
  );

  const endDate = new Date(
    Date.UTC(year, monthNumber, 1) - offset
  );

  return { startDate, endDate };
}

function formatCurrency(amount) {
  return Math.round(amount || 0);
}

// GET /api/admin/monthly-targets/achievement?month=2026-12

export async function GET(request) {
  try {
    if (!(await checkAdmin())) {
      return NextResponse.json(
        {
          success: false,
          message: "Unauthorized access",
        },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);

    const month =
      searchParams.get("month") ||
      new Date().toLocaleDateString("en-CA", {
        timeZone: "Asia/Kolkata",
      }).slice(0, 7);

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
        {
          role: "counsellor",
          isBlocked: { $ne: true },
        },
        {
          projection: {
            _id: 1,
            name: 1,
          },
        }
      )
      .sort({ name: 1 })
      .toArray();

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
          assignedAt: {
            $gte: startDate,
            $lt: endDate,
          },
          totalFee: { $gt: 0 },
        },
        {
          projection: {
            _id: 1,
            studentId: 1,
            totalFee: 1,
            assignedAt: 1,
          },
        }
      )
      .sort({
        assignedAt: 1,
        _id: 1,
      })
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

      uniqueAssignments.push({
        studentId: assignment.studentId,
        totalFee: Number(assignment.totalFee) || 0,
        assignedAt: assignment.assignedAt,
      });
    }

    // ------------------------------------------------
    // 5. Fetch student details from sales.dm
    // ------------------------------------------------

    const studentIds = uniqueAssignments
      .map((item) => item.studentId)
      .filter((id) => id instanceof ObjectId);

    const students = studentIds.length
      ? await crmDb
          .collection(DM_COLLECTION)
          .find(
            {
              _id: { $in: studentIds },
            },
            {
              projection: {
                _id: 1,
                name: 1,
                assignedTo: 1,
              },
            }
          )
          .toArray()
      : [];

    const studentMap = new Map(
      students.map((student) => [
        student._id.toString(),
        student,
      ])
    );

    // ------------------------------------------------
    // 6. Calculate counsellor-wise achievements
    // ------------------------------------------------

    const achievementMap = new Map();

    for (const assignment of uniqueAssignments) {
      const studentId = assignment.studentId.toString();

      const student = studentMap.get(studentId);

      if (!student?.assignedTo?._id) continue;

      const counsellorId = student.assignedTo._id.toString();

      if (!achievementMap.has(counsellorId)) {
        achievementMap.set(counsellorId, {
          achievement: 0,
          studentCount: 0,
          students: [],
        });
      }

      const record = achievementMap.get(counsellorId);

      record.achievement += assignment.totalFee;
      record.studentCount += 1;

      record.students.push({
        studentId,
        studentName: student.name || "Unknown",
        totalFee: assignment.totalFee,
        assignedAt: assignment.assignedAt,
      });
    }

    // ------------------------------------------------
    // 7. Build final counsellor report
    // ------------------------------------------------

    const counsellorStats = counsellors.map((counsellor) => {
      const counsellorId = counsellor._id.toString();

      const target = targetMap.get(counsellorId) || 0;

      const achievementData =
        achievementMap.get(counsellorId) || {
          achievement: 0,
          studentCount: 0,
          students: [],
        };

      const achievement = achievementData.achievement;

      const percentage =
        target > 0
          ? (achievement / target) * 100
          : 0;

      const remaining = Math.max(target - achievement, 0);

      return {
        counsellorId,
        counsellorName: counsellor.name,

        target,

        achievement: formatCurrency(achievement),

        remaining: formatCurrency(remaining),

        percentage: Number(percentage.toFixed(2)),

        studentCount: achievementData.studentCount,

        targetAssigned: target > 0,

        targetAchieved:
          target > 0 && achievement >= target,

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

    const totalTarget = counsellorStats.reduce(
      (sum, item) => sum + item.target,
      0
    );

    const totalAchievement = counsellorStats.reduce(
      (sum, item) => sum + item.achievement,
      0
    );

    const achievedCounsellors = counsellorStats.filter(
      (item) => item.targetAchieved
    ).length;

    const pendingCounsellors = counsellorStats.filter(
      (item) =>
        item.targetAssigned && !item.targetAchieved
    ).length;

    const targetNotAssigned = counsellorStats.filter(
      (item) => !item.targetAssigned
    ).length;

    const totalStudents = counsellorStats.reduce(
      (sum, item) => sum + item.studentCount,
      0
    );

    const overallPercentage =
      totalTarget > 0
        ? (totalAchievement / totalTarget) * 100
        : 0;

    const totalRemaining = Math.max(
      totalTarget - totalAchievement,
      0
    );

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

        totalRemaining: formatCurrency(totalRemaining),

        overallPercentage: Number(
          overallPercentage.toFixed(2)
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
