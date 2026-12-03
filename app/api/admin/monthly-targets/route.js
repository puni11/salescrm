
import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";

// Admin authorization
async function checkAdmin() {
  const session = await getServerSession(authOptions);

  if (!session?.user || session.user.role !== "admin") {
    return false;
  }

  return true;
}

const COLLECTION = "monthly_targets";

// GET: Fetch all targets or targets for a particular month
export async function GET(request) {
  try {
    if (!(await checkAdmin())) {
      return NextResponse.json(
        { success: false, message: "Unauthorized access" },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const month = searchParams.get("month");
    const counsellorId = searchParams.get("counsellorId");

    const client = await clientPromise;
    const db = client.db("internal");

    const filter = {};

    if (month) filter.month = month;

    if (counsellorId) {
      if (!ObjectId.isValid(counsellorId)) {
        return NextResponse.json(
          { success: false, message: "Invalid counsellor ID" },
          { status: 400 }
        );
      }

      filter.counsellorId = new ObjectId(counsellorId);
    }

    const targets = await db
      .collection(COLLECTION)
      .find(filter)
      .sort({ month: -1, counsellorName: 1 })
      .toArray();

    return NextResponse.json({
      success: true,
      count: targets.length,
      data: targets.map((target) => ({
        ...target,
        id: target._id.toString(),
        counsellorId: target.counsellorId.toString(),
      })),
    });
  } catch (error) {
    console.error("GET monthly targets error:", error);

    return NextResponse.json(
      { success: false, message: "Failed to fetch targets" },
      { status: 500 }
    );
  }
}

// POST: Create a monthly target
export async function POST(request) {
  try {
    if (!(await checkAdmin())) {
      return NextResponse.json(
        { success: false, message: "Unauthorized access" },
        { status: 403 }
      );
    }

    const body = await request.json();

    const { counsellorId, amount, month } = body;

    if (!counsellorId || amount === undefined || !month) {
      return NextResponse.json(
        {
          success: false,
          message: "Counsellor, amount and month are required",
        },
        { status: 400 }
      );
    }

    if (!ObjectId.isValid(counsellorId)) {
      return NextResponse.json(
        { success: false, message: "Invalid counsellor ID" },
        { status: 400 }
      );
    }

    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return NextResponse.json(
        { success: false, message: "Invalid month. Use YYYY-MM" },
        { status: 400 }
      );
    }

    const targetAmount = Number(amount);

    if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
      return NextResponse.json(
        { success: false, message: "Amount must be greater than zero" },
        { status: 400 }
      );
    }

    const client = await clientPromise;
    const db = client.db("internal");

    const counsellor = await db.collection("users").findOne({
      _id: new ObjectId(counsellorId),
      role: "counsellor",
      isBlocked: false,
    });

    if (!counsellor) {
      return NextResponse.json(
        { success: false, message: "Counsellor not found or blocked" },
        { status: 404 }
      );
    }

    const targets = db.collection(COLLECTION);

    // Prevent duplicate targets for the same counsellor and month
    const existingTarget = await targets.findOne({
      counsellorId: new ObjectId(counsellorId),
      month,
    });

    if (existingTarget) {
      return NextResponse.json(
        {
          success: false,
          message: "Target already exists for this counsellor and month",
        },
        { status: 409 }
      );
    }

    const now = new Date();

    const newTarget = {
      counsellorId: new ObjectId(counsellorId),
      counsellorName: counsellor.name,
      amount: targetAmount,
      month,
      createdAt: now,
      updatedAt: now,
    };

    const result = await targets.insertOne(newTarget);

    return NextResponse.json(
      {
        success: true,
        message: "Monthly target created successfully",
        data: {
          id: result.insertedId.toString(),
          ...newTarget,
          counsellorId: counsellorId,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST monthly target error:", error);

    return NextResponse.json(
      { success: false, message: "Failed to create target" },
      { status: 500 }
    );
  }
}

// PUT: Update an existing monthly target
export async function PUT(request) {
  try {
    if (!(await checkAdmin())) {
      return NextResponse.json(
        { success: false, message: "Unauthorized access" },
        { status: 403 }
      );
    }

    const body = await request.json();

    const { id, counsellorId, amount, month } = body;

    if (!id || !ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, message: "Valid target ID is required" },
        { status: 400 }
      );
    }

    const client = await clientPromise;
    const db = client.db("internal");
    const targets = db.collection(COLLECTION);

    const existingTarget = await targets.findOne({
      _id: new ObjectId(id),
    });

    if (!existingTarget) {
      return NextResponse.json(
        { success: false, message: "Target not found" },
        { status: 404 }
      );
    }

    const updateData = {};

    if (amount !== undefined) {
      const targetAmount = Number(amount);

      if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
        return NextResponse.json(
          { success: false, message: "Invalid target amount" },
          { status: 400 }
        );
      }

      updateData.amount = targetAmount;
    }

    const newCounsellorId = counsellorId
      ? counsellorId
      : existingTarget.counsellorId.toString();

    if (!ObjectId.isValid(newCounsellorId)) {
      return NextResponse.json(
        { success: false, message: "Invalid counsellor ID" },
        { status: 400 }
      );
    }

    if (counsellorId) {
      const counsellor = await db.collection("users").findOne({
        _id: new ObjectId(counsellorId),
        role: "counsellor",
        isBlocked: false,
      });

      if (!counsellor) {
        return NextResponse.json(
          { success: false, message: "Counsellor not found or blocked" },
          { status: 404 }
        );
      }

      updateData.counsellorId = new ObjectId(counsellorId);
      updateData.counsellorName = counsellor.name;
    }

    const newMonth = month !== undefined ? month : existingTarget.month;

    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(newMonth)) {
      return NextResponse.json(
        { success: false, message: "Invalid month. Use YYYY-MM" },
        { status: 400 }
      );
    }

    updateData.month = newMonth;

    // Prevent duplicate targets when changing counsellor or month
    const duplicate = await targets.findOne({
      _id: { $ne: new ObjectId(id) },
      counsellorId: new ObjectId(newCounsellorId),
      month: newMonth,
    });

    if (duplicate) {
      return NextResponse.json(
        {
          success: false,
          message: "Another target already exists for this counsellor and month",
        },
        { status: 409 }
      );
    }

    updateData.updatedAt = new Date();

    await targets.updateOne(
      { _id: new ObjectId(id) },
      { $set: updateData }
    );

    const updatedTarget = await targets.findOne({
      _id: new ObjectId(id),
    });

    return NextResponse.json({
      success: true,
      message: "Monthly target updated successfully",
      data: {
        ...updatedTarget,
        id: updatedTarget._id.toString(),
        counsellorId: updatedTarget.counsellorId.toString(),
      },
    });
  } catch (error) {
    console.error("PUT monthly target error:", error);

    return NextResponse.json(
      { success: false, message: "Failed to update target" },
      { status: 500 }
    );
  }
}

// DELETE: Delete a monthly target
export async function DELETE(request) {
  try {
    if (!(await checkAdmin())) {
      return NextResponse.json(
        { success: false, message: "Unauthorized access" },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id || !ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, message: "Valid target ID is required" },
        { status: 400 }
      );
    }

    const client = await clientPromise;
    const db = client.db("internal");

    const result = await db.collection(COLLECTION).deleteOne({
      _id: new ObjectId(id),
    });

    if (result.deletedCount === 0) {
      return NextResponse.json(
        { success: false, message: "Target not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Monthly target deleted successfully",
    });
  } catch (error) {
    console.error("DELETE monthly target error:", error);

    return NextResponse.json(
      { success: false, message: "Failed to delete target" },
      { status: 500 }
    );
  }
}
