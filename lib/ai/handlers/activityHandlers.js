
import { ObjectId } from "mongodb";

import clientPromise from "@/lib/mongodb";

import { requireAIPermission } from "@/lib/ai/security/requireAIPermission";
import { canAccessLead } from "@/lib/ai/security/accessControl";

const MAX_LIMIT = 100;

function serializeActivity(doc, type) {
  return {
    id: String(doc._id),
    type,
    title: doc.title || type,
    description:
      doc.comment ||
      doc.description ||
      doc.text ||
      "",
    status: doc.status || null,
    createdAt:
      doc.createdAt ||
      doc.updatedAt ||
      doc.followUpDate ||
      doc.requestedAt ||
      null,
    updatedAt: doc.updatedAt || null,
  };
}

function parseLimit(value) {
  const limit = Number(value) || 25;

  if (!Number.isInteger(limit)) {
    throw new Error("Activity limit must be a whole number");
  }

  return Math.min(Math.max(limit, 1), MAX_LIMIT);
}

/**
 * Get activity records explicitly linked to a lead.
 *
 * Does not use phone-number matching for call or WhatsApp logs.
 */
export async function getLeadActivity({ user, input = {} }) {
  if (!user?.id || !user?.role) {
    throw new Error("Authenticated user is required");
  }

  await requireAIPermission("leads.read.own");

  const { leadId } = input;

  if (
    typeof leadId !== "string" ||
    !ObjectId.isValid(leadId)
  ) {
    throw new Error("A valid lead ID is required");
  }

  const accessible = await canAccessLead(user, leadId);

  if (!accessible) {
    throw new Error("Lead not found or access denied");
  }

  if (!clientPromise) {
    throw new Error("MongoDB connection is not configured");
  }

  const client = await clientPromise;

  if (!client) {
    throw new Error("MongoDB client is unavailable");
  }

  const db = client.db("sales");
  const leadObjectId = new ObjectId(leadId);
  const limit = parseLimit(input.limit);

  const [
    engagements,
    followUps,
    tasks,
    demoRequests,
  ] = await Promise.all([
    db.collection("engagements")
      .find(
        { leadId: leadObjectId },
        {
          projection: {
            type: 1,
            description: 1,
            score: 1,
            createdAt: 1,
            updatedAt: 1,
          },
        }
      )
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit)
      .toArray(),

    db.collection("followUp")
      .find(
        { leadId: leadObjectId },
        {
          projection: {
            comment: 1,
            status: 1,
            followUpDate: 1,
            createdAt: 1,
            updatedAt: 1,
          },
        }
      )
      .sort({ followUpDate: -1, createdAt: -1 })
      .limit(limit)
      .toArray(),

    db.collection("tasks")
      .find(
        { leadId: leadObjectId },
        {
          projection: {
            title: 1,
            description: 1,
            status: 1,
            createdAt: 1,
            updatedAt: 1,
          },
        }
      )
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit)
      .toArray(),

    db.collection("demoRequests")
      .find(
        { leadId: leadObjectId },
        {
          projection: {
            batchName: 1,
            courseName: 1,
            demoMode: 1,
            status: 1,
            requestedAt: 1,
            completedAt: 1,
            createdAt: 1,
          },
        }
      )
      .sort({ requestedAt: -1, createdAt: -1 })
      .limit(limit)
      .toArray(),
  ]);

  const activities = [
    ...engagements.map((item) =>
      serializeActivity(item, item.type || "ENGAGEMENT")
    ),

    ...followUps.map((item) =>
      serializeActivity(item, "FOLLOW_UP")
    ),

    ...tasks.map((item) =>
      serializeActivity(item, "TASK")
    ),

    ...demoRequests.flatMap((item) => {
      const events = [];

      if (item.requestedAt || item.createdAt) {
        events.push({
          id: `${String(item._id)}-requested`,
          type: "DEMO_REQUESTED",
          title: "Demo Requested",
          description: [
            item.courseName,
            item.batchName,
            item.demoMode,
          ].filter(Boolean).join(" | "),
          status: item.status || "pending",
          createdAt: item.requestedAt || item.createdAt,
        });
      }

      if (
        item.status === "completed" &&
        item.completedAt
      ) {
        events.push({
          id: `${String(item._id)}-completed`,
          type: "DEMO_COMPLETED",
          title: "Demo Completed",
          description: [
            item.courseName,
            item.batchName,
            item.demoMode,
          ].filter(Boolean).join(" | "),
          status: "completed",
          createdAt: item.completedAt,
        });
      }

      return events;
    }),
  ];

  activities.sort((a, b) => {
    const aTime = new Date(a.createdAt || 0).getTime();
    const bTime = new Date(b.createdAt || 0).getTime();

    return bTime - aTime;
  });

  return {
    leadId,
    totalReturned: activities.length,
    activities: activities.slice(0, limit),
    excludedSources: [
      {
        type: "CALL",
        reason: "Existing call records are matched by phone number, not a verified lead reference.",
      },
      {
        type: "WHATSAPP",
        reason: "Existing WhatsApp records are matched by phone number, not a verified lead reference.",
      },
    ],
  };
}
