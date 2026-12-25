
import { getCurrentAIUser } from "@/lib/ai/security/getCurrentAIUser";
import { hasAIPermission } from "@/lib/ai/security/permissions";

import {
  canAccessLead,
  canAccessBatch,
  canAccessStudent,
} from "@/lib/ai/security/accessControl";


export class AIPermissionError extends Error {
  constructor(message, status = 403) {
    super(message);
    this.name = "AIPermissionError";
    this.status = status;
  }
}

export async function requireAIPermission(
  permission,
  options = {}
) {
  if (!permission || typeof permission !== "string") {
    throw new AIPermissionError(
      "A valid AI permission is required.",
      400
    );
  }

  // 1. Verify the authenticated CRM user.
  const user = await getCurrentAIUser();

  if (!user) {
    throw new AIPermissionError(
      "Authentication required.",
      401
    );
  }

  // 2. Check the requested AI capability.
  if (!hasAIPermission(user.role, permission)) {
    throw new AIPermissionError(
      "You do not have permission to perform this AI operation.",
      403
    );
  }

  // 3. Optionally verify access to a specific CRM record.
  const resource = options.resource;

  if (resource) {
    if (!resource.type || !resource.id) {
      throw new AIPermissionError(
        "A valid resource type and ID are required.",
        400
      );
    }

    let allowed = false;

    switch (resource.type) {
      case "lead":
        allowed = await canAccessLead(user, resource.id);
        break;

      case "batch":
        allowed = await canAccessBatch(user, resource.id);
        break;

      case "student":
        allowed = await canAccessStudent(
          user,
          resource.id,
          resource.batchId
        );
        break;

      default:
        throw new AIPermissionError(
          "Unsupported resource type.",
          400
        );
    }

    if (!allowed) {
      throw new AIPermissionError(
        "You do not have access to this CRM record.",
        403
      );
    }
  }

  // 4. Return only the verified server-side identity.
  return user;
}
