import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";

const TZ = "Asia/Kolkata";
const TZ_OFFSET = "+05:30";
const KNOWN_TYPES = ["INCOMING", "OUTGOING", "MISSED", "REJECTED"];
const CALL_TYPE_MAP = { Inbound: "INCOMING", Outbound: "OUTGOING", Missed: "MISSED" };

const escapeRegex = (text) => text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, "\\$&");

const getDaysAgoSkippingSunday = (start, days) => {
  const d = new Date(start);
  let count = 0;
  while (count < days) {
    d.setDate(d.getDate() - 1);
    if (d.getDay() !== 0) count++;
  }
  return d;
};

// Indexed join on phone10 (uses dm's { phone10: 1, createdAt: -1 } index)
const leadLookup = [
  // Calls without a phone10 must not match leads that also lack one
  {
    $addFields: {
      phoneKey: {
        $cond: [{ $gt: ["$phone10", ""] }, "$phone10", "__none__"],
      },
    },
  },
  {
    $lookup: {
      from: "dm",
      localField: "phoneKey",
      foreignField: "phone10",
      pipeline: [
        { $sort: { createdAt: -1 } },
        { $limit: 1 },
        {
          $project: {
            name: 1, email: 1, phone: 1, course: 1, status: 1,
            assignedTo: 1, source: 1, createdAt: 1,
          },
        },
      ],
      as: "lead",
    },
  },
  { $unwind: { path: "$lead", preserveNullAndEmptyArrays: true } },
  { $project: { phoneKey: 0 } },
];

const duration = {
  $convert: { input: "$duration_seconds", to: "double", onError: 0, onNull: 0 },
};

const countIf = (condition) => ({ $sum: { $cond: [condition, 1, 0] } });

// One $group stage, used for the selected range and both trend windows
const statsGroup = {
  $group: {
    _id: null,
    totalCalls: { $sum: 1 },
    totalCallTime: { $sum: duration },
    averageCallTime: { $avg: duration },
    incomingCalls: countIf({ $eq: ["$call_type", "INCOMING"] }),
    outgoingCalls: countIf({ $eq: ["$call_type", "OUTGOING"] }),
    missedCalls: countIf({ $eq: ["$call_type", "MISSED"] }),
    rejectedCalls: countIf({ $eq: ["$call_type", "REJECTED"] }),
    otherCalls: countIf({ $not: [{ $in: ["$call_type", KNOWN_TYPES] }] }),
    unregisteredCalls: countIf({ $not: ["$lead._id"] }),
  },
};

const calcTrend = (current = 0, previous = 0) => {
  if (previous > 0) return Number((((current - previous) / previous) * 100).toFixed(2));
  return current > 0 ? 100 : 0;
};

export async function GET(req, { params }) {
  try {
    const { id } = await params;
    if (!id) {
      return NextResponse.json(
        { success: false, message: "Counsellor ID is required" },
        { status: 400 }
      );
    }

    const { searchParams } = new URL(req.url);
    const page = Math.max(1, parseInt(searchParams.get("page"), 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get("pageSize"), 10) || 20));
    const search = searchParams.get("search")?.trim() || "";
    const course = searchParams.get("course") || "";
    const callType = searchParams.get("callType") || "";
    const status = searchParams.get("status") || "";
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const minDuration = searchParams.get("minDuration");
    const maxDuration = searchParams.get("maxDuration");
    const sortBy = searchParams.get("sortBy") || "call_time";
    const sortOrder = searchParams.get("sortOrder") === "asc" ? 1 : -1;

    const fourDaysAgo = getDaysAgoSkippingSunday(new Date(), 4);
    const eightDaysAgo = getDaysAgoSkippingSunday(fourDaysAgo, 4);

    // Selected date range, read as Indian time
    const range = {};
    if (from) range.$gte = new Date(`${from}T00:00:00.000${TZ_OFFSET}`);
    if (to) range.$lte = new Date(`${to}T23:59:59.999${TZ_OFFSET}`);
    const hasRange = Boolean(from || to);
    const rangeStage = { $match: hasRange ? { call_time: range } : {} };

    // Filters on call_logs fields (applied before the lookup)
    const baseMatch = { userId: id };
    if (callType) baseMatch.call_type = CALL_TYPE_MAP[callType] || callType;
    if (status) baseMatch.status = status;
    if (minDuration) {
      baseMatch.duration_seconds = { $gte: Number(minDuration) };
    }
    if (maxDuration) {
      baseMatch.duration_seconds = {
        ...baseMatch.duration_seconds,
        $lte: Number(maxDuration),
      };
    }
    // Filters that need the lead
    const leadFilters = [];
    if (course) {
      leadFilters.push({
        "lead.course": { $regex: escapeRegex(course), $options: "i" },
      });
    }
    if (search) {
      const regex = { $regex: escapeRegex(search), $options: "i" };
      leadFilters.push({
        $or: [
          { phone10: regex },
          { "lead.name": regex },
          { "lead.email": regex },
          { "lead.course": regex },
        ],
      });
    }
    const leadStages = leadFilters.length ? [{ $match: { $and: leadFilters } }] : [];

    const sortFields = {
      call_time: "call_time",
      duration_seconds: "duration_seconds",
      createdAt: "createdAt",
      call_type: "call_type",
      status: "status",
      name: "lead.name",
      email: "lead.email",
      course: "lead.course",
    };

    const notSunday = {
      $match: {
        $expr: { $ne: [{ $dayOfWeek: { date: "$call_time", timezone: TZ } }, 1] },
      },
    };

    const sortField = sortFields[sortBy] || "call_time";
    const sortStage = { $sort: { [sortField]: sortOrder, _id: sortOrder } };
    const pageStages = [{ $skip: (page - 1) * pageSize }, { $limit: pageSize }];

    // The lead is needed before paging only when filtering or sorting by it
    const needsLeadFirst = leadStages.length > 0 || sortField.startsWith("lead.");
    const dataMatch = hasRange
      ? { $and: [baseMatch, { call_time: range }] }
      : baseMatch;

    const dataPipeline = needsLeadFirst
      ? [{ $match: dataMatch }, ...leadLookup, ...leadStages, sortStage, ...pageStages]
      : [{ $match: dataMatch }, sortStage, ...pageStages, ...leadLookup];

    // Stats also read the trend windows, which may fall outside the selected range
    const statsMatch = hasRange
      ? { ...baseMatch, $or: [{ call_time: range }, { call_time: { $gte: eightDaysAgo } }] }
      : baseMatch;

    const statsPipeline = [
      { $match: statsMatch },
      ...leadLookup,
      ...leadStages,
      {
        $facet: {
          stats: [rangeStage, statsGroup],
          current: [
            { $match: { call_time: { $gte: fourDaysAgo } } },
            notSunday,
            statsGroup,
          ],
          previous: [
            { $match: { call_time: { $gte: eightDaysAgo, $lt: fourDaysAgo } } },
            notSunday,
            statsGroup,
          ],
        },
      },
    ];

    const client = await clientPromise;
    const callLogs = client.db("sales").collection("call_logs");

    const [rows, [result]] = await Promise.all([
      callLogs.aggregate(dataPipeline, { allowDiskUse: true }).toArray(),
      callLogs.aggregate(statsPipeline, { allowDiskUse: true }).toArray(),
    ]);

    const totals = result?.stats?.[0] || {};
    const current = result?.current?.[0] || {};
    const previous = result?.previous?.[0] || {};

    const keys = [
      "totalCalls", "averageCallTime", "totalCallTime", "incomingCalls",
      "outgoingCalls", "missedCalls", "rejectedCalls", "otherCalls",
      "unregisteredCalls",
    ];
    const stats = Object.fromEntries(
      keys.map((key) => [
        key,
        {
          count: Number((totals[key] || 0).toFixed(2)),
          trend: calcTrend(current[key] || 0, previous[key] || 0),
        },
      ])
    );

    const total = totals.totalCalls || 0;
    const totalPages = Math.ceil(total / pageSize);

    return NextResponse.json({
      success: true,
      counsellorId: id,
      stats,
      page,
      pageSize,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
      data: rows.map((row) => ({ ...row, counsellorId: id })),
    });
  } catch (error) {
    console.error("Call logs API error:", error);
    return NextResponse.json( 
      { success: false, message: error.message },
      { status: 500 }
    );
  }
}