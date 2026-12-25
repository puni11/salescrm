import clientPromise from "@/lib/mongodb";

const ALLOWED_OUTCOMES = [
  "success",
  "failure",
  "denied",
  "pending",
];

const ALLOWED_RESOURCE_TYPES = [
  "lead",
  "followup",
  "call",
  "whatsapp",
  "counsellor",
  "course",
  "batch",
  "student",
  "payment",
  "report",
  "conversation",
  "system",
];

const ALLOWED_METADATA_KEYS = [
  "toolName",
  "requestId",
  "durationMs",
  "recordCount",
  "reason",
  "provider",
  "model",
];

function sanitizeMetadata(metadata = {}) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return {};
  }

  const sanitized = {};

  for (const key of ALLOWED_METADATA_KEYS) {
    const value = metadata[key];

    if (value === undefined || value === null) continue;

    if (typeof value === "string") {
      sanitized[key] = value.slice(0, 200);
    } else if (
      typeof value === "number" &&
      Number.isFinite(value)
    ) {
      sanitized[key] = value;
    }
  }

  return sanitized;
}

export async function writeAIAuditLog({
  user,
  action,
  resourceType = "system",
  resourceId = null,
  outcome,
  metadata = {},
}) {
  if (!user?.id || !user?.role) {
    throw new Error("Trusted AI user is required for audit logging");
  }

  if (typeof action !== "string" || !action.trim()) {
    throw new Error("Audit action is required");
  }

  if (!ALLOWED_OUTCOMES.includes(outcome)) {
    throw new Error("Invalid audit outcome");
  }

  if (!ALLOWED_RESOURCE_TYPES.includes(resourceType)) {
    throw new Error("Invalid audit resource type");
  }

  if (resourceId !== null && typeof resourceId !== "string") {
    throw new Error("Resource ID must be a string or null");
  }

  if (!clientPromise) {
    throw new Error("MongoDB connection is not configured");
  }

  const client = await clientPromise;

  if (!client) {
    throw new Error("MongoDB client is unavailable");
  }

  const db = client.db("sales");

  const logEntry = {
    userId: String(user.id),
    userRole: String(user.role).toLowerCase(),
    sessionId: user.sessionId
      ? String(user.sessionId)
      : null,

    action: action.trim().slice(0, 100),

    resource: {
      type: resourceType,
      id: resourceId,
    },

    outcome,

    metadata: sanitizeMetadata(metadata),

    createdAt: new Date(),
  };

  const result = await db
    .collection("ai_audit_logs")
    .insertOne(logEntry);

  return {
    success: true,
    auditId: result.insertedId.toString(),
  };
}