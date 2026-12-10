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

const monthLabel = (m) =>
  new Date(`${m}-01T00:00:00`).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });

const fmtDate = (d) =>
  new Date(d).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    timeZone: "Asia/Kolkata",
  });

const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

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

function downloadCsv(lines, filename) {
  const csv = lines
    .map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\n");

  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportCsv(rows, month) {
  downloadCsv(
    [
      ["Counsellor", "Target", "Achievement", "Percentage", "Received", "Pending", "Students", "Split given", "Split received", "Status"],
      ...rows.map((c) => [
        c.counsellorName, c.target, c.achievement, c.percentage, c.received,
        c.pending, c.studentCount, c.splitGiven, c.splitReceived, c.status,
      ]),
    ],
    `counsellor-achievement-${month}.csv`
  );
}

function exportCertCsv(report, month) {
  downloadCsv(
    [
      ["Date", "Student", "Batch", "Certification", "Sold by", "MRP", "Landing price"],
      ...report.records.map((r) => [
        new Date(r.soldAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }),
        r.studentName || r.studentId, r.batchName || r.batchId,
        r.certificationName, r.soldBy || "", r.mrp, r.landingPrice,
      ]),
    ],
    `certification-sales-${month}.csv`
  );
}

/* ------------------------------- colors ------------------------------- */

const CHART_COLORS = {
  target: "#D6D3D1",
  achievement: "#94A3B8",
  received: "#A3B18A",
  pending: "#E9C46A",
  certification: "#C4A484",
  grid: "#F1F1EF",
  text: "#A3A3A3",
};

/* --------------------------- report building blocks --------------------------- */

function Section({ id, number, title, subtitle, right, children }) {
  return (
    <section id={id} className="scroll-mt-6 border-t border-neutral-900 pt-5 print:break-before-page">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-400">
            Section {number}
          </p>
          <h2 className="mt-0.5 text-xl font-bold tracking-tight text-neutral-900">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-neutral-500">{subtitle}</p>}
        </div>
        {right && <div className="print:hidden">{right}</div>}
      </div>
      <div className="space-y-5">{children}</div>
    </section>
  );
}

// Row of key figures separated by thin rules, like the top of a printed report
function Figures({ items }) {
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-neutral-200 sm:grid-cols-3 lg:grid-cols-5">
      {items.map(({ label, value, sub, dot, delta }) => (
        <div key={label} className="border-b border-r border-neutral-200 p-4 last:border-r-0">
          <div className="flex items-center gap-2 text-xs text-neutral-500">
            {dot && <span className={`h-2 w-2 rounded-full ${dot}`} />}
            {label}
          </div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-neutral-400">
            {delta}
            {sub}
          </div>
        </div>
      ))}
    </div>
  );
}

function Delta({ current, previous }) {
  if (!previous) {
    return current ? <span className="font-medium text-neutral-500">New</span> : null;
  }
  const change = Math.round(((current - previous) / previous) * 100);
  if (change === 0) return <span className="font-medium text-neutral-500">0%</span>;
  return (
    <span className={`font-medium ${change > 0 ? "text-green-700" : "text-red-600"}`}>
      {change > 0 ? "▲" : "▼"} {Math.abs(change)}%
    </span>
  );
}

function Highlights({ items }) {
  const shown = items.filter(Boolean);
  if (!shown.length) return null;
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {shown.map(({ icon, tone, text }, i) => (
        <li key={i} className={`flex items-start gap-3 rounded-lg px-4 py-2.5 text-sm ${tone}`}>
          <span className="text-base leading-5">{icon}</span>
          <span className="leading-5">{text}</span>
        </li>
      ))}
    </ul>
  );
}

function ShareBar({ value, color = CHART_COLORS.achievement }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-neutral-100">
        <div className="h-full rounded-full" style={{ width: `${Math.min(value, 100)}%`, background: color }} />
      </div>
      <span className="w-10 text-xs tabular-nums text-neutral-500">{Math.round(value)}%</span>
    </div>
  );
}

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

const Legend = ({ items }) => (
  <div className="flex flex-wrap gap-3 text-xs text-neutral-500">
    {items.map(([label, color]) => (
      <span key={label} className="flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: color }} />
        {label}
      </span>
    ))}
  </div>
);

/* ----------------------------- grouped bars ----------------------------- */

function GroupedBars({ data }) {
  if (!data.length) {
    return <p className="py-12 text-center text-sm text-neutral-400">No data for this month</p>;
  }

  // Bars are ranked by target percentage
  const ranked = [...data].sort(
    (a, b) =>
      (b.target > 0 ? b.achievement / b.target : 0) -
      (a.target > 0 ? a.achievement / a.target : 0)
  );

  // Amount-wise #1 counsellor (highest achievement amount)
  const topAmountId = [...data].sort((a, b) => b.achievement - a.achievement)[0]?.id;

  const gw = 82;
  const L = 48;
  const T = 28;
  const B = 28;
  const H = 235;
  const W = Math.max(L + ranked.length * gw + 8, 500);
  const max = Math.max(...ranked.flatMap((d) => [d.target, d.achievement, d.received]), 1);
  const y = (v) => T + (1 - v / max) * (H - T - B);
  const bw = 16;
  const gap = 3;

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        style={{ minWidth: ranked.length > 8 ? W : "100%", height: "auto", maxHeight: H }}
        preserveAspectRatio="xMinYMin meet"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line x1={L} x2={W - 5} y1={y(max * t)} y2={y(max * t)} stroke="#F1F1EF" />
            <text x={L - 6} y={y(max * t) + 3} textAnchor="end" fontSize="9" fill="#A3A3A3">
              {compact(max * t)}
            </text>
          </g>
        ))}

        {ranked.map((d, i) => {
          const x0 = L + i * gw + (gw - (3 * bw + 2 * gap)) / 2;
          const percentage = d.target > 0 ? Math.round((d.achievement / d.target) * 100) : 0;
          const bars = [
            [d.target, "#D6D3D1", "Target"],
            [d.achievement, "#94A3B8", "Achievement"],
            [d.received, "#A3B18A", "Received"],
          ];

          return (
            <g key={d.id}>
              <text x={L + i * gw + gw / 2} y={12} textAnchor="middle" fontSize="10" fontWeight="700" fill={i === 0 ? "#B7791F" : "#737373"}>
                #{i + 1}
                {d.id === topAmountId ? " 💰" : ""}
              </text>
              <text x={L + i * gw + gw / 2} y={24} textAnchor="middle" fontSize="10" fontWeight="600" fill="#525252">
                {percentage}%
              </text>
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
              <text x={L + i * gw + gw / 2} y={H - 8} textAnchor="middle" fontSize="9" fill="#525252">
                {d.name.split(" ")[0].slice(0, 9)}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="mt-4 border-t border-neutral-100 pt-3">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-neutral-500">
          Achievement ranking · Amount wise
        </p>
        <div className="space-y-3">
          {[...data]
            .sort((a, b) => b.achievement - a.achievement)
            .map((d, i) => (
              <div key={d.id} className={`flex items-center gap-3 rounded-lg text-xs ${i === 0 ? "bg-amber-50 px-2 py-1.5" : ""}`}>
                <span className="w-6 font-semibold text-neutral-400">{i === 0 ? "👑" : `#${i + 1}`}</span>
                <span className="w-28 shrink-0 truncate font-medium">{d.name}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-100">
                  <div className="h-full rounded-full" style={{ width: `${(d.achievement / max) * 100}%`, background: "#94A3B8" }} />
                </div>
                <span className="w-24 text-right font-semibold text-neutral-700">{inr(d.achievement)}</span>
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
          <circle cx="55" cy="55" r={r} fill="none" stroke="#F1F1EF" strokeWidth="14" />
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
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: seg.color }} />
              {seg.label}
            </div>
            <div className="font-semibold">{seg.display}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ----------------------------- daily bars ----------------------------- */

function DailyBars({ days }) {
  const max = Math.max(...days.map((d) => d.revenue), 1);
  const H = 120;
  const bw = 100 / days.length;

  return (
    <div>
      <svg viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" className="h-32 w-full">
        {[0.5, 1].map((t) => (
          <line key={t} x1="0" x2="100" y1={H - 14 - t * (H - 24)} y2={H - 14 - t * (H - 24)} stroke="#F1F1EF" strokeWidth="0.3" />
        ))}
        {days.map((d, i) => {
          const h = (d.revenue / max) * (H - 24);
          return (
            <rect
              key={d.date}
              x={i * bw + bw * 0.15}
              y={H - 14 - h}
              width={bw * 0.7}
              height={Math.max(h, d.count ? 1 : 0)}
              rx="0.6"
              fill={d.count ? CHART_COLORS.certification : "#F1F1EF"}
            >
              <title>{`${fmtDate(`${d.date}T00:00:00+05:30`)} · ${d.count} sold · ${inr(d.revenue)}`}</title>
            </rect>
          );
        })}
      </svg>
      <div className="mt-1 flex justify-between text-[10px] text-neutral-400">
        <span>{fmtDate(`${days[0].date}T00:00:00+05:30`)}</span>
        <span>{fmtDate(`${days[Math.floor(days.length / 2)].date}T00:00:00+05:30`)}</span>
        <span>{fmtDate(`${days[days.length - 1].date}T00:00:00+05:30`)}</span>
      </div>
    </div>
  );
}

/* ------------------------- certification report ------------------------- */

function CertificationReport({ report, error, loading, month }) {
  const [showAll, setShowAll] = useState(false);

  if (error) {
    return <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>;
  }
  if (loading && !report) {
    return <div className="h-40 animate-pulse rounded-xl bg-neutral-100" />;
  }
  if (!report) return null;

  const { summary: cs, byCertification, bySeller, notSold, daily, records } = report;
  const topCert = byCertification[0];
  const topSeller = bySeller[0];
  const bestDay = [...daily].sort((a, b) => b.revenue - a.revenue)[0];
  const shownRecords = showAll ? records : records.slice(0, 10);

  if (!cs.count) {
    return (
      <div className="rounded-xl border border-dashed border-neutral-300 px-6 py-10 text-center">
        <p className="text-sm font-medium text-neutral-700">No certifications sold in {monthLabel(month)}</p>
        <p className="mt-1 text-xs text-neutral-500">
          Last month: {cs.previous.count} sold · {inr(cs.previous.revenue)}
        </p>
      </div>
    );
  }

  return (
    <>
      <Figures
        items={[
          {
            label: "Certifications sold",
            value: cs.count,
            dot: "bg-[#C4A484]",
            delta: <Delta current={cs.count} previous={cs.previous.count} />,
            sub: "vs last month",
          },
          {
            label: "Revenue (landing)",
            value: inr(cs.revenue),
            dot: "bg-[#A3B18A]",
            delta: <Delta current={cs.revenue} previous={cs.previous.revenue} />,
            sub: "vs last month",
          },
          { label: "Average price", value: inr(cs.avgPrice), dot: "bg-slate-400", sub: "per certification" },
          {
            label: "Discount given",
            value: inr(cs.discount),
            dot: "bg-[#E9C46A]",
            sub: `${pct(cs.discount, cs.mrpValue)}% off ${inr(cs.mrpValue)} MRP`,
          },
          {
            label: "Students",
            value: cs.students,
            dot: "bg-blue-300",
            sub: `${byCertification.length} of ${cs.activeCatalogue} certifications sold`,
          },
        ]}
      />

      <Highlights
        items={[
          topCert && {
            icon: "🎓",
            tone: "bg-amber-50",
            text: (
              <>
                <b>{topCert.name}</b> is the top certification with <b>{topCert.count}</b> sold,{" "}
                <b>{inr(topCert.revenue)}</b> ({Math.round(topCert.share)}% of certification revenue).
              </>
            ),
          },
          topSeller && {
            icon: "🏅",
            tone: "bg-emerald-50",
            text: (
              <>
                <b>{topSeller.name}</b> sold the most: <b>{topSeller.count}</b> certification
                {topSeller.count === 1 ? "" : "s"} worth <b>{inr(topSeller.revenue)}</b>.
              </>
            ),
          },
          bestDay?.count > 0 && {
            icon: "📅",
            tone: "bg-sky-50",
            text: (
              <>
                Best day was <b>{fmtDate(`${bestDay.date}T00:00:00+05:30`)}</b> with {bestDay.count} sold (
                {inr(bestDay.revenue)}).
              </>
            ),
          },
          notSold.length > 0 && {
            icon: "📭",
            tone: "bg-neutral-100",
            text: (
              <>
                <b>{notSold.length}</b> active certification{notSold.length === 1 ? " was" : "s were"} not sold:{" "}
                {notSold.slice(0, 4).map((c) => c.name).join(", ")}
                {notSold.length > 4 ? ` and ${notSold.length - 4} more` : ""}.
              </>
            ),
          },
        ]}
      />

      <Card title="Daily certification revenue" right={<Legend items={[["Revenue", CHART_COLORS.certification]]} />}>
        <DailyBars days={daily} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* By certification */}
        <Card title="By certification">
          <table className="w-full text-[13px]">
            <thead className="text-xs text-neutral-400">
              <tr>
                <th className="pb-2 text-left font-medium">Certification</th>
                <th className="pb-2 text-right font-medium">Sold</th>
                <th className="pb-2 text-right font-medium">Revenue</th>
                <th className="pb-2 pl-4 text-left font-medium">Share</th>
              </tr>
            </thead>
            <tbody>
              {byCertification.map((c) => (
                <tr key={c.certificationId} className="border-t border-neutral-100">
                  <td className="py-2 pr-2">
                    <p className="max-w-44 truncate font-medium" title={c.name}>{c.name}</p>
                    <p className="text-[11px] text-neutral-400">avg {inr(c.avgPrice)}</p>
                  </td>
                  <td className="py-2 text-right tabular-nums">{c.count}</td>
                  <td className="py-2 text-right font-medium tabular-nums">{inr(c.revenue)}</td>
                  <td className="py-2 pl-4"><ShareBar value={c.share} color={CHART_COLORS.certification} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        {/* By seller */}
        <Card title="By counsellor (sold by)">
          <table className="w-full text-[13px]">
            <thead className="text-xs text-neutral-400">
              <tr>
                <th className="pb-2 text-left font-medium">Counsellor</th>
                <th className="pb-2 text-right font-medium">Sold</th>
                <th className="pb-2 text-right font-medium">Revenue</th>
                <th className="pb-2 pl-4 text-left font-medium">Share</th>
              </tr>
            </thead>
            <tbody>
              {bySeller.map((p) => (
                <tr key={p.id} className="border-t border-neutral-100">
                  <td className="py-2 pr-2">
                    <div className="flex items-center gap-2">
                      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${avatarClass(p.name)}`}>
                        {initials(p.name)}
                      </span>
                      <span className="max-w-36 truncate font-medium">{p.name}</span>
                    </div>
                  </td>
                  <td className="py-2 text-right tabular-nums">{p.count}</td>
                  <td className="py-2 text-right font-medium tabular-nums">{inr(p.revenue)}</td>
                  <td className="py-2 pl-4"><ShareBar value={p.share} color={CHART_COLORS.received} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      {/* Sales register */}
      <div className="overflow-hidden rounded-xl border border-neutral-200">
        <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Sales register</h3>
            <p className="text-xs text-neutral-400">Every certification added in {monthLabel(month)}</p>
          </div>
          <span className="text-xs text-neutral-500">{records.length} entries</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-[13px]">
            <thead className="bg-neutral-50 text-xs text-neutral-500">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Date</th>
                <th className="px-3 py-2.5 text-left font-medium">Student</th>
                <th className="px-3 py-2.5 text-left font-medium">Batch</th>
                <th className="px-3 py-2.5 text-left font-medium">Certification</th>
                <th className="px-3 py-2.5 text-left font-medium">Sold by</th>
                <th className="px-3 py-2.5 text-right font-medium">MRP</th>
                <th className="px-4 py-2.5 text-right font-medium">Landing</th>
              </tr>
            </thead>
            <tbody>
              {shownRecords.map((r) => (
                <tr key={r.id} className="border-t border-neutral-100 hover:bg-neutral-50">
                  <td className="whitespace-nowrap px-4 py-2 text-neutral-500">{fmtDate(r.soldAt)}</td>
                  <td className="px-3 py-2 font-medium">{r.studentName || <span className="text-neutral-400">—</span>}</td>
                  <td className="px-3 py-2 text-neutral-600">{r.batchName || <span className="text-neutral-400">—</span>}</td>
                  <td className="px-3 py-2">{r.certificationName}</td>
                  <td className="px-3 py-2 text-neutral-600">{r.soldBy || "—"}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-neutral-400 line-through decoration-neutral-300">
                    {r.mrp > r.landingPrice ? inr(r.mrp) : ""}
                  </td>
                  <td className="px-4 py-2 text-right font-medium tabular-nums">{inr(r.landingPrice)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-neutral-200 bg-neutral-50 text-xs font-semibold">
              <tr>
                <td className="px-4 py-2.5" colSpan={5}>Total · {records.length} certifications</td>
                <td className="px-3 py-2.5 text-right tabular-nums text-neutral-500">{inr(cs.mrpValue)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{inr(cs.revenue)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        {records.length > 10 && (
          <button
            onClick={() => setShowAll((v) => !v)}
            className="w-full border-t border-neutral-200 py-2 text-xs text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900 print:hidden"
          >
            {showAll ? "Show fewer" : `Show all ${records.length} entries`}
          </button>
        )}
      </div>
    </>
  );
}

/* -------------------------------- page -------------------------------- */

export default function AdminAchievementPage({ session }) {
  const [month, setMonth] = useState(thisMonth());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [certReport, setCertReport] = useState(null);
  const [certError, setCertError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sort, setSort] = useState({ key: "percentage", dir: "desc" });
  const [openId, setOpenId] = useState(null);
  const [generatedAt, setGeneratedAt] = useState(null);

  /* ----------------------------- fetch APIs ----------------------------- */

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      setError("");
      setCertError("");

      const [achRes, certRes] = await Promise.allSettled([
        fetch(`/api/achievement?month=${month}`).then((r) => r.json()),
        fetch(`/api/certifications/report?month=${month}`).then((r) => r.json()),
      ]);

      if (cancelled) return;

      if (achRes.status === "fulfilled" && achRes.value.success) setData(achRes.value);
      else setError(achRes.value?.message || "Unable to load achievement data");

      if (certRes.status === "fulfilled" && certRes.value.success) setCertReport(certRes.value);
      else {
        setCertReport(null);
        setCertError(certRes.value?.message || "Unable to load certification report");
      }

      setGeneratedAt(new Date());
      setLoading(false);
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
    () => list.filter((c) => c.target > 0).sort((a, b) => b.percentage - a.percentage),
    [list]
  );

  const collection = useMemo(
    () => list.filter((c) => c.achievement > 0).sort((a, b) => b.achievement - a.achievement),
    [list]
  );

  const maxAch = Math.max(...collection.map((c) => c.achievement), 1);
  const top = leaderboard[0];
  const topAmount = collection[0];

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
      p.key === key ? { key, dir: p.dir === "asc" ? "desc" : "asc" } : { key, dir: "desc" }
    );

  const Th = ({ k, children, right }) => (
    <th className={`px-3 py-2.5 font-medium ${right ? "text-right" : "text-left"}`}>
      <button onClick={() => toggleSort(k)} className="inline-flex items-center gap-1 hover:text-neutral-900">
        {children}
        <span className={sort.key === k ? "text-neutral-900" : "text-neutral-300"}>
          {sort.key === k ? (sort.dir === "asc" ? "↑" : "↓") : "↕"}
        </span>
      </button>
    </th>
  );

  const cs = certReport?.summary;

  /* -------------------------------- render -------------------------------- */

  return (
    <div className="mx-auto bg-white text-neutral-800">
      {/* Report header */}
      <header className="flex flex-wrap items-end justify-between gap-4 pb-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-400">
            Monthly report
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-neutral-900">
            {monthLabel(month)}
          </h1>
          <p className="mt-1 text-sm text-neutral-500">
            Counsellor achievement, fee collection and certification sales
            {generatedAt && (
              <span className="text-neutral-400">
                {" "}· Generated{" "}
                {generatedAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 print:hidden">
          <input
            type="month"
            value={month}
            max={thisMonth()}
            onChange={(e) => e.target.value && setMonth(e.target.value)}
            className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm outline-none focus:border-neutral-500"
          />
          <button
            onClick={() => window.print()}
            className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50"
          >
            Print
          </button>
        </div>
      </header>

      {/* Report at a glance */}
      {(s || cs) && (
        <div className="mb-8 grid gap-px overflow-hidden rounded-xl border border-neutral-200 bg-neutral-200 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Sales achievement", s ? inr(s.totalAchievement) : "—", s ? `${s.overallPercentage}% of ${inr(s.totalTarget)} target` : ""],
            ["Fee received", s ? inr(s.totalReceived) : "—", s ? `${inr(s.totalPending)} pending` : ""],
            ["Certification revenue", cs ? inr(cs.revenue) : "—", cs ? `${cs.count} sold to ${cs.students} students` : ""],
            [
              "Certification share",
              s && cs ? `${pct(cs.revenue, s.totalAchievement)}%` : "—",
              "of sales achievement",
            ],
          ].map(([label, value, sub]) => (
            <div key={label} className="bg-neutral-50 px-4 py-3">
              <p className="text-xs text-neutral-500">{label}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
              <p className="text-xs text-neutral-400">{sub}</p>
            </div>
          ))}
        </div>
      )}

      {/* Contents */}
      <nav className="mb-8 flex flex-wrap gap-2 text-xs print:hidden">
        {[
          ["#achievement", "1 · Sales achievement"],
          ["#certifications", "2 · Certification sales"],
        ].map(([href, label]) => (
          <a key={href} href={href} className="rounded-full border border-neutral-200 px-3 py-1 text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900">
            {label}
          </a>
        ))}
      </nav>

      {error && (
        <div className="mb-6 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      {loading && !data && (
        <div className="grid animate-pulse gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-neutral-100" />
          ))}
          <div className="h-64 rounded-xl bg-neutral-100 sm:col-span-2 lg:col-span-5" />
        </div>
      )}

      <div className={`space-y-12 transition-opacity ${loading && data ? "opacity-60" : ""}`}>
        {s && (
          <Section
            id="achievement"
            number={1}
            title="Sales achievement"
            subtitle="Targets, collections and split-adjusted performance for every counsellor"
            right={
              <button
                onClick={() => exportCsv(rows, month)}
                disabled={!rows.length}
                className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50 disabled:opacity-40"
              >
                ⬇ Export CSV
              </button>
            }
          >
            <Figures
              items={[
                { label: "Total target", value: inr(s.totalTarget), sub: `${s.totalCounsellors} counsellors`, dot: "bg-neutral-300" },
                { label: "Achievement", value: inr(s.totalAchievement), sub: `${s.overallPercentage}% of target`, dot: "bg-slate-400" },
                { label: "Fee received", value: inr(s.totalReceived), sub: `${s.overallCollectionPercentage}% collected`, dot: "bg-[#A3B18A]" },
                { label: "Fee pending", value: inr(s.totalPending), sub: "yet to be collected", dot: "bg-[#E9C46A]" },
                {
                  label: "Students",
                  value: s.totalStudents,
                  sub: `${s.achievedCounsellors} achieved · ${s.pendingCounsellors} in progress`,
                  dot: "bg-blue-300",
                },
              ]}
            />

            {/* Overall progress */}
            <div className="rounded-xl border border-neutral-200 p-4">
              <div className="mb-1.5 flex justify-between text-xs text-neutral-500">
                <span>Overall target progress · {inr(s.totalRemaining)} to go</span>
                <span className="font-medium text-neutral-800">{s.overallPercentage}%</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-neutral-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-slate-400 to-slate-600 transition-all duration-700"
                  style={{ width: `${Math.min(s.overallPercentage, 100)}%` }}
                />
              </div>
            </div>

            <Highlights
              items={[
                top && {
                  icon: "🏆",
                  tone: "bg-amber-50",
                  text: (
                    <>
                      <b>{top.counsellorName}</b> is leading at <b>{top.percentage}%</b> of target (
                      {inr(top.achievement)} of {inr(top.target)}).
                    </>
                  ),
                },
                topAmount && {
                  icon: "💰",
                  tone: "bg-emerald-50",
                  text: (
                    <>
                      <b>{topAmount.counsellorName}</b> is #1 by amount
                      {top?.counsellorId === topAmount.counsellorId ? " as well" : ""} with{" "}
                      <b>{inr(topAmount.achievement)}</b>
                      {s.totalAchievement > 0 ? ` (${pct(topAmount.achievement, s.totalAchievement)}% of total)` : ""}.
                    </>
                  ),
                },
                s.targetNotAssigned > 0 && {
                  icon: "🎯",
                  tone: "bg-neutral-100",
                  text: (
                    <>
                      <b>{s.targetNotAssigned}</b> counsellor{s.targetNotAssigned > 1 ? "s have" : " has"} no target
                      assigned for this month.
                    </>
                  ),
                },
                s.unallocatedSplit > 0 && {
                  icon: "🔀",
                  tone: "bg-orange-50",
                  text: (
                    <>
                      <b>{inr(s.unallocatedSplit)}</b> of split amount is set to “No counsellor” and is not credited to
                      anyone.
                    </>
                  ),
                },
              ]}
            />

            {/* Charts row 1 */}
            <div className="grid gap-4 lg:grid-cols-12">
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
                      { label: "Received", value: s.totalReceived, color: CHART_COLORS.received, display: inr(s.totalReceived) },
                      { label: "Pending", value: s.totalPending, color: CHART_COLORS.pending, display: inr(s.totalPending) },
                    ]}
                  />
                </Card>

                <Card title="Counsellor status">
                  <Donut
                    center={s.totalCounsellors}
                    sub="counsellors"
                    segments={[
                      { label: "Achieved", value: s.achievedCounsellors, color: CHART_COLORS.received, display: s.achievedCounsellors },
                      { label: "In progress", value: s.pendingCounsellors, color: "#94A3B8", display: s.pendingCounsellors },
                      { label: "No target", value: s.targetNotAssigned, color: CHART_COLORS.target, display: s.targetNotAssigned },
                    ]}
                  />
                </Card>
              </div>
            </div>

            {/* Charts row 2 */}
            <div className="grid gap-4 lg:grid-cols-2">
              <Card title="Target leaderboard">
                <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                  {leaderboard.length === 0 && (
                    <p className="py-8 text-center text-sm text-neutral-400">No targets assigned</p>
                  )}
                  {leaderboard.map((c, i) => (
                    <div key={c.counsellorId} className="flex items-center gap-3 text-sm">
                      <span className="w-5 text-right text-xs text-neutral-400">{i + 1}</span>
                      <span className="w-32 shrink-0 truncate" title={c.counsellorName}>{c.counsellorName}</span>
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
                      <span className="w-14 text-right text-xs font-medium">{c.percentage}%</span>
                    </div>
                  ))}
                </div>
              </Card>

              <Card
                title="Collection by counsellor"
                right={<Legend items={[["Received", CHART_COLORS.received], ["Pending", CHART_COLORS.pending]]} />}
              >
                <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                  {collection.length === 0 && (
                    <p className="py-8 text-center text-sm text-neutral-400">No achievement yet</p>
                  )}
                  {collection.map((c) => (
                    <div key={c.counsellorId} className="flex items-center gap-3 text-sm">
                      <span className="w-32 shrink-0 truncate" title={c.counsellorName}>{c.counsellorName}</span>
                      <div className="flex h-2.5 flex-1 overflow-hidden rounded-full bg-neutral-100">
                        <div
                          className="flex h-full overflow-hidden rounded-full"
                          style={{ width: `${Math.min((c.achievement / maxAch) * 100, 100)}%` }}
                        >
                          <div
                            className="h-full"
                            style={{
                              width: `${c.achievement > 0 ? Math.min((c.received / c.achievement) * 100, 100) : 0}%`,
                              background: CHART_COLORS.received,
                            }}
                          />
                          <div className="h-full flex-1" style={{ background: CHART_COLORS.pending }} />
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
            <div className="overflow-hidden rounded-xl border border-neutral-200">
              <div className="flex flex-wrap items-center gap-2 border-b border-neutral-200 p-3 print:hidden">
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
                      <Th k="target" right>Target</Th>
                      <Th k="achievement" right>Achievement</Th>
                      <Th k="percentage">Progress</Th>
                      <Th k="received" right>Received</Th>
                      <Th k="pending" right>Pending</Th>
                      <Th k="studentCount" right>Students</Th>
                      <th className="px-3 py-2.5 text-left font-medium">Split</th>
                      <th className="px-3 py-2.5 text-left font-medium">Status</th>
                      <th className="w-16" />
                    </tr>
                  </thead>

                  <tbody>
                    {rows.length === 0 && (
                      <tr>
                        <td colSpan={10} className="px-3 py-10 text-center text-neutral-400">No counsellors match</td>
                      </tr>
                    )}

                    {rows.map((c) => {
                      const [label, badge, bar] = STATUS[c.status];
                      const open = openId === c.counsellorId;

                      return (
                        <Fragment key={c.counsellorId}>
                          <tr
                            onClick={() => setOpenId(open ? null : c.counsellorId)}
                            className="cursor-pointer border-t border-neutral-100 hover:bg-neutral-50"
                          >
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-2.5">
                                <span className={`text-[10px] text-neutral-400 transition-transform ${open ? "rotate-90" : ""}`}>▶</span>
                                <span className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-semibold ${avatarClass(c.counsellorName)}`}>
                                  {initials(c.counsellorName)}
                                </span>
                                <span className="font-medium">{c.counsellorName}</span>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-neutral-600">{c.target ? inr(c.target) : "—"}</td>
                            <td className="px-3 py-2.5 text-right font-medium tabular-nums">{inr(c.achievement)}</td>
                            <td className="px-3 py-2.5">
                              {c.target > 0 ? (
                                <div className="flex items-center gap-2">
                                  <div className="h-1.5 w-24 overflow-hidden rounded-full bg-neutral-100">
                                    <div className={`h-full rounded-full ${bar}`} style={{ width: `${Math.min(c.percentage, 100)}%` }} />
                                  </div>
                                  <span className="w-12 text-xs">{c.percentage}%</span>
                                </div>
                              ) : (
                                <span className="text-neutral-300">—</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-green-700">{inr(c.received)}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-amber-700">{inr(c.pending)}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums">{c.studentCount}</td>
                            <td className="px-3 py-2.5 text-xs">
                              {c.splitGiven > 0 && <span className="mr-2 text-orange-700">−{compact(c.splitGiven)}</span>}
                              {c.splitReceived > 0 && <span className="text-blue-700">+{compact(c.splitReceived)}</span>}
                              {!c.splitGiven && !c.splitReceived && <span className="text-neutral-300">—</span>}
                            </td>
                            <td className="px-3 py-2.5">
                              <span className={`rounded px-2 py-0.5 text-xs font-medium ${badge}`}>{label}</span>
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

                          {open && (
                            <tr className="bg-neutral-50/70">
                              <td colSpan={10} className="px-6 py-3">
                                {c.students.length === 0 ? (
                                  <p className="py-2 text-xs text-neutral-400">No students this month</p>
                                ) : (
                                  <table className="w-full text-xs">
                                    <thead>
                                      <tr className="text-left text-neutral-400">
                                        <th className="py-1 pr-3 font-medium">Student</th>
                                        <th className="py-1 pr-3 font-medium">Assigned</th>
                                        <th className="py-1 pr-3 text-right font-medium">Fee</th>
                                        <th className="py-1 pr-3 font-medium">Split</th>
                                        <th className="py-1 pr-3 text-right font-medium">Credited</th>
                                        <th className="py-1 pr-3 text-right font-medium">Received</th>
                                        <th className="py-1 text-right font-medium">Pending</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {[...c.students]
                                        .sort((a, b) => new Date(a.assignedAt) - new Date(b.assignedAt))
                                        .map((st) => (
                                          <tr key={st.assignmentId} className="border-t border-neutral-200/70">
                                            <td className="py-1.5 pr-3 font-medium">
                                              {st.studentName}
                                              {st.type === "received" && (
                                                <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 font-normal text-blue-700">
                                                  from {st.fromCounsellorName}
                                                </span>
                                              )}
                                            </td>
                                            <td className="py-1.5 pr-3 text-neutral-500">{fmtDate(st.assignedAt)}</td>
                                            <td className="py-1.5 pr-3 text-right">{inr(st.totalFee)}</td>
                                            <td className="py-1.5 pr-3">
                                              {st.split ? (
                                                <span className="rounded bg-orange-50 px-1.5 py-0.5 text-orange-700">
                                                  {st.type === "own"
                                                    ? `${st.split.percentage}% → ${st.split.counsellorName}`
                                                    : `${st.split.percentage}% received`}
                                                </span>
                                              ) : (
                                                <span className="text-neutral-300">—</span>
                                              )}
                                            </td>
                                            <td className="py-1.5 pr-3 text-right font-medium">{inr(st.creditedAmount)}</td>
                                            <td className="py-1.5 pr-3 text-right text-green-700">{inr(st.receivedAmount)}</td>
                                            <td className="py-1.5 text-right text-amber-700">
                                              {st.pendingAmount > 0 ? inr(st.pendingAmount) : "—"}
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

                  {rows.length > 0 && (
                    <tfoot className="border-t border-neutral-200 bg-neutral-50 text-xs font-semibold">
                      <tr>
                        <td className="px-3 py-2.5">Total (shown)</td>
                        <td className="px-3 py-2.5 text-right">{inr(rows.reduce((t, c) => t + c.target, 0))}</td>
                        <td className="px-3 py-2.5 text-right">{inr(rows.reduce((t, c) => t + c.achievement, 0))}</td>
                        <td />
                        <td className="px-3 py-2.5 text-right text-green-700">{inr(rows.reduce((t, c) => t + c.received, 0))}</td>
                        <td className="px-3 py-2.5 text-right text-amber-700">{inr(rows.reduce((t, c) => t + c.pending, 0))}</td>
                        <td className="px-3 py-2.5 text-right">{rows.reduce((t, c) => t + c.studentCount, 0)}</td>
                        <td colSpan={3} />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          </Section>
        )}

        <Section
          id="certifications"
          number={2}
          title="Certification sales"
          subtitle={`Certifications added to students in ${monthLabel(month)}, at landing price`}
          right={
            cs?.count > 0 && (
              <button
                onClick={() => exportCertCsv(certReport, month)}
                className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50"
              >
                ⬇ Export CSV
              </button>
            )
          }
        >
          <CertificationReport report={certReport} error={certError} loading={loading} month={month} />
        </Section>
      </div>
    </div>
  );
}