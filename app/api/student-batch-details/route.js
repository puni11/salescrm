import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getServerSession } from "next-auth";
import clientPromise from "@/lib/mongodb";
import { authOptions } from "@/lib/authOptions";

export const dynamic = "force-dynamic";

const idString = (value) => value?.toString?.() || "";

const fail = (message, status) =>
  NextResponse.json({ success: false, message }, { status });

const formatStudent = (student) => ({
  id: idString(student._id),
  name: student.name || "",
  phone: student.phone || "",
  email: student.email || "",
  status: student.status || "",
});

function feeSummary(assignment) {
  const payments = Array.isArray(assignment.payments) ? assignment.payments : [];

  const legacyPaid =
    Number(
      assignment.legacyPaidFee ??
        (assignment.payments ? 0 : assignment.paidFee)
    ) || 0;

  const totalFee = Number(assignment.totalFee) || 0;
  const paidFee = payments.reduce(
    (sum, payment) => sum + (Number(payment.amount) || 0),
    legacyPaid
  );
  const badDebt = Number(assignment.badDebt?.amount) || 0;
  const balanceDue = Math.max(totalFee - paidFee - badDebt, 0);

  let paymentStatus = "due";
  if (badDebt > 0) paymentStatus = "bad debt";
  else if (totalFee > 0 && paidFee >= totalFee) paymentStatus = "paid";
  else if (paidFee > 0) paymentStatus = "partial";

  return {
    totalFee,
    paidFee,
    balanceDue,
    badDebt,
    badDebtMarkedAt: assignment.badDebt?.markedAt || null,
    paymentStatus,
  };
}

export async function GET(req) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return fail("Access Denied", 401);

    const { searchParams } = new URL(req.url);
    const studentId = searchParams.get("studentId");

    if (!studentId || !ObjectId.isValid(studentId)) {
      return fail("Invalid student ID", 400);
    }

    const client = await clientPromise;
    const db = client.db("sales");

    // 1. Student
    const student = await db
      .collection("dm")
      .findOne({ _id: new ObjectId(studentId) });

    if (!student) return fail("Student not found", 404);

    // 2. Batch assignments
    const assignments = await db
      .collection("student_batch_assignments")
      .find({ studentId: new ObjectId(studentId) })
      .sort({ assignedAt: -1 })
      .toArray();

    // 3. No batches yet
    if (!assignments.length) {
      return NextResponse.json({
        success: true,
        assigned: false,
        data: {
          student: formatStudent(student),
          assignments: [],
          totalAssignments: 0,
          batchSummary: { totalFee: 0, paidFee: 0, balanceDue: 0, badDebt: 0 },
        },
      });
    }

    // 4. Related IDs
    const toObjectIds = (values) =>
      [...new Set(values.map(idString))]
        .filter((id) => ObjectId.isValid(id))
        .map((id) => new ObjectId(id));

    const batchIds = toObjectIds(assignments.map((item) => item.batchId));

    // 5. Related data
    const [batches, tools, trainers] = await Promise.all([
      db.collection("batches").find({ _id: { $in: batchIds } }).toArray(),
      db.collection("tools").find({}).toArray(),
      db.collection("trainers").find({}).toArray(),
    ]);

    // Course IDs from both batches and assignments
    const courseIds = toObjectIds(
      [...batches, ...assignments].map((item) => item.courseId)
    );
    const courses = await db
      .collection("courses")
      .find({ _id: { $in: courseIds } })
      .toArray();

    // 6. Lookup maps
    const batchMap = new Map(batches.map((b) => [idString(b._id), b]));
    const toolMap = new Map(
      tools.map((t) => [
        idString(t._id),
        { id: idString(t._id), name: t.name || "Unnamed tool" },
      ])
    );
    const trainerMap = new Map(
      trainers.map((t) => [idString(t._id), t.name || "Unnamed trainer"])
    );
    const courseMap = new Map(
      courses.map((c) => [idString(c._id), c.name || "Unknown course"])
    );

    const toolById = (toolId) => {
      const id = idString(toolId);
      return toolMap.get(id) || { id, name: "Unknown tool" };
    };

    const formatToolTrainers = (list) =>
      (list || []).map((item) => ({
        toolId: idString(item.toolId),
        toolName: toolById(item.toolId).name,
        trainerId: idString(item.trainerId),
        trainerName:
          trainerMap.get(idString(item.trainerId)) || "Unknown trainer",
      }));

    // 7. Format each assignment
    const formattedAssignments = assignments.map((assignment) => {
      const batchId = idString(assignment.batchId);
      const batch = batchMap.get(batchId);
      const selectedToolIds = (assignment.toolIds || []).map(idString);

      return {
        id: idString(assignment._id),
        batchId,
        batchAvailable: Boolean(batch),
        mode: assignment.mode || "full_course",
        assignedAt: assignment.assignedAt || null,
        ...feeSummary(assignment),
        selectedToolIds,
        selectedTools: selectedToolIds.map(toolById),
        toolTrainerAssignments: formatToolTrainers(
          assignment.toolTrainerAssignments
        ),
        batch: batch
          ? {
              id: idString(batch._id),
              name: batch.name || "Unnamed batch",
              startingDate: batch.startingDate || null,
              status: batch.status || "upcoming",
              courseId: idString(batch.courseId),
              courseName:
                courseMap.get(idString(batch.courseId)) ||
                courseMap.get(idString(assignment.courseId)) ||
                "Unknown course",
              tools: (batch.tools || []).map(toolById),
              toolTrainerAssignments: formatToolTrainers(
                batch.toolTrainerAssignments
              ),
            }
          : null,
      };
    });

    // 8. Overall totals
    const batchSummary = formattedAssignments.reduce(
      (sum, item) => ({
        totalFee: sum.totalFee + item.totalFee,
        paidFee: sum.paidFee + item.paidFee,
        balanceDue: sum.balanceDue + item.balanceDue,
        badDebt: sum.badDebt + item.badDebt,
      }),
      { totalFee: 0, paidFee: 0, balanceDue: 0, badDebt: 0 }
    );

    // 9. Response
    return NextResponse.json({
      success: true,
      assigned: true,
      data: {
        student: formatStudent(student),
        totalAssignments: formattedAssignments.length,
        batchSummary,
        assignments: formattedAssignments,
      },
    });
  } catch (error) {
    console.error("Student batch details error:", error);
    return fail(error.message || "Failed to fetch batch details", 500);
  }
}