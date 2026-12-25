
export const ROLE_PERMISSIONS = {
  admin: [
    // Dashboard and analytics
    "dashboard.read",
    "reports.read",
    "reports.read.own",
    "analytics.read",
    "analytics.read.own",

    // Leads
    "leads.read.all",
    "leads.read.own",
    "leads.create",
    "leads.update.own",
    "leads.update.all",
    "leads.assign",
    "leads.delete",

    // Follow-ups
    "followups.read.all",
    "followups.read.own",
    "followups.create.own",
    "followups.update.own",
    "followups.delete",

    // Calls
    "calls.read.all",
    "calls.read.own",

    // WhatsApp
    "whatsapp.read.all",
    "whatsapp.read.own",
    "whatsapp.send",
    "whatsapp.send.own",

    // Counsellors
    "counsellors.read",
    "counsellors.performance.read",

    // Courses, batches and students
    "courses.read",
    "batches.read",
    "batches.read.own",
    "students.read",
    "students.read.own",
    "payments.read",

    // AI administration and execution
    "ai.insights.read",
    "ai.actions.execute",
    "ai.actions.approve",
    "ai.settings.manage",
    "ai.models.manage",
  ],

  counsellor: [
    // Dashboard and analytics
    "dashboard.read",
    "reports.read.own",
    "analytics.read.own",

    // Leads
    "leads.read.own",
    "leads.create",
    "leads.update.own",

    // Follow-ups
    "followups.read.own",
    "followups.create.own",
    "followups.update.own",

    // Communication
    "calls.read.own",
    "whatsapp.read.own",
    "whatsapp.send.own",

    // Courses and batches
    "courses.read",
    "batches.read",

    // AI
    "ai.insights.read",
    "ai.actions.execute.own",
  ],

  manager: [
    // Dashboard and analytics
    "dashboard.read",
    "reports.read.own",
    "analytics.read.own",

    // Own records only until reporting hierarchy is verified
    "leads.read.own",
    "followups.read.own",
    "calls.read.own",
    "whatsapp.read.own",

    // Courses and batches
    "courses.read",
    "batches.read",

    // AI
    "ai.insights.read",
  ],

  trainer: [
    // Own dashboard and assigned records
    "dashboard.read.own",
    "batches.read.own",
    "students.read.own",

    // AI
    "ai.insights.read.own",
  ],
};

/**
 * Check whether a role has a specific AI permission.
 */
export function hasAIPermission(role, permission) {
  if (
    typeof role !== "string" ||
    typeof permission !== "string" ||
    !role.trim() ||
    !permission.trim()
  ) {
    return false;
  }

  const normalizedRole = role.toLowerCase().trim();

  const permissions = ROLE_PERMISSIONS[normalizedRole];

  if (!Array.isArray(permissions)) {
    return false;
  }

  return permissions.includes(permission.trim());
}

/**
 * Return all AI permissions assigned to a role.
 */
export function getAIPermissions(role) {
  if (typeof role !== "string" || !role.trim()) {
    return [];
  }

  const normalizedRole = role.toLowerCase().trim();

  return [...(ROLE_PERMISSIONS[normalizedRole] || [])];
}

/**
 * Check whether a role has every required permission.
 */
export function hasAllAIPermissions(
  role,
  requiredPermissions = []
) {
  if (!Array.isArray(requiredPermissions)) {
    return false;
  }

  return requiredPermissions.every((permission) => {
    if (
      typeof permission !== "string" ||
      !permission.trim()
    ) {
      return false;
    }

    return hasAIPermission(role, permission);
  });
}

/**
 * Check whether a role has at least one permission.
 */
export function hasAnyAIPermission(
  role,
  requiredPermissions = []
) {
  if (!Array.isArray(requiredPermissions)) {
    return false;
  }

  return requiredPermissions.some((permission) =>
    hasAIPermission(role, permission)
  );
}
