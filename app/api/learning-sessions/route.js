
import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getServerSession } from "next-auth";
import clientPromise from "@/lib/mongodb";
import { authOptions } from "@/lib/authOptions";

const COLLECTION = "learning_sessions";
const VALID_STATUSES = ["started", "completed"];
const PRIVILEGED_ROLES = ["admin", "trainerManager"];

async function getDb() {
  const client = await clientPromise;
  return client.db("sales");
}

async function getSessionUser() {
  const session = await getServerSession(authOptions);

  if (!session?.user?.id || !session?.user?.role) {
    return null;
  }

  return {
    id: String(session.user.id),
    trainerId: String(
      session.user.trainerId || session.user.id
    ),
    role: session.user.role,
  };
}

function jsonError(message, status = 400) {
  return NextResponse.json(
    { success: false, message },
    { status }
  );
}

function isPrivileged(user) {
  return PRIVILEGED_ROLES.includes(user.role);
}

function isValidId(id) {
  return typeof id === "string" && ObjectId.isValid(id);
}

function parseDate(value, fieldName) {
  if (!value) {
    return { error: `${fieldName} is required` };
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return { error: `Invalid ${fieldName}` };
  }

  return { data: date };
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function serializeSession(item) {
  return {
    ...item,
    _id: item._id.toString(),
    trainerId: item.trainerId.toString(),
    toolId: item.toolId.toString(),
    createdBy: item.createdBy?.toString() || null,
    updatedBy: item.updatedBy?.toString() || null,
  };
}

async function validateAssignment(db, trainerId, toolId) {
  const trainer = await db.collection("trainers").findOne({
    _id: new ObjectId(trainerId),
  });

  if (!trainer) {
    return { error: "Trainer not found" };
  }

  if (trainer.status !== "active") {
    return { error: "Cannot assign a session to an inactive trainer" };
  }

  const tool = await db.collection("tools").findOne({
    _id: new ObjectId(toolId),
  });

  if (!tool) {
    return { error: "Tool not found" };
  }

  if (tool.status !== "active") {
    return { error: "Cannot assign an inactive tool" };
  }

  return { trainer, tool };
}

// =====================================================
// GET: Fetch learning sessions
//
// /api/learning-sessions
// /api/learning-sessions?id=ID
// /api/learning-sessions?trainerId=ID
// /api/learning-sessions?toolId=ID
// /api/learning-sessions?status=started
// /api/learning-sessions?startDate=2026-12-01
// /api/learning-sessions?endDate=2026-12-31
// /api/learning-sessions?search=React
// /api/learning-sessions?page=1&limit=20
// =====================================================

export async function GET(request) {
  try {
    const user = await getSessionUser();

    if (!user) {
      return jsonError("Unauthorized", 401);
    }

    if (!PRIVILEGED_ROLES.includes(user.role) && user.role !== "trainer") {
      return jsonError("Forbidden", 403);
    }

    const db = await getDb();
    const collection = db.collection(COLLECTION);

    const { searchParams } = new URL(request.url);

    const id = searchParams.get("id");
    const trainerId = searchParams.get("trainerId");
    const toolId = searchParams.get("toolId");
    const status = searchParams.get("status");
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const search = searchParams.get("search")?.trim();

    const page = Math.max(
      1,
      Number.parseInt(searchParams.get("page") || "1", 10) || 1
    );

    const limit = Math.min(
      100,
      Math.max(
        1,
        Number.parseInt(searchParams.get("limit") || "20", 10) || 20
      )
    );

    // A trainer can only see their own sessions.
    if (user.role === "trainer") {
      if (!isValidId(user.trainerId)) {
        return jsonError("Invalid trainer session", 401);
      }

      if (id && !ObjectId.isValid(id)) {
        return jsonError("Invalid session ID");
      }

      const ownFilter = {
        trainerId: new ObjectId(user.trainerId),
      };

      if (id) {
        ownFilter._id = new ObjectId(id);
      }

      if (status) {
        if (!VALID_STATUSES.includes(status)) {
          return jsonError(
            "Status must be started or completed"
          );
        }

        ownFilter.status = status;
      }

      if (toolId) {
        if (!isValidId(toolId)) {
          return jsonError("Invalid tool ID");
        }

        ownFilter.toolId = new ObjectId(toolId);
      }

      if (startDate || endDate) {
        ownFilter.startDate = {};

        if (startDate) {
          const parsed = parseDate(startDate, "startDate");
          if (parsed.error) return jsonError(parsed.error);

          ownFilter.startDate.$gte = parsed.data;
        }

        if (endDate) {
          const parsed = parseDate(endDate, "endDate");
          if (parsed.error) return jsonError(parsed.error);

          const upperBound = new Date(parsed.data);
          upperBound.setUTCHours(23, 59, 59, 999);

          ownFilter.startDate.$lte = upperBound;
        }
      }

      if (search) {
        const regex = new RegExp(escapeRegex(search), "i");

        ownFilter.$or = [
          { toolName: regex },
          { note: regex },
        ];
      }

      if (id) {
        const item = await collection.findOne(ownFilter);

        if (!item) {
          return jsonError("Learning session not found", 404);
        }

        return NextResponse.json({
          success: true,
          data: serializeSession(item),
        });
      }

      const total = await collection.countDocuments(ownFilter);

      const data = await collection
        .find(ownFilter)
        .sort({ startDate: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray();

      return NextResponse.json({
        success: true,
        count: data.length,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        data: data.map(serializeSession),
      });
    }

    // Admin and trainerManager filters.
    const filter = {};

    if (id) {
      if (!isValidId(id)) {
        return jsonError("Invalid session ID");
      }

      filter._id = new ObjectId(id);
    }

    if (trainerId) {
      if (!isValidId(trainerId)) {
        return jsonError("Invalid trainer ID");
      }

      filter.trainerId = new ObjectId(trainerId);
    }

    if (toolId) {
      if (!isValidId(toolId)) {
        return jsonError("Invalid tool ID");
      }

      filter.toolId = new ObjectId(toolId);
    }

    if (status) {
      if (!VALID_STATUSES.includes(status)) {
        return jsonError(
          "Status must be started or completed"
        );
      }

      filter.status = status;
    }

    if (startDate || endDate) {
      filter.startDate = {};

      if (startDate) {
        const parsed = parseDate(startDate, "startDate");
        if (parsed.error) return jsonError(parsed.error);

        filter.startDate.$gte = parsed.data;
      }

      if (endDate) {
        const parsed = parseDate(endDate, "endDate");
        if (parsed.error) return jsonError(parsed.error);

        const upperBound = new Date(parsed.data);
        upperBound.setUTCHours(23, 59, 59, 999);

        filter.startDate.$lte = upperBound;
      }
    }

    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");

      filter.$or = [
        { trainerName: regex },
        { toolName: regex },
        { note: regex },
      ];
    }

    if (id) {
      const item = await collection.findOne(filter);

      if (!item) {
        return jsonError("Learning session not found", 404);
      }

      return NextResponse.json({
        success: true,
        data: serializeSession(item),
      });
    }

    const total = await collection.countDocuments(filter);

    const data = await collection
      .find(filter)
      .sort({ startDate: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray();

    return NextResponse.json({
      success: true,
      count: data.length,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      data: data.map(serializeSession),
    });

  } catch (error) {
    console.error("Get learning sessions error:", error);
    return jsonError("Failed to fetch learning sessions", 500);
  }
}

// =====================================================
// POST: Create a learning session
// Admin and trainerManager only
// =====================================================

export async function POST(request) {
  try {
    const user = await getSessionUser();

    if (!user) {
      return jsonError("Unauthorized", 401);
    }

    if (!isPrivileged(user)) {
      return jsonError("You are not allowed to create sessions", 403);
    }

    const body = await request.json();

    const trainerId = body.trainerId;
    const toolId = body.toolId;
    const note = typeof body.note === "string" ? body.note.trim() : "";

    if (!isValidId(trainerId)) {
      return jsonError("Valid trainer ID is required");
    }

    if (!isValidId(toolId)) {
      return jsonError("Valid tool ID is required");
    }

    if (note.length > 5000) {
      return jsonError("Note cannot exceed 5000 characters");
    }

    const start = parseDate(body.startDate, "startDate");
    if (start.error) return jsonError(start.error);

    const end = parseDate(body.endDate, "endDate");
    if (end.error) return jsonError(end.error);

    if (end.data < start.data) {
      return jsonError("End date cannot be before start date");
    }

    const status = body.status || "started";

    if (!VALID_STATUSES.includes(status)) {
      return jsonError("Status must be started or completed");
    }

    const db = await getDb();

    const assignment = await validateAssignment(
      db,
      trainerId,
      toolId
    );

    if (assignment.error) {
      return jsonError(assignment.error, 400);
    }

    const now = new Date();

    const document = {
      trainerId: new ObjectId(trainerId),
      trainerName: assignment.trainer.name,

      toolId: new ObjectId(toolId),
      toolName: assignment.tool.name,

      startDate: start.data,
      endDate: end.data,

      status,
      note,

      completedAt: status === "completed" ? now : null,

      createdBy: new ObjectId(user.id),
      updatedBy: new ObjectId(user.id),

      createdAt: now,
      updatedAt: now,
    };

    const result = await db
      .collection(COLLECTION)
      .insertOne(document);

    return NextResponse.json(
      {
        success: true,
        message: "Learning session created successfully",
        data: serializeSession({
          ...document,
          _id: result.insertedId,
        }),
      },
      { status: 201 }
    );

  } catch (error) {
    console.error("Create learning session error:", error);
    return jsonError("Failed to create learning session", 500);
  }
}

// =====================================================
// PATCH: Update learning session
//
// Admin / trainerManager:
// Can update trainer, tool, dates, note and status.
//
// Trainer:
// Can ONLY mark their own session as completed.
//
// =====================================================

export async function PATCH(request) {
  try {
    const user = await getSessionUser();

    if (!user) {
      return jsonError("Unauthorized", 401);
    }

    if (!isPrivileged(user) && user.role !== "trainer") {
      return jsonError("Forbidden", 403);
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!isValidId(id)) {
      return jsonError("A valid learning session ID is required");
    }

    const body = await request.json();
    const db = await getDb();
    const collection = db.collection(COLLECTION);

    const objectId = new ObjectId(id);

    const existing = await collection.findOne({
      _id: objectId,
    });

    if (!existing) {
      return jsonError("Learning session not found", 404);
    }

    // Trainer can only complete their own session.
    if (user.role === "trainer") {
      if (String(existing.trainerId) !== user.trainerId) {
        return jsonError("You cannot access this learning session", 403);
      }

      const allowedKeys = ["status"];

      const invalidKeys = Object.keys(body).filter(
        (key) => !allowedKeys.includes(key)
      );

      if (invalidKeys.length > 0) {
        return jsonError(
          "Trainers can only update the session status"
        );
      }

      if (body.status !== "completed") {
        return jsonError(
          "Trainers can only mark sessions as completed"
        );
      }

      if (existing.status === "completed") {
        return NextResponse.json({
          success: true,
          message: "Learning session is already completed",
          data: serializeSession(existing),
        });
      }

      const now = new Date();

      await collection.updateOne(
        {
          _id: objectId,
          trainerId: new ObjectId(user.trainerId),
          status: "started",
        },
        {
          $set: {
            status: "completed",
            completedAt: now,
            updatedAt: now,
          },
        }
      );

      const updated = await collection.findOne({
        _id: objectId,
      });

      return NextResponse.json({
        success: true,
        message: "Learning session marked as completed",
        data: serializeSession(updated),
      });
    }

    // Admin and trainerManager updates.
    const updates = {};

    const allowedKeys = [
      "trainerId",
      "toolId",
      "startDate",
      "endDate",
      "status",
      "note",
    ];

    const invalidKeys = Object.keys(body).filter(
      (key) => !allowedKeys.includes(key)
    );

    if (invalidKeys.length > 0) {
      return jsonError(
        `Invalid update fields: ${invalidKeys.join(", ")}`
      );
    }

    const trainerId =
      body.trainerId ?? String(existing.trainerId);

    const toolId =
      body.toolId ?? String(existing.toolId);

    if (!isValidId(trainerId)) {
      return jsonError("Invalid trainer ID");
    }

    if (!isValidId(toolId)) {
      return jsonError("Invalid tool ID");
    }

    const start = body.startDate !== undefined
      ? parseDate(body.startDate, "startDate")
      : { data: existing.startDate };

    if (start.error) return jsonError(start.error);

    const end = body.endDate !== undefined
      ? parseDate(body.endDate, "endDate")
      : { data: existing.endDate };

    if (end.error) return jsonError(end.error);

    if (end.data < start.data) {
      return jsonError("End date cannot be before start date");
    }

    const status = body.status ?? existing.status;

    if (!VALID_STATUSES.includes(status)) {
      return jsonError("Status must be started or completed");
    }

    let note = existing.note || "";

    if (body.note !== undefined) {
      if (typeof body.note !== "string") {
        return jsonError("Note must be a string");
      }

      note = body.note.trim();

      if (note.length > 5000) {
        return jsonError("Note cannot exceed 5000 characters");
      }
    }

    const assignment = await validateAssignment(
      db,
      trainerId,
      toolId
    );

    if (assignment.error) {
      return jsonError(assignment.error);
    }

    const now = new Date();

    updates.trainerId = new ObjectId(trainerId);
    updates.trainerName = assignment.trainer.name;

    updates.toolId = new ObjectId(toolId);
    updates.toolName = assignment.tool.name;

    updates.startDate = start.data;
    updates.endDate = end.data;

    updates.status = status;
    updates.note = note;

    updates.completedAt =
      status === "completed"
        ? existing.completedAt || now
        : null;

    updates.updatedBy = new ObjectId(user.id);
    updates.updatedAt = now;

    await collection.updateOne(
      { _id: objectId },
      { $set: updates }
    );

    const updated = await collection.findOne({
      _id: objectId,
    });

    return NextResponse.json({
      success: true,
      message: "Learning session updated successfully",
      data: serializeSession(updated),
    });

  } catch (error) {
    console.error("Update learning session error:", error);
    return jsonError("Failed to update learning session", 500);
  }
}

// =====================================================
// DELETE: Permanently delete a learning session
// Admin and trainerManager only
// =====================================================

export async function DELETE(request) {
  try {
    const user = await getSessionUser();

    if (!user) {
      return jsonError("Unauthorized", 401);
    }

    if (!isPrivileged(user)) {
      return jsonError("You are not allowed to delete sessions", 403);
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!isValidId(id)) {
      return jsonError("A valid learning session ID is required");
    }

    const db = await getDb();

    const result = await db.collection(COLLECTION).deleteOne({
      _id: new ObjectId(id),
    });

    if (!result.deletedCount) {
      return jsonError("Learning session not found", 404);
    }

    return NextResponse.json({
      success: true,
      message: "Learning session deleted successfully",
    });

  } catch (error) {
    console.error("Delete learning session error:", error);
    return jsonError("Failed to delete learning session", 500);
  }
}
