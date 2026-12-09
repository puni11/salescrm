import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";

const SALES_DB = "sales";
const INTERNAL_DB = "internal";
const COUNSELLOR_CAN_SPLIT = true; // false => only admin can create/remove splits
const IST = 330 * 60 * 1000;

const fail = ([message, status]) =>
  NextResponse.json({ success: false, message }, { status });

// Auth + load the assignment and the counsellor who currently owns the student
async function guard(assignmentId, client) {
  const session = await getServerSession(authOptions);
  const u = session?.user;
  if (!u) return { error: ["Unauthorized", 401] };

  const isAdmin = u.role === "admin";
  const userId = String(u.id || u._id || "");
  if (!isAdmin && !(u.role === "counsellor" && COUNSELLOR_CAN_SPLIT)) {
    return { error: ["Access denied", 403] };
  }
  if (!ObjectId.isValid(assignmentId)) {
    return { error: ["Invalid assignmentId", 400] };
  }

  const db = client.db(SALES_DB);
  const assignment = await db
    .collection("student_batch_assignments")
    .findOne({ _id: new ObjectId(assignmentId) });
  if (!assignment) return { error: ["Assignment not found", 404] };

  const student = await db
    .collection("dm")
    .findOne({ _id: assignment.studentId }, { projection: { assignedTo: 1 } });
  const ownerId = student?.assignedTo?._id?.toString() || null;

  if (!isAdmin && ownerId !== userId) {
    return { error: ["You can split only your own students", 403] };
  }
  return { assignment, ownerId, userId };
}

// POST { assignmentId, splitCounsellorId (id | null), splitPercentage }
export async function POST(request) {
  try {
    const { assignmentId, splitCounsellorId = null, splitPercentage } =
      await request.json();

    const pct = Number(splitPercentage);
    if (!(pct > 0 && pct <= 100)) {
      return fail(["Split percentage must be between 0 and 100", 400]);
    }
    if (splitCounsellorId && !ObjectId.isValid(splitCounsellorId)) {
      return fail(["Invalid counsellor", 400]);
    }

    const client = await clientPromise;
    const g = await guard(assignmentId, client);
    if (g.error) return fail(g.error);

    if (splitCounsellorId) {
      if (splitCounsellorId === g.ownerId) {
        return fail(["Cannot split with the same counsellor", 400]);
      }
      const exists = await client
        .db(INTERNAL_DB)
        .collection("users")
        .findOne(
          { _id: new ObjectId(splitCounsellorId), role: "counsellor" },
          { projection: { _id: 1 } }
        );
      if (!exists) return fail(["Counsellor not found", 404]);
    }

    const a = g.assignment;
    const fee = Number(a.totalFee) || 0;
    const now = new Date();

    // One split per student_batch_assignment (upsert)
    await client
      .db(INTERNAL_DB)
      .collection("targetSplit")
      .updateOne(
        { assignmentId: a._id },
        {
          $set: {
            studentId: a.studentId,
            month: new Date(a.assignedAt.getTime() + IST).toISOString().slice(0, 7),
            ownerCounsellorId: g.ownerId ? new ObjectId(g.ownerId) : null,
            splitCounsellorId: splitCounsellorId ? new ObjectId(splitCounsellorId) : null, // null = no counsellor
            splitPercentage: pct,
            splitAmount: Math.round((fee * pct) / 100),
            updatedBy: g.userId,
            updatedAt: now,
          },
          $setOnInsert: { createdBy: g.userId, createdAt: now },
        },
        { upsert: true }
      );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Split save error:", error);
    return fail([error.message || "Failed to save split", 500]);
  }
}

// DELETE ?assignmentId=...
export async function DELETE(request) {
  try {
    const assignmentId = new URL(request.url).searchParams.get("assignmentId");
    const client = await clientPromise;
    const g = await guard(assignmentId, client);
    if (g.error) return fail(g.error);

    await client
      .db(INTERNAL_DB)
      .collection("targetSplit")
      .deleteOne({ assignmentId: g.assignment._id });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Split delete error:", error);
    return fail([error.message || "Failed to remove split", 500]);
  }
}