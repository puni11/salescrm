
export const AI_TOOL_REGISTRY = {
  // =====================================
  // DASHBOARD AND ANALYTICS
  // =====================================

  getDashboardOverview: {
    name: "getDashboardOverview",
    description:
      "Get CRM dashboard metrics including lead counts, pipeline distribution, and follow-up summaries.",
    permission: "dashboard.read",
    access: "read",
    requiresConfirmation: false,
    required: [],
    allowed: [],
    objectIdFields: [],
  },

  getLeadAnalytics: {
    name: "getLeadAnalytics",
    description:
      "Get lead analytics using supported date, status, course, and source filters.",
    permission: "analytics.read",
    access: "read",
    requiresConfirmation: false,
    required: [],
    allowed: [
      "startDate",
      "endDate",
      "status",
      "course",
      "source",
    ],
    objectIdFields: [],
  },

  // =====================================
  // LEAD MANAGEMENT
  // =====================================

  searchLeads: {
    name: "searchLeads",
    description:
      "Search permitted CRM leads using name, phone, status, course, and date filters.",
    permission: "leads.read.own",
    access: "read",
    requiresConfirmation: false,
    required: [],
    allowed: [
      "search",
      "phone",
      "status",
      "courseId",
      "startDate",
      "endDate",
      "limit",
    ],
    objectIdFields: ["courseId"],
  },

  getLeadDetails: {
    name: "getLeadDetails",
    description:
      "Retrieve details and available activity history for a specific permitted lead.",
    permission: "leads.read.own",
    access: "read",
    requiresConfirmation: false,
    required: ["leadId"],
    allowed: ["leadId"],
    objectIdFields: ["leadId"],
  },
getLeadActivity: {
  name: "getLeadActivity",
  description:
    "Get the chronological activity history of a specific CRM lead, including engagements, follow-ups, tasks, and demo requests. Call and WhatsApp records are excluded because their phone-number attribution is not yet verified.",
  permission: "leads.read.own",
  requiresConfirmation: false,
  required: ["leadId"],
  allowed: ["leadId", "limit"],
  objectIdFields: ["leadId"],
},

getFollowUpSummary: {
  name: "getFollowUpSummary",
  description:
    "Get deterministic follow-up statistics, including total records, overdue, due today, upcoming, records without dates, and status breakdown. Also returns separate counts for open follow-ups.",
  permission: "followups.read.own",
  requiresConfirmation: false,
  required: [],
  allowed: [],
  objectIdFields: [],
},

  createLead: {
    name: "createLead",
    description:
      "Create a new CRM lead after validating the supplied information.",
    permission: "leads.create",
    access: "write",
    requiresConfirmation: true,
    required: ["name", "phone"],
    allowed: [
      "name",
      "phone",
      "email",
      "course",
      "source",
      "comments",
    ],
    objectIdFields: [],
  },

  updateLead: {
    name: "updateLead",
    description:
      "Update permitted fields of an existing CRM lead.",
    permission: "leads.update.own",
    access: "write",
    requiresConfirmation: true,
    required: ["leadId"],
    allowed: [
      "leadId",
      "name",
      "phone",
      "email",
      "status",
      "course",
      "comments",
    ],
    objectIdFields: ["leadId"],
  },

  assignLead: {
    name: "assignLead",
    description:
      "Assign or reassign a lead to an eligible counsellor.",
    permission: "leads.assign",
    access: "write",
    requiresConfirmation: true,
    required: ["leadId", "counsellorId"],
    allowed: ["leadId", "counsellorId"],
    objectIdFields: ["leadId", "counsellorId"],
  },

  // =====================================
  // FOLLOW-UPS
  // =====================================

  getFollowUps: {
    name: "getFollowUps",
    description:
      "Retrieve permitted follow-ups with date and status filters.",
    permission: "followups.read.own",
    access: "read",
    requiresConfirmation: false,
    required: [],
    allowed: [
      "leadId",
      "status",
      "startDate",
      "endDate",
      "limit",
    ],
    objectIdFields: ["leadId"],
  },

  createFollowUp: {
    name: "createFollowUp",
    description:
      "Create a follow-up activity for a permitted CRM lead.",
    permission: "followups.create.own",
    access: "write",
    requiresConfirmation: true,
    required: ["leadId", "date", "comment"],
    allowed: [
      "leadId",
      "date",
      "comment",
      "type",
    ],
    objectIdFields: ["leadId"],
  },

  updateFollowUp: {
    name: "updateFollowUp",
    description:
      "Update an existing permitted follow-up activity.",
    permission: "followups.update.own",
    access: "write",
    requiresConfirmation: true,
    required: ["followUpId"],
    allowed: [
      "followUpId",
      "date",
      "comment",
      "status",
    ],
    objectIdFields: ["followUpId"],
  },

  // =====================================
  // CALLS AND WHATSAPP
  // =====================================

  getCallHistory: {
    name: "getCallHistory",
    description:
      "Retrieve available call history for permitted leads.",
    permission: "calls.read.own",
    access: "read",
    requiresConfirmation: false,
    required: ["leadId"],
    allowed: ["leadId", "limit"],
    objectIdFields: ["leadId"],
  },

  getWhatsAppHistory: {
    name: "getWhatsAppHistory",
    description:
      "Retrieve available WhatsApp history for permitted leads.",
    permission: "whatsapp.read.own",
    access: "read",
    requiresConfirmation: false,
    required: ["leadId"],
    allowed: ["leadId", "limit"],
    objectIdFields: ["leadId"],
  },

  // =====================================
  // COURSES AND BATCHES
  // =====================================

  getCourses: {
    name: "getCourses",
    description:
      "Retrieve available CRM courses.",
    permission: "courses.read",
    access: "read",
    requiresConfirmation: false,
    required: [],
    allowed: [],
    objectIdFields: [],
  },

  getBatches: {
    name: "getBatches",
    description:
      "Retrieve batches the authenticated user is permitted to access.",
    permission: "batches.read",
    access: "read",
    requiresConfirmation: false,
    required: [],
    allowed: ["courseId", "status"],
    objectIdFields: ["courseId"],
  },

  // =====================================
  // REPORTS
  // =====================================

  generateLeadReport: {
    name: "generateLeadReport",
    description:
      "Generate a lead report using verified CRM records and supported filters.",
    permission: "reports.read",
    access: "read",
    requiresConfirmation: false,
    required: [],
    allowed: [
      "startDate",
      "endDate",
      "status",
      "course",
      "source",
    ],
    objectIdFields: [],
  },
};

// =====================================
// REGISTRY HELPERS
// =====================================

export function getAIToolDefinition(toolName) {
  if (typeof toolName !== "string") return null;

  return AI_TOOL_REGISTRY[toolName] || null;
}

export function getAllAIToolDefinitions() {
  return Object.values(AI_TOOL_REGISTRY);
}
