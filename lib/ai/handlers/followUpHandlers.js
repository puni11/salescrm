
import { ObjectId } from "mongodb";

import clientPromise from "@/lib/mongodb";

import { requireAIPermission } from "@/lib/ai/security/requireAIPermission";

const MAX_LIMIT = 100;

function parseDate(value, fieldName) {
  if (!value) return null;

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid ${fieldName}`);
  }

  return date;
}

function getDateRange(startDate, endDate) {
  const start = parseDate(startDate, "startDate");
  const end = parseDate(endDate, "endDate");

  if (start && end && start > end) {
    throw new Error("startDate cannot be after endDate");
  }

  return { start, end };
}

function serializeFollowUp(item) {
  const lead = item.lead?.[0] || {};

  return {
    id: String(item._id),
    leadId: item.leadId ? String(item.leadId) : null,
    leadName: lead.name || null,
    leadPhone: lead.phone || null,
    comment: item.comment || "",
    status: item.status || "unknown",
    followUpDate: item.followUpDate || null,
    createdAt: item.createdAt || null,
    updatedAt: item.updatedAt || null,
    assignedTo: lead.assignedTo?.name || null,
  };
}

export async function getFollowUps({ user, input = {} }) {
  if (!user?.id || !user?.role) {
    throw new Error("Authenticated user is required");
  }

  const role = String(user.role).toLowerCase();

  const permission =
    role === "admin"
      ? "followups.read.all"
      : "followups.read.own";

  await requireAIPermission(permission);

  if (!clientPromise) {
    throw new Error("MongoDB connection is not configured");
  }

  const client = await clientPromise;

  if (!client) {
    throw new Error("MongoDB client is unavailable");
  }

  const db = client.db("sales");

  const limit = Math.min(
    Math.max(Number(input.limit) || 25, 1),
    MAX_LIMIT
  );

  const { start, end } = getDateRange(
    input.startDate,
    input.endDate
  );

  const match = {};

  if (input.leadId) {
    if (!ObjectId.isValid(input.leadId)) {
      throw new Error("Invalid lead ID");
    }

    match.leadId = new ObjectId(input.leadId);
  }

  if (input.status) {
    match.status = {
      $regex: `^${String(input.status).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
      $options: "i",
    };
  }

  if (start || end) {
    match.followUpDate = {};

    if (start) {
      match.followUpDate.$gte = start;
    }

    if (end) {
      match.followUpDate.$lte = end;
    }
  }

  const pipeline = [
    { $match: match },

    {
      $lookup: {
        from: "dm",
        localField: "leadId",
        foreignField: "_id",
        as: "lead",
      },
    },

    {
      $unwind: {
        path: "$lead",
        preserveNullAndEmptyArrays: false,
      },
    },
  ];

  if (role === "counsellor") {
    if (!ObjectId.isValid(user.id)) {
      throw new Error("Invalid counsellor identity");
    }

    pipeline.push({
      $match: {
        "lead.assignedTo._id": new ObjectId(user.id),
      },
    });
  } else if (role !== "admin") {
    throw new Error("This role cannot access follow-up records");
  }

  pipeline.push(
    { $sort: { followUpDate: 1, _id: 1 } },
    { $limit: limit },
    {
      $project: {
        _id: 1,
        leadId: 1,
        comment: 1,
        status: 1,
        followUpDate: 1,
        createdAt: 1,
        updatedAt: 1,
        "lead.name": 1,
        "lead.phone": 1,
        "lead.assignedTo.name": 1,
      },
    }
  );

  const records = await db
    .collection("followUp")
    .aggregate(pipeline)
    .toArray();

  return {
    totalReturned: records.length,
    limit,
    filters: {
      leadId: input.leadId || null,
      status: input.status || null,
      startDate: input.startDate || null,
      endDate: input.endDate || null,
    },
    followUps: records.map(serializeFollowUp),
  };
}
