
import { ObjectId } from "mongodb";

import clientPromise from "@/lib/mongodb";

import { requireAIPermission } from "@/lib/ai/security/requireAIPermission";
import {
  getLeadAccessFilter,
  canAccessLead,
} from "@/lib/ai/security/accessControl";

const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const LEAD_PROJECTION = {
  name: 1,
  email: 1,
  phone: 1,
  status: 1,
  course: 1,
  source: 1,
  campaign: 1,
  assignedTo: 1,
  createdAt: 1,
  updatedAt: 1,
  profile: 1,
  city: 1,
  tags: 1,
};

function serializeLead(lead) {
  return {
    id: String(lead._id),
    name: lead.name || "",
    email: lead.email || "",
    phone: lead.phone || "",
    status: lead.status || "New Lead",
    course: lead.course || "",
    source: lead.source || "",
    campaign: lead.campaign || "",
    assignedTo: lead.assignedTo
      ? {
          id: String(lead.assignedTo._id || ""),
          name: lead.assignedTo.name || "",
        }
      : null,
    createdAt: lead.createdAt || null,
    updatedAt: lead.updatedAt || null,
    profile: lead.profile || "",
    city: lead.city || "",
    tags: Array.isArray(lead.tags) ? lead.tags : [],
  };
}

/**
 * Search leads accessible to the authenticated AI user.
 *
 * Supported filters:
 * - search
 * - phone
 * - status
 * - limit
 */
export async function searchLeads({ user, input = {} }) {
  if (!user?.id || !user?.role) {
    throw new Error("Authenticated user is required");
  }

  await requireAIPermission("leads.read.own");

  // These filters are accepted by the initial registry but are
  // not implemented here because the CRM stores course as text.
  if (
    input.courseId ||
    input.startDate ||
    input.endDate
  ) {
    throw new Error(
      "Course ID and date filters are not supported by this handler yet"
    );
  }

  const client = await clientPromise;

  if (!client) {
    throw new Error("MongoDB client is unavailable");
  }

  const db = client.db("sales");
  const collection = db.collection("dm");

  const accessFilter = getLeadAccessFilter(user);

  if (!accessFilter) {
    throw new Error("You are not allowed to search these leads");
  }

  const conditions = [accessFilter];

  if (input.search) {
    if (typeof input.search !== "string") {
      throw new Error("Search must be text");
    }

    const term = escapeRegex(input.search.trim());

    if (term) {
      conditions.push({
        $or: [
          { name: { $regex: term, $options: "i" } },
          { email: { $regex: term, $options: "i" } },
          { phone: { $regex: term, $options: "i" } },
          { profile: { $regex: term, $options: "i" } },
        ],
      });
    }
  }

  if (input.phone) {
    if (typeof input.phone !== "string") {
      throw new Error("Phone must be text");
    }

    const phone = input.phone.replace(/\D/g, "");

    if (phone.length < 4 || phone.length > 15) {
      throw new Error("Enter a valid phone search");
    }

    conditions.push({
      phone: { $regex: escapeRegex(phone), $options: "i" },
    });
  }

  if (input.status) {
    if (typeof input.status !== "string") {
      throw new Error("Status must be text");
    }

    conditions.push({ status: input.status.trim() });
  }

  const limit = Math.min(
    Math.max(Number(input.limit) || 10, 1),
    50
  );

  const query =
    conditions.length === 1
      ? conditions[0]
      : { $and: conditions };

  const leads = await collection
    .find(query, { projection: LEAD_PROJECTION })
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit)
    .toArray();

  return {
    count: leads.length,
    leads: leads.map(serializeLead),
  };
}

/**
 * Retrieve one lead's permitted details.
 */
export async function getLeadDetails({ user, input = {} }) {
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

  const client = await clientPromise;

  if (!client) {
    throw new Error("MongoDB client is unavailable");
  }

  const db = client.db("sales");

  const lead = await db.collection("dm").findOne(
    { _id: new ObjectId(leadId) },
    { projection: LEAD_PROJECTION }
  );

  if (!lead) {
    throw new Error("Lead not found");
  }

  return serializeLead(lead);
}
