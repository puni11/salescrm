
import { createHash, randomUUID } from "crypto";
import clientPromise from "@/lib/mongodb";

const APPROVAL_COLLECTION = "ai_action_approvals";
const APPROVAL_EXPIRY_MS = 5 * 60 * 1000;

/**
 * Canonicalize objects so property ordering
 * does not change the input hash.
 */
function canonicalize(value) {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }

  if (value && typeof value === "object") {
    return Object.keys(value)
      .sort()
      .reduce((result, key) => {
        result[key] = canonicalize(value[key]);
        return result;
      }, {});
  }

  return value;
}

function hashInput(input) {
  return createHash("sha256")
    .update(JSON.stringify(canonicalize(input)))
    .digest("hex");
}

/**
 * Remove sensitive fields from the admin preview.
 * The original validated input is still used for hashing.
 */
function sanitizePreview(value) {
  const sensitiveKeys = new Set([
    "password",
    "secret",
    "token",
    "apikey",
    "api_key",
    "authorization",
    "accesskey",
    "privatekey",
  ]);

  if (Array.isArray(value)) {
    return value.map(sanitizePreview);
  }

  if (value && typeof value === "object") {
    const result = {};

    for (const [key, item] of Object.entries(value)) {
      const normalizedKey = key
        .toLowerCase()
        .replace(/[-_\s]/g, "");

      if (sensitiveKeys.has(normalizedKey)) {
        result[key] = "[REDACTED]";
        continue;
      }

      result[key] = sanitizePreview(item);
    }

    return result;
  }

  return value;
}

/**
 * Create a pending approval request.
 */
export async function createAIApproval({
  user,
  toolName,
  input,
}) {
  if (!user?.id || !toolName || !input || typeof input !== "object") {
    throw new Error("Invalid approval request");
  }

  const client = await clientPromise;

  if (!client) {
    throw new Error("MongoDB client unavailable");
  }

  const now = new Date();
  const approvalId = randomUUID();

  const approval = {
    _id: approvalId,

    requesterId: String(user.id),
    requesterRole: String(user.role || "").toLowerCase(),

    toolName,
    inputHash: hashInput(input),

    inputPreview: sanitizePreview(input),

    status: "pending",

    createdAt: now,
    expiresAt: new Date(
      now.getTime() + APPROVAL_EXPIRY_MS
    ),
  };

  await client
    .db("sales")
    .collection(APPROVAL_COLLECTION)
    .insertOne(approval);

  return {
    approvalId,
    status: approval.status,
    expiresAt: approval.expiresAt,
  };
}

/**
 * Approve a pending action.
 */
export async function approveAIAction({
  approvalId,
  approver,
}) {
  if (!approvalId || !approver?.id) {
    throw new Error("Invalid approval details");
  }

  const client = await clientPromise;

  if (!client) {
    throw new Error("MongoDB client unavailable");
  }

  const now = new Date();

  const result = await client
    .db("sales")
    .collection(APPROVAL_COLLECTION)
    .findOneAndUpdate(
      {
        _id: approvalId,
        status: "pending",
        expiresAt: { $gt: now },
        requesterId: { $ne: String(approver.id) },
      },
      {
        $set: {
          status: "approved",
          approvedBy: String(approver.id),
          approverRole: String(
            approver.role || ""
          ).toLowerCase(),
          approvedAt: now,
        },
      },
      {
        returnDocument: "after",
      }
    );

  const approval = result?.value ?? result;

  if (!approval || approval.status !== "approved") {
    throw new Error(
      "Approval request is invalid, expired, or already processed"
    );
  }

  return {
    approvalId: approval._id,
    status: approval.status,
    approvedAt: approval.approvedAt,
  };
}

/**
 * Reject a pending action.
 */
export async function rejectAIAction({
  approvalId,
  approver,
  reason = "Rejected by approver",
}) {
  if (!approvalId || !approver?.id) {
    throw new Error("Invalid rejection details");
  }

  const client = await clientPromise;

  if (!client) {
    throw new Error("MongoDB client unavailable");
  }

  const now = new Date();

  const result = await client
    .db("sales")
    .collection(APPROVAL_COLLECTION)
    .findOneAndUpdate(
      {
        _id: approvalId,
        status: "pending",
        expiresAt: { $gt: now },
        requesterId: { $ne: String(approver.id) },
      },
      {
        $set: {
          status: "rejected",
          rejectedBy: String(approver.id),
          rejectedAt: now,
          rejectionReason: String(reason).slice(0, 200),
        },
      },
      {
        returnDocument: "after",
      }
    );

  const approval = result?.value ?? result;

  if (!approval || approval.status !== "rejected") {
    throw new Error(
      "Approval request is invalid, expired, or already processed"
    );
  }

  return {
    approvalId: approval._id,
    status: approval.status,
    rejectedAt: approval.rejectedAt,
  };
}

/**
 * Consume an approved action exactly once.
 */
export async function consumeAIApproval({
  approvalId,
  user,
  toolName,
  input,
}) {
  if (!approvalId || !user?.id || !toolName || !input) {
    throw new Error("Invalid approval details");
  }

  const client = await clientPromise;

  if (!client) {
    throw new Error("MongoDB client unavailable");
  }

  const now = new Date();

  const result = await client
    .db("sales")
    .collection(APPROVAL_COLLECTION)
    .findOneAndUpdate(
      {
        _id: approvalId,
        requesterId: String(user.id),
        requesterRole: String(
          user.role || ""
        ).toLowerCase(),
        toolName,
        inputHash: hashInput(input),
        status: "approved",
        expiresAt: { $gt: now },
      },
      {
        $set: {
          status: "consumed",
          consumedAt: now,
        },
      },
      {
        returnDocument: "after",
      }
    );

  const approval = result?.value ?? result;

  if (!approval || approval.status !== "consumed") {
    throw new Error(
      "Approval is invalid, expired, already used, or does not match this action"
    );
  }

  return true;
}
