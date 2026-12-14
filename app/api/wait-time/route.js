import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { ObjectId } from "mongodb";

// ---------------- Working-hours config (IST) ----------------
const IST_OFFSET_MS = 330 * 60 * 1000; // UTC+5:30
const DAY_MS = 24 * 60 * 60 * 1000;
const WORK_START_MIN = 10 * 60 + 30; // 10:30 AM
const WORK_END_MIN = 19 * 60;        // 7:00 PM

/**
 * Milliseconds between start and end that fall inside working hours
 * (10:30 AM – 7:00 PM IST, Monday to Saturday). Time between 7 PM and
 * 10:30 AM, and all of Sunday, is skipped.
 * If the interaction itself happens off-hours, it still ends the wait;
 * only the off-hours time is not counted.
 */
function workingMs(start, end) {
  const s = start.getTime() + IST_OFFSET_MS; // shift to IST "wall clock"
  const e = end.getTime() + IST_OFFSET_MS;
  if (e <= s) return 0;

  let total = 0;
  for (let day = Math.floor(s / DAY_MS) * DAY_MS; day < e; day += DAY_MS) {
    if (new Date(day).getUTCDay() === 0) continue; // Sunday (IST) is not counted
    const winStart = day + WORK_START_MIN * 60000;
    const winEnd = day + WORK_END_MIN * 60000;
    const a = Math.max(s, winStart);
    const b = Math.min(e, winEnd);
    if (b > a) total += b - a;
  }
  return total;
}

const toMinutes = (ms) => Number((ms / 60000).toFixed(1));

function formatDuration(minutes) {
  if (minutes == null) return null;
  const m = Math.round(minutes);
  const h = Math.floor(m / 60);
  return h ? `${h}h ${m % 60}m` : `${m}m`;
}

function median(arr) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return Number((s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2).toFixed(1));
}

function avg(arr) {
  if (!arr.length) return null;
  return Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1));
}

function summarize(rows) {
  const responded = rows.filter((r) => r.responded);
  const pending = rows.filter((r) => !r.responded);
  const waits = responded.map((r) => r.waitingMinutes);

  const firstInteractionBy = { CALL: 0, WHATSAPP: 0, NOTE: 0, UPDATE: 0 };
  responded.forEach((r) => firstInteractionBy[r.firstInteractionType]++);

  const avgWaiting = avg(waits);
  const pendingAvg = avg(pending.map((r) => r.waitingMinutes));

  return {
    totalLeads: rows.length,
    respondedLeads: responded.length,
    pendingLeads: pending.length,
    responseRate: rows.length ? Number(((responded.length / rows.length) * 100).toFixed(1)) : 0,
    avgWaitingMinutes: avgWaiting,
    avgWaitingFormatted: formatDuration(avgWaiting),
    medianWaitingMinutes: median(waits),
    maxWaitingMinutes: waits.length ? Math.max(...waits) : null,
    // leads with no interaction yet: working time they have waited so far
    pendingAvgWaitingMinutes: pendingAvg,
    pendingAvgWaitingFormatted: formatDuration(pendingAvg),
    firstInteractionBy,
  };
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const days = Math.min(parseInt(searchParams.get("days") || "30", 10) || 30, 365);
    const counsellorId = searchParams.get("counsellorId");
    const includeLeads = searchParams.get("includeLeads") === "true";

    const now = new Date();
    const from = new Date(now.getTime() - days * DAY_MS);

    const match = { createdAt: { $gte: from, $lte: now } };
    if (counsellorId) {
      if (!ObjectId.isValid(counsellorId)) {
        return NextResponse.json({ success: false, error: "Invalid counsellorId" }, { status: 400 });
      }
      match["assignedTo._id"] = new ObjectId(counsellorId);
    }

    const client = await clientPromise;
    const salesDb = client.db("sales");

    const leads = await salesDb.collection("dm").aggregate([
      { $match: match },
      {
        $project: {
          name: 1,
          phone: 1,
          createdAt: 1,
          assignedTo: 1,
          // fallback: last 10 digits of phone if phone10 is missing
          phone10: {
            $ifNull: [
              "$phone10",
              {
                $substrCP: [
                  { $ifNull: ["$phone", ""] },
                  { $max: [0, { $subtract: [{ $strLenCP: { $ifNull: ["$phone", ""] } }, 10] }] },
                  10,
                ],
              },
            ],
          },
          // updatedAt counts as a touch only if it's more than 1 min after creation
          // and isn't just the automatic reminder job writing to the lead
          firstUpdateAt: {
            $cond: [
              {
                $and: [
                  { $gt: ["$updatedAt", { $add: ["$createdAt", 60000] }] },
                  {
                    $or: [
                      { $eq: [{ $ifNull: ["$lastReminderSentAt", null] }, null] },
                      { $gt: [{ $abs: { $subtract: ["$updatedAt", "$lastReminderSentAt"] } }, 60000] },
                    ],
                  },
                ],
              },
              "$updatedAt",
              null,
            ],
          },
          // earliest note made after the lead was created
          firstNoteAt: {
            $min: {
              $map: {
                input: {
                  $filter: {
                    input: { $ifNull: ["$comments", []] },
                    as: "c",
                    cond: { $gte: ["$$c.createdAt", "$createdAt"] },
                  },
                },
                as: "c",
                in: "$$c.createdAt",
              },
            },
          },
        },
      },
      // earliest call to/from this lead's number after lead creation
      {
        $lookup: {
          from: "call_logs",
          let: { p: "$phone10", created: "$createdAt" },
          pipeline: [
            { $match: { $expr: { $and: [{ $ne: ["$$p", ""] }, { $eq: ["$phone10", "$$p"] }] } } },
            { $project: { at: { $ifNull: ["$call_time", "$createdAt"] } } },
            { $match: { $expr: { $gte: ["$at", "$$created"] } } },
            { $sort: { at: 1 } },
            { $limit: 1 },
          ],
          as: "firstCall",
        },
      },
      // earliest outgoing WhatsApp to this lead after lead creation
      {
        $lookup: {
          from: "whatsapp_logs",
          let: { id: { $toString: "$_id" }, created: "$createdAt" },
          pipeline: [
            { $match: { $expr: { $eq: ["$leadId", "$$id"] } } },
            { $match: { type: { $ne: "incoming" } } },
            { $project: { at: { $ifNull: ["$sentAt", "$createdAt"] } } },
            { $match: { $expr: { $gte: ["$at", "$$created"] } } },
            { $sort: { at: 1 } },
            { $limit: 1 },
          ],
          as: "firstWhatsapp",
        },
      },
      {
        $project: {
          name: 1,
          phone: 1,
          createdAt: 1,
          assignedTo: 1,
          firstNoteAt: 1,
          firstUpdateAt: 1,
          firstCallAt: { $arrayElemAt: ["$firstCall.at", 0] },
          firstWhatsappAt: { $arrayElemAt: ["$firstWhatsapp.at", 0] },
        },
      },
    ]).toArray();

    // ---------- per-lead waiting time ----------
    const rows = leads.map((l) => {
      const first = [
        { type: "CALL", at: l.firstCallAt },
        { type: "WHATSAPP", at: l.firstWhatsappAt },
        { type: "NOTE", at: l.firstNoteAt },
        { type: "UPDATE", at: l.firstUpdateAt },
      ]
        .filter((c) => c.at)
        .sort((a, b) => new Date(a.at) - new Date(b.at))[0];

      const createdAt = new Date(l.createdAt);
      const endAt = first ? new Date(first.at) : now; // pending: waited until now

      return {
        leadId: l._id.toString(),
        name: l.name,
        phone: l.phone,
        counsellorId: l.assignedTo?._id?.toString() || "unassigned",
        counsellorName: l.assignedTo?.name || "Unassigned",
        createdAt,
        responded: !!first,
        firstInteractionType: first?.type || null,
        firstInteractionAt: first ? endAt : null,
        waitingMinutes: toMinutes(workingMs(createdAt, endAt)),
      };
    });

    // ---------- counsellor-wise ----------
    const groups = new Map();
    rows.forEach((r) => {
      if (!groups.has(r.counsellorId)) {
        groups.set(r.counsellorId, { counsellorId: r.counsellorId, counsellorName: r.counsellorName, rows: [] });
      }
      groups.get(r.counsellorId).rows.push(r);
    });

    const counsellors = [...groups.values()]
      .map((g) => ({
        counsellorId: g.counsellorId,
        counsellorName: g.counsellorName,
        ...summarize(g.rows),
        ...(includeLeads ? { leads: g.rows } : {}),
      }))
      .sort((a, b) => (a.avgWaitingMinutes ?? Infinity) - (b.avgWaitingMinutes ?? Infinity));

    return NextResponse.json({
      success: true,
      range: { from, to: now, days },
      workingHours: { start: "10:30", end: "19:00", days: "Mon-Sat", timezone: "Asia/Kolkata" },
      overall: summarize(rows),
      counsellors,
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ success: false, error: "Failed to calculate lead waiting time" }, { status: 500 });
  }
}