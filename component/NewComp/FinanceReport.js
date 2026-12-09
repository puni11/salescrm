"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";

/* ------------------------------ helpers ------------------------------ */

const inr = (n) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n || 0);

const compact = (n) =>
  new Intl.NumberFormat("en-IN", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n || 0);

const thisMonth = () =>
  new Date()
    .toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
    .slice(0, 7);

const fmtDate = (d) =>
  new Date(d).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    timeZone: "Asia/Kolkata",
  });

const detailHref = (id) => `/financial/report/${id}`;

const STATUS = {
  achieved: ["Achieved", "bg-green-100 text-green-800", "bg-green-600"],
  pending: ["In progress", "bg-blue-100 text-blue-800", "bg-blue-500"],
  target_not_assigned: [
    "No target",
    "bg-neutral-100 text-neutral-600",
    "bg-neutral-300",
  ],
};

const AVATARS = [
  "bg-rose-100 text-rose-700",
  "bg-sky-100 text-sky-700",
  "bg-amber-100 text-amber-700",
  "bg-emerald-100 text-emerald-700",
  "bg-violet-100 text-violet-700",
  "bg-orange-100 text-orange-700",
];

const avatarClass = (name = "") =>
  AVATARS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATARS.length];

const initials = (name = "?") =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

function exportCsv(rows, month) {
  const head = [
    "Counsellor",
    "Target",
    "Achievement",
    "Percentage",
    "Received",
    "Pending",
    "Students",
    "Split given",
    "Split received",
    "Status",
  ];

  const lines = [
    head,
    ...rows.map((c) => [
      c.counsellorName,
      c.target,
      c.achievement,
      c.percentage,
      c.received,
      c.pending,
      c.studentCount,
      c.splitGiven,
      c.splitReceived,
      c.status,
    ]),
  ];

  const csv = lines
    .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
    .join("\n");

  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));

  const a = document.createElement("a");
  a.href = url;
  a.download = `counsellor-achievement-${month}.csv`;
  a.click();

  URL.revokeObjectURL(url);
}

/* ------------------------------- colors ------------------------------- */

// Consistent muted pastel chart palette
const CHART_COLORS = {
  target: "#D6D3D1",
  achievement: "#94A3B8",
  received: "#A3B18A",
  pending: "#E9C46A",
  grid: "#F1F1EF",
  text: "#A3A3A3",
};

/* -------------------------------- cards -------------------------------- */

function Card({ title, right, children, className = "" }) {
  return (
    <div
      className={`rounded-xl border border-neutral-200 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] ${className}`}
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
          {title}
        </h3>
        {right}
      </div>

      {children}
    </div>
  );
}

/* -------------------------------- legend -------------------------------- */

const Legend = ({ items }) => (
  <div className="flex flex-wrap gap-3 text-xs text-neutral-500">
    {items.map(([label, color]) => (
      <span key={label} className="flex items-center gap-1.5">
        <span
          className="inline-block h-2.5 w-2.5 rounded-sm"
          style={{ background: color }}
        />
        {label}
      </span>
    ))}
  </div>
);

/* ----------------------------- grouped bars ----------------------------- */

function GroupedBars({ data }) {
  if (!data.length) {
    return (
      <p className="py-12 text-center text-sm text-neutral-400">
        No data for this month
      </p>
    );
  }

  // Bars are ranked by target percentage
  const ranked = [...data].sort(
    (a, b) =>
      (b.target > 0 ? b.achievement / b.target : 0) -
      (a.target > 0 ? a.achievement / a.target : 0)
  );

  // Amount-wise #1 counsellor (highest achievement amount)
  const topAmountId = [...data].sort(
    (a, b) => b.achievement - a.achievement
  )[0]?.id;

  const gw = 82;
  const L = 48;
  const T = 28;
  const B = 28;
  const H = 235;

  const W = Math.max(L + ranked.length * gw + 8, 500);

  const max = Math.max(
    ...ranked.flatMap((d) => [d.target, d.achievement, d.received]),
    1
  );

  const y = (v) => T + (1 - v / max) * (H - T - B);

  const bw = 16;
  const gap = 3;

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        style={{
          minWidth: ranked.length > 8 ? W : "100%",
          height: "auto",
          maxHeight: H,
        }}
        preserveAspectRatio="xMinYMin meet"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line
              x1={L}
              x2={W - 5}
              y1={y(max * t)}
              y2={y(max * t)}
              stroke="#F1F1EF"
            />
            <text
              x={L - 6}
              y={y(max * t) + 3}
              textAnchor="end"
              fontSize="9"
              fill="#A3A3A3"
            >
              {compact(max * t)}
            </text>
          </g>
        ))}

        {ranked.map((d, i) => {
          const x0 = L + i * gw + (gw - (3 * bw + 2 * gap)) / 2;

          const percentage =
            d.target > 0 ? Math.round((d.achievement / d.target) * 100) : 0;

          const bars = [
            [d.target, "#D6D3D1", "Target"],
            [d.achievement, "#94A3B8", "Achievement"],
            [d.received, "#A3B18A", "Received"],
          ];

          return (
            <g key={d.id}>
              {/* Rank (by %) + 💰 for the amount-wise #1 */}
              <text
                x={L + i * gw + gw / 2}
                y={12}
                textAnchor="middle"
                fontSize="10"
                fontWeight="700"
                fill={i === 0 ? "#B7791F" : "#737373"}
              >
                #{i + 1}
                {d.id === topAmountId ? " 💰" : ""}
              </text>

              {/* Achievement percentage */}
              <text
                x={L + i * gw + gw / 2}
                y={24}
                textAnchor="middle"
                fontSize="10"
                fontWeight="600"
                fill="#525252"
              >
                {percentage}%
              </text>

              {/* Bars */}
              {bars.map(([value, color, label], k) => (
                <rect
                  key={label}
                  x={x0 + k * (bw + gap)}
                  y={y(value)}
                  width={bw}
                  height={Math.max(H - B - y(value), 0)}
                  rx="3"
                  fill={color}
                >
                  <title>{`${d.name} | ${label}: ${inr(value)}`}</title>
                </rect>
              ))}

              {/* Counsellor */}
              <text
                x={L + i * gw + gw / 2}
                y={H - 8}
                textAnchor="middle"
                fontSize="9"
                fill="#525252"
              >
                {d.name.split(" ")[0].slice(0, 9)}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Amount-wise ranking list */}
      <div className="mt-4 border-t border-neutral-100 pt-3">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-neutral-500">
          Achievement ranking · Amount wise
        </p>

        <div className="space-y-3">
          {[...data]
            .sort((a, b) => b.achievement - a.achievement)
            .map((d, i) => (
              <div
                key={d.id}
                className={`flex items-center gap-3 rounded-lg text-xs ${
                  i === 0 ? "bg-amber-50 px-2 py-1.5" : ""
                }`}
              >
                <span className="w-6 font-semibold text-neutral-400">
                  {i === 0 ? "👑" : `#${i + 1}`}
                </span>

                <span className="w-28 shrink-0 truncate font-medium">
                  {d.name}
                </span>

                <div className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-100">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${(d.achievement / max) * 100}%`,
                      background: "#94A3B8",
                    }}
                  />
                </div>

                <span className="w-24 text-right font-semibold text-neutral-700">
                  {inr(d.achievement)}
                </span>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------- donut -------------------------------- */

function Donut({ segments, center, sub }) {
  const total = segments.reduce((s, x) => s + x.value, 0);

  const r = 44;
  const c = 2 * Math.PI * r;

  let offset = 0;

  return (
    <div className="flex items-center gap-5">
      <div className="relative h-28 w-28 shrink-0">
        <svg viewBox="0 0 110 110" className="h-full w-full -rotate-90">
          <circle
            cx="55"
            cy="55"
            r={r}
            fill="none"
            stroke="#F1F1EF"
            strokeWidth="14"
          />

          {total > 0 &&
            segments.map((seg) => {
              const len = (c * seg.value) / total;

              const el = (
                <circle
                  key={seg.label}
                  cx="55"
                  cy="55"
                  r={r}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="14"
                  strokeDasharray={`${len} ${c - len}`}
                  strokeDashoffset={-offset}
                />
              );

              offset += len;
              return el;
            })}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-lg font-semibold">{center}</span>
          <span className="text-[11px] text-neutral-500">{sub}</span>
        </div>
      </div>

      <div className="space-y-2 text-sm">
        {segments.map((seg) => (
          <div key={seg.label}>
            <div className="flex items-center gap-2 text-xs text-neutral-500">
              <span
                className="inline-block h-2.5 w-2.5 rounded-sm"
                style={{ background: seg.color }}
              />
              {seg.label}
            </div>

            <div className="font-semibold">{seg.display}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------- page -------------------------------- */

export default function AdminAchievementPage({ session }) {
  const [month, setMonth] = useState(thisMonth());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sort, setSort] = useState({ key: "percentage", dir: "desc" });
  const [openId, setOpenId] = useState(null);

  /* ----------------------------- fetch API ----------------------------- */

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      setError("");

      try {
        const res = await fetch(`/api/achievement?month=${month}`);
        const json = await res.json();

        if (!json.success) {
          throw new Error(json.message || "Unable to load achievement data");
        }

        if (!cancelled) setData(json);
      } catch (e) {
        if (!cancelled) setError(e.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [month]);

  const s = data?.summary;
  const list = data?.data || [];

  /* ------------------------------ table rows ------------------------------ */

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();

    return list
      .filter(
        (c) =>
          (statusFilter === "all" || c.status === statusFilter) &&
          (!q || c.counsellorName.toLowerCase().includes(q))
      )
      .sort((a, b) => {
        const A = a[sort.key];
        const B = b[sort.key];

        const cmp = typeof A === "string" ? A.localeCompare(B) : A - B;

        return sort.dir === "asc" ? cmp : -cmp;
      });
  }, [list, search, statusFilter, sort]);

  /* ------------------------------ chart data ------------------------------ */

  const chartData = useMemo(
    () =>
      list
        .filter((c) => c.target > 0 || c.achievement > 0)
        .sort((a, b) => b.achievement - a.achievement)
        .map((c) => ({
          id: c.counsellorId,
          name: c.counsellorName,
          target: c.target,
          achievement: c.achievement,
          received: c.received,
        })),
    [list]
  );

  const leaderboard = useMemo(
    () =>
      list
        .filter((c) => c.target > 0)
        .sort((a, b) => b.percentage - a.percentage),
    [list]
  );

  const collection = useMemo(
    () =>
      list
        .filter((c) => c.achievement > 0)
        .sort((a, b) => b.achievement - a.achievement),
    [list]
  );

  const maxAch = Math.max(...collection.map((c) => c.achievement), 1);

  const top = leaderboard[0]; // #1 by target percentage
  const topAmount = collection[0]; // #1 by achievement amount

  /* ------------------------------- permissions ------------------------------- */

  if (session?.user?.role !== "admin") {
    return (
      <div className="mx-auto max-w-3xl px-6 py-10">
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-700">
          You are not authorized to view this page.
        </div>
      </div>
    );
  }

  const toggleSort = (key) =>
    setSort((p) =>
      p.key === key
        ? { key, dir: p.dir === "asc" ? "desc" : "asc" }
        : { key, dir: "desc" }
    );

  const Th = ({ k, children, right }) => (
    <th
      className={`px-3 py-2.5 font-medium ${right ? "text-right" : "text-left"}`}
    >
      <button
        onClick={() => toggleSort(k)}
        className="inline-flex items-center gap-1 hover:text-neutral-900"
      >
        {children}

        <span
          className={sort.key === k ? "text-neutral-900" : "text-neutral-300"}
        >
          {sort.key === k ? (sort.dir === "asc" ? "↑" : "↓") : "↕"}
        </span>
      </button>
    </th>
  );

  /* -------------------------------- render -------------------------------- */

  return (
    <div className="mx-auto bg-white text-neutral-800">
      {/* Header */}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-neutral-900">
            Monthly Achievement
          </h1>

          <p className="mt-1 text-sm text-neutral-500">
            Monthly targets, collections and split-adjusted performance for
            every counsellor
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm outline-none focus:border-neutral-500"
          />

          <button
            onClick={() => exportCsv(rows, month)}
            disabled={!rows.length}
            className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50 disabled:opacity-40"
          >
            ⬇ Export CSV
          </button>
        </div>
      </div>

      {/* Error */}

      {error && (
        <div className="mt-6 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Loading */}

      {loading && !data && (
        <div className="mt-8 grid animate-pulse gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-neutral-100" />
          ))}

          <div className="h-64 rounded-xl bg-neutral-100 sm:col-span-2 lg:col-span-5" />
        </div>
      )}

      {s && (
        <>
          {/* Callouts */}

          <div className="mt-6 space-y-2 grid grid-cols-2 gap-3 ">
            {top && (
              <div className="flex items-center gap-3 rounded-lg bg-amber-50 px-4 py-2.5 text-sm">
                <span className="text-lg">🏆</span>

                <span>
                  <b>{top.counsellorName}</b> is leading this month at{" "}
                  <b>{top.percentage}%</b> of target ({inr(top.achievement)} of{" "}
                  {inr(top.target)}).
                </span>
              </div>
            )}

            {topAmount && (
              <div className="flex items-center gap-3 rounded-lg bg-emerald-50 px-4 py-2.5 text-sm">
                <span className="text-lg">💰</span>

                <span>
                  <b>{topAmount.counsellorName}</b> is #1 by amount
                  {top?.counsellorId === topAmount.counsellorId
                    ? " as well"
                    : ""}{" "}
                  with <b>{inr(topAmount.achievement)}</b>
                  {s.totalAchievement > 0
                    ? ` (${Math.round(
                        (topAmount.achievement / s.totalAchievement) * 100
                      )}% of total company sales achievement)`
                    : ""}
                  .
                </span>
              </div>
            )}

            {s.targetNotAssigned > 0 && (
              <div className="flex items-center gap-3 rounded-lg bg-neutral-100 px-4 py-2.5 text-sm">
                <span className="text-lg">🎯</span>

                <span>
                  <b>{s.targetNotAssigned}</b> counsellor
                  {s.targetNotAssigned > 1 ? "s have" : " has"} no target
                  assigned for this month.
                </span>
              </div>
            )}

            {s.unallocatedSplit > 0 && (
              <div className="flex items-center gap-3 rounded-lg bg-orange-50 px-4 py-2.5 text-sm">
                <span className="text-lg">🔀</span>

                <span>
                  <b>{inr(s.unallocatedSplit)}</b> of split amount is set to
                  “No counsellor” and is not credited to anyone.
                </span>
              </div>
            )}
          </div>

          {/* KPIs */}

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              [
                "Total target",
                inr(s.totalTarget),
                `${s.totalCounsellors} counsellors`,
                "bg-neutral-300",
              ],
              [
                "Achievement",
                inr(s.totalAchievement),
                `${s.overallPercentage}% of target`,
                "bg-slate-400",
              ],
              [
                "Fee received",
                inr(s.totalReceived),
                `${s.overallCollectionPercentage}% collected`,
                "bg-[#A3B18A]",
              ],
              [
                "Fee pending",
                inr(s.totalPending),
                "yet to be collected",
                "bg-[#E9C46A]",
              ],
              [
                "Students",
                s.totalStudents,
                `${s.achievedCounsellors} achieved · ${s.pendingCounsellors} in progress`,
                "bg-blue-300",
              ],
            ].map(([label, value, sub, dot]) => (
              <div
                key={label}
                className="rounded-xl border border-neutral-200 p-4 transition hover:shadow-sm"
              >
                <div className="flex items-center gap-2 text-xs text-neutral-500">
                  <span className={`h-2 w-2 rounded-full ${dot}`} />
                  {label}
                </div>

                <div className="mt-1.5 text-2xl font-semibold tracking-tight">
                  {value}
                </div>

                <div className="mt-0.5 text-xs text-neutral-400">{sub}</div>
              </div>
            ))}
          </div>

          {/* Overall progress */}

          <div className="mt-4 rounded-xl border border-neutral-200 p-4">
            <div className="mb-1.5 flex justify-between text-xs text-neutral-500">
              <span>
                Overall target progress · {inr(s.totalRemaining)} to go
              </span>

              <span className="font-medium text-neutral-800">
                {s.overallPercentage}%
              </span>
            </div>

            <div className="h-2.5 overflow-hidden rounded-full bg-neutral-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-slate-400 to-slate-600 transition-all duration-700"
                style={{ width: `${Math.min(s.overallPercentage, 100)}%` }}
              />
            </div>
          </div>

          {/* Charts row 1 */}

          <div className="mt-4 grid gap-4 lg:grid-cols-12">
            <Card
              title="Target vs achievement vs received"
              className="lg:col-span-8"
              right={
                <Legend
                  items={[
                    ["Target", CHART_COLORS.target],
                    ["Achievement", CHART_COLORS.achievement],
                    ["Received", CHART_COLORS.received],
                  ]}
                />
              }
            >
              <GroupedBars data={chartData} />
            </Card>

            <div className="grid gap-4 lg:col-span-4">
              <Card title="Fee collection">
                <Donut
                  center={`${Math.round(s.overallCollectionPercentage)}%`}
                  sub="collected"
                  segments={[
                    {
                      label: "Received",
                      value: s.totalReceived,
                      color: CHART_COLORS.received,
                      display: inr(s.totalReceived),
                    },
                    {
                      label: "Pending",
                      value: s.totalPending,
                      color: CHART_COLORS.pending,
                      display: inr(s.totalPending),
                    },
                  ]}
                />
              </Card>

              <Card title="Counsellor status">
                <Donut
                  center={s.totalCounsellors}
                  sub="counsellors"
                  segments={[
                    {
                      label: "Achieved",
                      value: s.achievedCounsellors,
                      color: CHART_COLORS.received,
                      display: s.achievedCounsellors,
                    },
                    {
                      label: "In progress",
                      value: s.pendingCounsellors,
                      color: "#94A3B8",
                      display: s.pendingCounsellors,
                    },
                    {
                      label: "No target",
                      value: s.targetNotAssigned,
                      color: CHART_COLORS.target,
                      display: s.targetNotAssigned,
                    },
                  ]}
                />
              </Card>
            </div>
          </div>

          {/* Charts row 2 */}

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {/* Target leaderboard */}

            <Card title="Target leaderboard">
              <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {leaderboard.length === 0 && (
                  <p className="py-8 text-center text-sm text-neutral-400">
                    No targets assigned
                  </p>
                )}

                {leaderboard.map((c, i) => (
                  <div
                    key={c.counsellorId}
                    className="flex items-center gap-3 text-sm"
                  >
                    <span className="w-5 text-right text-xs text-neutral-400">
                      {i + 1}
                    </span>

                    <span
                      className="w-32 shrink-0 truncate"
                      title={c.counsellorName}
                    >
                      {c.counsellorName}
                    </span>

                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-neutral-100">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(c.percentage, 100)}%`,
                          background:
                            c.percentage >= 100
                              ? CHART_COLORS.received
                              : c.percentage >= 50
                                ? CHART_COLORS.achievement
                                : CHART_COLORS.pending,
                        }}
                      />
                    </div>

                    <span className="w-14 text-right text-xs font-medium">
                      {c.percentage}%
                    </span>
                  </div>
                ))}
              </div>
            </Card>

            {/* Collection by counsellor */}

            <Card
              title="Collection by counsellor"
              right={
                <Legend
                  items={[
                    ["Received", CHART_COLORS.received],
                    ["Pending", CHART_COLORS.pending],
                  ]}
                />
              }
            >
              <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {collection.length === 0 && (
                  <p className="py-8 text-center text-sm text-neutral-400">
                    No achievement yet
                  </p>
                )}

                {collection.map((c) => (
                  <div
                    key={c.counsellorId}
                    className="flex items-center gap-3 text-sm"
                  >
                    <span
                      className="w-32 shrink-0 truncate"
                      title={c.counsellorName}
                    >
                      {c.counsellorName}
                    </span>

                    <div className="flex h-2.5 flex-1 overflow-hidden rounded-full bg-neutral-100">
                      <div
                        className="flex h-full overflow-hidden rounded-full"
                        style={{
                          width: `${Math.min(
                            (c.achievement / maxAch) * 100,
                            100
                          )}%`,
                        }}
                      >
                        <div
                          className="h-full"
                          style={{
                            width: `${
                              c.achievement > 0
                                ? Math.min(
                                    (c.received / c.achievement) * 100,
                                    100
                                  )
                                : 0
                            }%`,
                            background: CHART_COLORS.received,
                          }}
                        />

                        <div
                          className="h-full flex-1"
                          style={{ background: CHART_COLORS.pending }}
                        />
                      </div>
                    </div>

                    <span className="w-36 text-right text-xs text-neutral-500">
                      {compact(c.received)} / {compact(c.achievement)}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Table */}

          <div className="mt-6 overflow-hidden rounded-xl border border-neutral-200">
            <div className="flex flex-wrap items-center gap-2 border-b border-neutral-200 p-3">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search counsellor…"
                className="w-56 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm outline-none focus:border-neutral-500"
              />

              <div className="flex gap-1">
                {[
                  ["all", "All"],
                  ["achieved", "Achieved"],
                  ["pending", "In progress"],
                  ["target_not_assigned", "No target"],
                ].map(([k, label]) => (
                  <button
                    key={k}
                    onClick={() => setStatusFilter(k)}
                    className={`rounded-full px-3 py-1 text-xs transition ${
                      statusFilter === k
                        ? "bg-neutral-900 text-white"
                        : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <span className="ml-auto text-xs text-neutral-500">
                {rows.length} of {list.length} counsellors
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px] text-[13px]">
                <thead className="bg-neutral-50 text-xs text-neutral-500">
                  <tr>
                    <Th k="counsellorName">Counsellor</Th>
                    <Th k="target" right>
                      Target
                    </Th>
                    <Th k="achievement" right>
                      Achievement
                    </Th>
                    <Th k="percentage">Progress</Th>
                    <Th k="received" right>
                      Received
                    </Th>
                    <Th k="pending" right>
                      Pending
                    </Th>
                    <Th k="studentCount" right>
                      Students
                    </Th>

                    <th className="px-3 py-2.5 text-left font-medium">Split</th>

                    <th className="px-3 py-2.5 text-left font-medium">
                      Status
                    </th>

                    <th className="w-16" />
                  </tr>
                </thead>

                <tbody>
                  {rows.length === 0 && (
                    <tr>
                      <td
                        colSpan={10}
                        className="px-3 py-10 text-center text-neutral-400"
                      >
                        No counsellors match
                      </td>
                    </tr>
                  )}

                  {rows.map((c) => {
                    const [label, badge, bar] = STATUS[c.status];
                    const open = openId === c.counsellorId;

                    return (
                      <Fragment key={c.counsellorId}>
                        <tr
                          onClick={() =>
                            setOpenId(open ? null : c.counsellorId)
                          }
                          className="cursor-pointer border-t border-neutral-100 hover:bg-neutral-50"
                        >
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`text-[10px] text-neutral-400 transition-transform ${
                                  open ? "rotate-90" : ""
                                }`}
                              >
                                ▶
                              </span>

                              <span
                                className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-semibold ${avatarClass(
                                  c.counsellorName
                                )}`}
                              >
                                {initials(c.counsellorName)}
                              </span>

                              <span className="font-medium">
                                {c.counsellorName}
                              </span>
                            </div>
                          </td>

                          <td className="px-3 py-2.5 text-right text-neutral-600">
                            {c.target ? inr(c.target) : "—"}
                          </td>

                          <td className="px-3 py-2.5 text-right font-medium">
                            {inr(c.achievement)}
                          </td>

                          <td className="px-3 py-2.5">
                            {c.target > 0 ? (
                              <div className="flex items-center gap-2">
                                <div className="h-1.5 w-24 overflow-hidden rounded-full bg-neutral-100">
                                  <div
                                    className={`h-full rounded-full ${bar}`}
                                    style={{
                                      width: `${Math.min(c.percentage, 100)}%`,
                                    }}
                                  />
                                </div>

                                <span className="w-12 text-xs">
                                  {c.percentage}%
                                </span>
                              </div>
                            ) : (
                              <span className="text-neutral-300">—</span>
                            )}
                          </td>

                          <td className="px-3 py-2.5 text-right text-green-700">
                            {inr(c.received)}
                          </td>

                          <td className="px-3 py-2.5 text-right text-amber-700">
                            {inr(c.pending)}
                          </td>

                          <td className="px-3 py-2.5 text-right">
                            {c.studentCount}
                          </td>

                          <td className="px-3 py-2.5 text-xs">
                            {c.splitGiven > 0 && (
                              <span className="mr-2 text-orange-700">
                                −{compact(c.splitGiven)}
                              </span>
                            )}

                            {c.splitReceived > 0 && (
                              <span className="text-blue-700">
                                +{compact(c.splitReceived)}
                              </span>
                            )}

                            {!c.splitGiven && !c.splitReceived && (
                              <span className="text-neutral-300">—</span>
                            )}
                          </td>

                          <td className="px-3 py-2.5">
                            <span
                              className={`rounded px-2 py-0.5 text-xs font-medium ${badge}`}
                            >
                              {label}
                            </span>
                          </td>

                          <td className="px-3 py-2.5 text-right">
                            <Link
                              href={detailHref(c.counsellorId)}
                              onClick={(e) => e.stopPropagation()}
                              className="text-xs text-neutral-500 hover:text-neutral-900 hover:underline"
                            >
                              View
                            </Link>
                          </td>
                        </tr>

                        {/* Expanded student details */}

                        {open && (
                          <tr className="bg-neutral-50/70">
                            <td colSpan={10} className="px-6 py-3">
                              {c.students.length === 0 ? (
                                <p className="py-2 text-xs text-neutral-400">
                                  No students this month
                                </p>
                              ) : (
                                <table className="w-full text-xs">
                                  <thead>
                                    <tr className="text-left text-neutral-400">
                                      <th className="py-1 pr-3 font-medium">
                                        Student
                                      </th>

                                      <th className="py-1 pr-3 font-medium">
                                        Assigned
                                      </th>

                                      <th className="py-1 pr-3 text-right font-medium">
                                        Fee
                                      </th>

                                      <th className="py-1 pr-3 font-medium">
                                        Split
                                      </th>

                                      <th className="py-1 pr-3 text-right font-medium">
                                        Credited
                                      </th>

                                      <th className="py-1 pr-3 text-right font-medium">
                                        Received
                                      </th>

                                      <th className="py-1 text-right font-medium">
                                        Pending
                                      </th>
                                    </tr>
                                  </thead>

                                  <tbody>
                                    {[...c.students]
                                      .sort(
                                        (a, b) =>
                                          new Date(a.assignedAt) -
                                          new Date(b.assignedAt)
                                      )
                                      .map((st) => (
                                        <tr
                                          key={st.assignmentId}
                                          className="border-t border-neutral-200/70"
                                        >
                                          <td className="py-1.5 pr-3 font-medium">
                                            {st.studentName}

                                            {st.type === "received" && (
                                              <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 font-normal text-blue-700">
                                                from {st.fromCounsellorName}
                                              </span>
                                            )}
                                          </td>

                                          <td className="py-1.5 pr-3 text-neutral-500">
                                            {fmtDate(st.assignedAt)}
                                          </td>

                                          <td className="py-1.5 pr-3 text-right">
                                            {inr(st.totalFee)}
                                          </td>

                                          <td className="py-1.5 pr-3">
                                            {st.split ? (
                                              <span className="rounded bg-orange-50 px-1.5 py-0.5 text-orange-700">
                                                {st.type === "own"
                                                  ? `${st.split.percentage}% → ${st.split.counsellorName}`
                                                  : `${st.split.percentage}% received`}
                                              </span>
                                            ) : (
                                              <span className="text-neutral-300">
                                                —
                                              </span>
                                            )}
                                          </td>

                                          <td className="py-1.5 pr-3 text-right font-medium">
                                            {inr(st.creditedAmount)}
                                          </td>

                                          <td className="py-1.5 pr-3 text-right text-green-700">
                                            {inr(st.receivedAmount)}
                                          </td>

                                          <td className="py-1.5 text-right text-amber-700">
                                            {st.pendingAmount > 0
                                              ? inr(st.pendingAmount)
                                              : "—"}
                                          </td>
                                        </tr>
                                      ))}
                                  </tbody>
                                </table>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>

                {/* Footer totals */}

                {rows.length > 0 && (
                  <tfoot className="border-t border-neutral-200 bg-neutral-50 text-xs font-semibold">
                    <tr>
                      <td className="px-3 py-2.5">Total (shown)</td>

                      <td className="px-3 py-2.5 text-right">
                        {inr(rows.reduce((t, c) => t + c.target, 0))}
                      </td>

                      <td className="px-3 py-2.5 text-right">
                        {inr(rows.reduce((t, c) => t + c.achievement, 0))}
                      </td>

                      <td />

                      <td className="px-3 py-2.5 text-right text-green-700">
                        {inr(rows.reduce((t, c) => t + c.received, 0))}
                      </td>

                      <td className="px-3 py-2.5 text-right text-amber-700">
                        {inr(rows.reduce((t, c) => t + c.pending, 0))}
                      </td>

                      <td className="px-3 py-2.5 text-right">
                        {rows.reduce((t, c) => t + c.studentCount, 0)}
                      </td>

                      <td colSpan={3} />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}