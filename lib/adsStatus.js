/* ------------------------------------------------------------------ */
/*  Status helpers shared by the dashboard.                            */
/*  Nothing here assumes a fixed list: any status found in the data   */
/*  gets a colour and lands in a group, so no lead is ever hidden.     */
/* ------------------------------------------------------------------ */

// Non-overlapping groups: every lead belongs to exactly one, so the groups always add up to total leads.
export const GROUPS = [
  { key: "waiting", label: "Waiting", hint: "New Lead, Call Back", color: "#f59e0b", statuses: ["New Lead", "Call Back"] },
  { key: "warm", label: "Warm", hint: "Interested, Follow Up, Demo Requested", color: "#8b5cf6", statuses: ["Interested", "Course Interested", "Follow Up", "Demo Requested"] },
  { key: "won", label: "Won", hint: "Registered, Converted", color: "#059669", statuses: ["Registered", "Converted"] },
  { key: "notInterested", label: "Not interested", hint: "Said no", color: "#94a3b8", statuses: ["Not Interested"] },
  { key: "invalid", label: "Invalid", hint: "Wrong or fake lead", color: "#ef4444", statuses: ["Invalid"] },
  { key: "other", label: "Other statuses", hint: "Any status not listed above", color: "#0ea5e9", statuses: [] },
];

const GROUP_OF = {};
for (const g of GROUPS) for (const s of g.statuses) GROUP_OF[s] = g.key;

export const KNOWN_ORDER = [
  "New Lead", "Call Back", "Follow Up", "Interested", "Course Interested", "Demo Requested",
  "Registered", "Converted", "Not Interested", "Invalid",
];

const KNOWN_COLORS = {
  "New Lead": "#3b82f6",
  "Call Back": "#f59e0b",
  Interested: "#8b5cf6",
  "Course Interested": "#a855f7",
  "Follow Up": "#f97316",
  "Demo Requested": "#06b6d4",
  Converted: "#059669",
  Registered: "#22c55e",
  Invalid: "#ef4444",
  "Not Interested": "#94a3b8",
};

// Colours for statuses we have never seen before (stable per name).
const EXTRA = ["#0ea5e9", "#14b8a6", "#eab308", "#ec4899", "#6366f1", "#84cc16", "#f43f5e", "#d97706", "#0891b2", "#7c3aed"];

export function statusColor(name) {
  if (KNOWN_COLORS[name]) return KNOWN_COLORS[name];
  let h = 0;
  for (const ch of String(name || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return EXTRA[h % EXTRA.length];
}

export const groupOfStatus = (name) => GROUP_OF[name] || "other";

export function groupTotals(statuses) {
  const out = { waiting: 0, warm: 0, won: 0, notInterested: 0, invalid: 0, other: 0, total: 0 };
  for (const [name, value] of Object.entries(statuses || {})) {
    const n = Number(value) || 0;
    out[groupOfStatus(name)] += n;
    out.total += n;
  }
  return out;
}

// Every status present in the given ads, known ones first (pipeline order), then the rest by size.
export function collectStatuses(ads) {
  const map = {};
  for (const a of ads) for (const [k, v] of Object.entries(a.statuses || {})) map[k] = (map[k] || 0) + (Number(v) || 0);
  return Object.entries(map)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => {
      const ia = KNOWN_ORDER.indexOf(a.name);
      const ib = KNOWN_ORDER.indexOf(b.name);
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0) return -1;
      if (ib >= 0) return 1;
      return b.count - a.count;
    });
}