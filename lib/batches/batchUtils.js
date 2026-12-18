/* ---------- helpers ---------- */

export const formatTime = (value) => {
  if (!value) return "";
  const [hours, minutes] = value.split(":");
  const date = new Date();
  date.setHours(Number(hours), Number(minutes), 0, 0);
  return date.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
};

export const formatDate = (value) => {
  if (!value) return "Not set";
  // Parse YYYY-MM-DD as a local date to avoid timezone shifts.
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(value);
  if (Number.isNaN(date.getTime())) return "Invalid date";
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

export const formatMoney = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);

export const EMPTY_FORM = {
  name: "",
  courseId: "",
  tools: [],
  trainers: [],
  toolTrainerAssignments: {},
  startingDate: "",
  startingTime: "",
  endingTime: "",
  status: "upcoming",
  batchType: "regular",
  isWeekEndBatch: false,
  notes: "",
};

export const STATUS_OPTIONS = [
  { value: "upcoming", label: "Upcoming" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "completed", label: "Completed" },
];

export const BATCH_TYPE_OPTIONS = [
  { value: "regular", label: "Regular" },
  { value: "special", label: "Special" },
];

// Allowed values for filters that live in the URL (?status=, ?type=, ?weekend=)
export const VALID_STATUS_FILTERS = ["all", ...STATUS_OPTIONS.map((s) => s.value)];
export const VALID_TYPE_FILTERS = ["all", "regular", "special"];
export const VALID_WEEKEND_FILTERS = ["all", "weekend", "weekday"];

// Unknown / missing URL values fall back to "all"
export const pickParam = (value, allowed) => (allowed.includes(value) ? value : "all");

// Missing / unknown type always falls back to "regular"
export const normalizeBatchType = (value) =>
  String(value || "").toLowerCase() === "special" ? "special" : "regular";

export const batchTypeStyles = {
  regular: "bg-[#E3E2E0] text-[#32302C]",
  special: "bg-[#FADEC9] text-[#49290E]",
};

export const statusStyles = {
  upcoming: "bg-[#D3E5EF] text-[#183347]",
  active: "bg-[#DBEDDB] text-[#1C3829]",
  inactive: "bg-[#E3E2E0] text-[#32302C]",
  completed: "bg-[#E8DEEE] text-[#412454]",
};

export const TAG_COLORS = [
  "bg-[#E3E2E0] text-[#32302C]",
  "bg-[#EEE0DA] text-[#442A1E]",
  "bg-[#FADEC9] text-[#49290E]",
  "bg-[#FDECC8] text-[#402C1B]",
  "bg-[#DBEDDB] text-[#1C3829]",
  "bg-[#D3E5EF] text-[#183347]",
  "bg-[#E8DEEE] text-[#412454]",
  "bg-[#F5E0E9] text-[#4C2337]",
  "bg-[#FFE2DD] text-[#5D1715]",
];

export const tagColor = (key = "") => {
  let hash = 0;
  for (const ch of String(key)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return TAG_COLORS[hash % TAG_COLORS.length];
};

export const hoverBg = "hover:bg-[rgba(55,53,47,0.06)]";

// Sort order for tool chips: completed first, then ongoing, upcoming, not scheduled.
export const TOOL_STATE_ORDER = {
  completed: 0,
  ongoing: 1,
  upcoming: 2,
  notScheduled: 3,
};

export const toIdString = (value) => (value ? String(value) : null);

/**
 * Work out the state of every tool in a batch.
 * `toolCompletions` is the source of truth for completed tools; the session
 * fields are used for ongoing / upcoming, and as a fallback for completed.
 */
export function getToolStates(batch, batchTools) {
  const completedAtByTool = new Map(
    (batch.toolCompletions || []).map((c) => [
      String(c.toolId),
      c.completedAt ? new Date(c.completedAt).getTime() : 0,
    ])
  );

  const ongoingId = toIdString(batch.latestOngoingSession?.toolId);
  const upcomingId = toIdString(batch.latestUpcomingSession?.toolId);
  const completedSessionId = toIdString(batch.latestCompletedSession?.toolId);

  return batchTools
    .map((tool) => {
      const toolId = String(tool._id);
      let state = "notScheduled";

      if (completedAtByTool.has(toolId)) {
        state = "completed";
      } else if (ongoingId === toolId) {
        state = "ongoing";
      } else if (upcomingId === toolId) {
        state = "upcoming";
      } else if (completedSessionId === toolId) {
        // Fallback: completed session without a toolCompletions entry
        state = "completed";
      }

      return {
        tool,
        state,
        order: TOOL_STATE_ORDER[state],
        completedAt: completedAtByTool.get(toolId) || 0,
      };
    })
    .sort((a, b) => {
      if (a.order !== b.order) return a.order - b.order;
      // Completed tools: oldest completion first
      if (a.state === "completed") return a.completedAt - b.completedAt;
      return 0;
    });
}


