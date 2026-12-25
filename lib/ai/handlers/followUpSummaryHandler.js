
import { ObjectId } from "mongodb";

import clientPromise from "@/lib/mongodb";

import { requireAIPermission } from "@/lib/ai/security/requireAIPermission";

const TERMINAL_STATUSES = [
  "completed",
  "done",
  "cancelled",
  "canceled",
];

const TIMEZONE = "Asia/Kolkata";
const IST_OFFSET = 5.5 * 60 * 60 * 1000;

function getISTDayRange(date = new Date()) {
  const istNow = new Date(date.getTime() + IST_OFFSET);

  const year = istNow.getUTCFullYear();
  const month = istNow.getUTCMonth();
  const day = istNow.getUTCDate();

  const start = new Date(
    Date.UTC(year, month, day, 0, 0, 0, 0) - IST_OFFSET
  );

  const nextDay = new Date(
    Date.UTC(year, month, day + 1, 0, 0, 0, 0) - IST_OFFSET
  );

  const dateString = [
    year,
    String(month + 1).padStart(2, "0"),
    String(day).padStart(2, "0"),
  ].join("-");

  return {
    start,
    nextDay,
    dateString,
  };
}

function getFollowUpDate(value) {
  if (!value) return null;

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
}

function createEmptySummary() {
  return {
    total: 0,
    overdue: 0,
    dueToday: 0,
    upcoming: 0,
    withoutDate: 0,
    statusBreakdown: {},
  };
}

function addRecordToSummary(summary, record, start, nextDay) {
  const status = String(record.status || "unknown").toLowerCase();

  summary.total++;

  summary.statusBreakdown[status] =
    (summary.statusBreakdown[status] || 0) + 1;

  const followUpDate = getFollowUpDate(record.followUpDate);

  if (!followUpDate) {
    summary.withoutDate++;
    return;
  }

  if (followUpDate < start) {
    summary.overdue++;
  } else if (followUpDate < nextDay) {
    summary.dueToday++;
  } else {
    summary.upcoming++;
  }
}

export async function getFollowUpSummary({ user }) {
  console.log("[AI FOLLOWUP DEBUG] Handler started");

  if (!user?.id || !user?.role) {
    throw new Error("Authenticated user is required");
  }

  const role = String(user.role).toLowerCase();

  console.log("[AI FOLLOWUP DEBUG] User context:", {
    role,
    userIdValid: ObjectId.isValid(user.id),
  });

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

  const now = new Date();

  const {
    start,
    nextDay,
    dateString,
  } = getISTDayRange(now);

  console.log("[AI FOLLOWUP DEBUG] Date boundaries:", {
    currentUTC: now.toISOString(),
    currentIST: now.toLocaleString("en-IN", {
      timeZone: TIMEZONE,
    }),
    todayIST: dateString,
    startUTC: start.toISOString(),
    nextDayUTC: nextDay.toISOString(),
  });

  const pipeline = [
    {
      $lookup: {
        from: "dm",
        localField: "leadId",
        foreignField: "_id",
        as: "lead",
      },
    },
    {
      $unwind: "$lead",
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
    throw new Error(
      "This role cannot access follow-up records"
    );
  }

  pipeline.push({
    $project: {
      _id: 1,
      leadId: 1,
      status: 1,
      followUpDate: 1,
      followUpTime: 1,
      comment: 1,
      name: "$lead.name",
      phone: "$lead.phone",
      course: "$lead.course",
      leadStatus: "$lead.status",
    },
  });

  const records = await db
    .collection("followUp")
    .aggregate(pipeline)
    .toArray();

  const allRecords = createEmptySummary();

  const openRecords = {
    total: 0,
    overdue: 0,
    dueToday: 0,
    upcoming: 0,
    withoutDate: 0,
  };

  const todayRecords = records.filter((record) => {
    const date = getFollowUpDate(record.followUpDate);

    return date && date >= start && date < nextDay;
  });

  // DEBUG: Inspect actual MongoDB results.
  console.log("[AI FOLLOWUP DEBUG] Database results:", {
    totalMatchedRecords: records.length,
    todayMatchedRecords: todayRecords.length,

    sampleRecords: records.slice(0, 10).map((record) => ({
      id: record._id?.toString(),
      leadId: record.leadId?.toString(),
      name: record.name,
      followUpDate: record.followUpDate,
      followUpDateType: record.followUpDate?.constructor?.name,
      status: record.status,
    })),
  });

  for (const record of records) {
    addRecordToSummary(allRecords, record, start, nextDay);

    const status = String(record.status || "").toLowerCase();

    if (TERMINAL_STATUSES.includes(status)) {
      continue;
    }

    const date = getFollowUpDate(record.followUpDate);

    openRecords.total++;

    if (!date) {
      openRecords.withoutDate++;
    } else if (date < start) {
      openRecords.overdue++;
    } else if (date < nextDay) {
      openRecords.dueToday++;
    } else {
      openRecords.upcoming++;
    }
  }

  const result = {
    generatedAt: now.toISOString(),
    timezone: TIMEZONE,

    today: {
      date: dateString,
      total: todayRecords.length,
      records: todayRecords.map((record) => ({
        id: record._id.toString(),
        leadId: record.leadId?.toString() || null,
        name: record.name || "Unknown",
        phone: record.phone || null,
        course: record.course || null,
        leadStatus: record.leadStatus || null,
        followUpStatus: record.status || "unknown",
        followUpDate: record.followUpDate,
        followUpTime: record.followUpTime || null,
        comment: record.comment || "",
      })),
    },

    allRecords,
    openRecords,

    terminalStatusesExcludedFromOpenRecords:
      TERMINAL_STATUSES,
  };

  console.log("[AI FOLLOWUP DEBUG] Final summary:", {
    today: result.today.total,
    allRecords: result.allRecords,
    openRecords: result.openRecords,
  });

  return result;
}
