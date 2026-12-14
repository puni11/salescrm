"use client";

import { useMemo, useState } from "react";
import { GROUPS, collectStatuses, groupTotals, statusColor } from "@/lib/adsStatus";
import { timeAgo } from "@/lib/adsChatEngine";
import { tagClass } from "./TagStatusInsights";

/* ------------------------------------------------------------------ */
/*  All ads table                                                      */
/*  • Every status found in the data is shown (no fixed column list)   */
/*  • Every tag is shown with its count and status split on hover      */
/*  • Each row and the whole table prove their numbers add up          */
/*  Two views: Breakdown (readable) and Matrix (one column per status) */
/* ------------------------------------------------------------------ */

const num = (v) => (Number(v) || 0).toLocaleString("en-IN");
const pct = (a, b) => (b ? (a / b) * 100 : 0);

function StatusPill({ status }) {
  const c = statusColor(status);
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium" style={{ background: `${c}1a`, color: c }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />
      {status || "Unassigned"}
    </span>
  );
}

const rowSum = (st) => Object.values(st || {}).reduce((t, v) => t + (Number(v) || 0), 0);

/* ---- one ad's status split: stacked bar + every status with its count ---- */
function StatusBreakdown({ a, order }) {
  const st = a.statuses || {};
  const total = Number(a.totalLeads) || 0;
  const sum = rowSum(st);
  const present = order.filter((s) => (Number(st[s.name]) || 0) > 0);
  const missing = total - sum;

  if (!present.length) return <span className="text-xs text-slate-400">No status data</span>;

  return (
    <div className="min-w-[320px] max-w-[420px]">
      <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100">
        {present.map((s) => (
          <div key={s.name} title={`${s.name}: ${num(st[s.name])} (${pct(st[s.name], total).toFixed(1)}%)`} style={{ width: `${pct(st[s.name], total)}%`, background: statusColor(s.name) }} />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
        {present.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-1.5 text-[11px] text-slate-600" title={`${pct(st[s.name], total).toFixed(1)}% of this ad's leads`}>
            <span className="h-2 w-2 rounded-full" style={{ background: statusColor(s.name) }} />
            {s.name}
            <span className="font-semibold tabular-nums text-slate-900">{num(st[s.name])}</span>
          </span>
        ))}
        {missing !== 0 && <span className="text-[11px] font-semibold text-rose-600">{missing > 0 ? `${num(missing)} without a status` : `${num(-missing)} extra`}</span>}
      </div>
    </div>
  );
}

/* ---- every tag on this ad ---- */
function AllTags({ a }) {
  const tags = Object.entries(a.tags || {}).sort((x, y) => y[1] - x[1]);
  const untagged = Number(a.untagged) || 0;
  if (!tags.length && !untagged) return <span className="text-slate-300">—</span>;
  return (
    <div className="flex min-w-[200px] max-w-[320px] flex-wrap gap-1">
      {tags.map(([tag, n]) => {
        const split = Object.entries(a.tagStatuses?.[tag] || {}).sort((x, y) => y[1] - x[1]).map(([s, v]) => `${s} ${v}`).join(" · ");
        return (
          <span key={tag} title={split ? `${tag}: ${split}` : tag} className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${tagClass(tag)}`}>
            {tag} <span className="font-semibold tabular-nums">{num(n)}</span>
          </span>
        );
      })}
      {untagged > 0 && <span className="whitespace-nowrap rounded-full bg-slate-50 px-2 py-0.5 text-[11px] text-slate-500 ring-1 ring-inset ring-slate-200" title="Leads with no tag">no tag <span className="font-semibold tabular-nums">{num(untagged)}</span></span>}
    </div>
  );
}

export default function AdsStatusTable({ ads, selectedAdId, onOpen, renderRun, renderBudget, fmtDate }) {
  const [view, setView] = useState("breakdown");
  const [sortKey, setSortKey] = useState("leads");
  const [statusFilter, setStatusFilter] = useState(null);

  const statuses = useMemo(() => collectStatuses(ads), [ads]);
  const statusTotal = statuses.reduce((t, s) => t + s.count, 0);
  const leadsTotal = useMemo(() => ads.reduce((t, a) => t + (Number(a.totalLeads) || 0), 0), [ads]);

  const groupSums = useMemo(() => {
    const all = {};
    for (const a of ads) for (const [k, v] of Object.entries(a.statuses || {})) all[k] = (all[k] || 0) + (Number(v) || 0);
    return groupTotals(all);
  }, [ads]);

  const rows = useMemo(() => {
    const list = ads
      .filter((a) => !statusFilter || (Number(a.statuses?.[statusFilter]) || 0) > 0)
      .map((a) => ({ a, g: groupTotals(a.statuses) }));
    const value = ({ a, g }) => {
      if (sortKey === "leads") return Number(a.totalLeads) || 0;
      if (sortKey === "latest") return a.latestLead?.createdAt ? new Date(a.latestLead.createdAt).getTime() : 0;
      if (sortKey in g) return g[sortKey];
      return Number(a.statuses?.[sortKey]) || 0; // any individual status
    };
    return list.sort((x, y) => value(y) - value(x));
  }, [ads, sortKey, statusFilter]);

  const sortOptions = [
    ["leads", "Most leads"],
    ["latest", "Newest lead"],
    ...GROUPS.map((g) => [g.key, `Most ${g.label.toLowerCase()}`]),
    ...statuses.map((s) => [s.name, `Status: ${s.name}`]),
  ];

  const th = "whitespace-nowrap px-3 py-3 font-semibold";

  return (
    <div>
      {/* ---------- Where every lead stands (adds up to total) ---------- */}
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
        {GROUPS.map((g) => {
          const n = groupSums[g.key];
          if (g.key === "other" && n === 0) return null;
          return (
            <div key={g.key} className="rounded-xl border border-slate-200 bg-white p-3" title={g.hint}>
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                <span className="h-2 w-2 rounded-full" style={{ background: g.color }} />
                {g.label}
              </div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{num(n)}</div>
              <div className="text-[11px] text-slate-500">{pct(n, leadsTotal).toFixed(1)}% of leads</div>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full" style={{ width: `${Math.max(n > 0 ? 3 : 0, pct(n, leadsTotal))}%`, background: g.color }} />
              </div>
            </div>
          );
        })}
      </div>

      {/* ---------- every status, clickable ---------- */}
      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs text-slate-500">All statuses · click one to show only ads that have it</span>
        {statuses.map((s) => {
          const on = statusFilter === s.name;
          return (
            <button
              key={s.name}
              onClick={() => setStatusFilter(on ? null : s.name)}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: statusColor(s.name) }} />
              {s.name}
              <span className={`font-semibold tabular-nums ${on ? "text-white" : "text-slate-900"}`}>{num(s.count)}</span>
              <span className={`tabular-nums ${on ? "text-white/70" : "text-slate-400"}`}>{pct(s.count, leadsTotal).toFixed(0)}%</span>
            </button>
          );
        })}
      </div>

      <p className={`mt-3 rounded-xl p-3 text-xs leading-5 ${statusTotal === leadsTotal ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>
        {statusTotal === leadsTotal
          ? `✓ All ${num(leadsTotal)} leads are accounted for across ${statuses.length} statuses. Nothing is hidden.`
          : `${num(Math.abs(leadsTotal - statusTotal))} of ${num(leadsTotal)} leads have no status recorded. Everything else is shown below.`}
      </p>

      {/* ---------- controls ---------- */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-sm font-medium">
          {[["breakdown", "Breakdown"], ["matrix", "Matrix (a column per status)"]].map(([key, label]) => (
            <button key={key} onClick={() => setView(key)} className={`rounded-lg px-3.5 py-1.5 transition ${view === key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900"}`}>{label}</button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-500">
          Sort by
          <select value={sortKey} onChange={(e) => setSortKey(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-indigo-400">
            {sortOptions.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
      </div>

      {/* ---------- table ---------- */}
      <div className="mt-3 max-h-[70vh] overflow-auto rounded-xl border border-slate-200">
        {view === "breakdown" ? (
          <table className="w-full min-w-[1500px] border-collapse text-left text-sm">
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs text-slate-600">
              <tr>
                <th className="sticky left-0 z-20 min-w-[240px] bg-slate-50 px-4 py-3 font-semibold">Ad</th>
                <th className={th}>Running?</th>
                <th className="min-w-[190px] px-3 py-3 font-semibold">Campaign / ad set</th>
                <th className={th}>Budget</th>
                <th className={`${th} text-right`}>Leads</th>
                <th className="min-w-[340px] px-3 py-3 font-semibold">Status of every lead</th>
                <th className="min-w-[220px] px-3 py-3 font-semibold">Tags</th>
                <th className={th}>Latest lead</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ a }) => {
                const id = String(a.adId);
                const bg = selectedAdId === id ? "bg-indigo-50" : "bg-white";
                return (
                  <tr key={id} onClick={() => onOpen(id)} className={`cursor-pointer border-t border-slate-100 align-top transition hover:bg-indigo-50/60 ${bg}`}>
                    <td className={`sticky left-0 px-4 py-3 ${bg}`}>
                      <div className="max-w-[220px] truncate font-medium text-slate-900" title={a.adName}>{a.adName || "Unnamed ad"}</div>
                      <div className="mt-1 font-mono text-[10px] text-slate-400">{id}</div>
                    </td>
                    <td className="px-3 py-3">{renderRun(a)}</td>
                    <td className="px-3 py-3">
                      <div className="max-w-[220px] truncate text-slate-600" title={a.campaignName}>{a.campaignName || "—"}</div>
                      <div className="max-w-[220px] truncate text-[11px] text-slate-400" title={a.adSetName}>{a.adSetName || ""}</div>
                    </td>
                    <td className="px-3 py-3">{renderBudget(a)}</td>
                    <td className="px-3 py-3 text-right text-base font-semibold tabular-nums text-slate-900">{num(a.totalLeads)}</td>
                    <td className="px-3 py-3"><StatusBreakdown a={a} order={statuses} /></td>
                    <td className="px-3 py-3"><AllTags a={a} /></td>
                    <td className="px-3 py-3">
                      {a.latestLead ? (
                        <div className="space-y-1">
                          <StatusPill status={a.latestLead.status} />
                          <div className="whitespace-nowrap text-[11px] text-slate-500">{fmtDate(a.latestLead.createdAt)} · {timeAgo(a.latestLead.createdAt)}</div>
                          {a.staleNew > 0 && <div className="text-[11px] font-medium text-rose-500">{num(a.staleNew)} new leads untouched &gt;24h</div>}
                        </div>
                      ) : <span className="text-slate-300">—</span>}
                    </td>
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={8} className="p-10 text-center text-slate-500">No ads match this filter or search.</td></tr>}
            </tbody>
          </table>
        ) : (
          <table className="w-full border-collapse text-left text-sm" style={{ minWidth: 560 + statuses.length * 96 }}>
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs text-slate-600">
              <tr>
                <th className="sticky left-0 z-20 min-w-[240px] bg-slate-50 px-4 py-3 font-semibold">Ad</th>
                <th className={`${th} text-right`}>Leads</th>
                {statuses.map((s) => (
                  <th key={s.name} className="px-2 py-3 text-right font-semibold" style={{ color: statusColor(s.name) }}>
                    <button onClick={() => setSortKey(s.name)} className="whitespace-nowrap hover:underline" title={`Sort by ${s.name}`}>{s.name}</button>
                  </th>
                ))}
                <th className={`${th} text-right`}>Check</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ a }) => {
                const id = String(a.adId);
                const bg = selectedAdId === id ? "bg-indigo-50" : "bg-white";
                const total = Number(a.totalLeads) || 0;
                const diff = total - rowSum(a.statuses);
                return (
                  <tr key={id} onClick={() => onOpen(id)} className={`cursor-pointer border-t border-slate-100 transition hover:bg-indigo-50/60 ${bg}`}>
                    <td className={`sticky left-0 px-4 py-2.5 ${bg}`}>
                      <div className="max-w-[220px] truncate font-medium text-slate-900" title={a.adName}>{a.adName || "Unnamed ad"}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-slate-400">{id}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{num(total)}</td>
                    {statuses.map((s) => {
                      const v = Number(a.statuses?.[s.name]) || 0;
                      const share = pct(v, total);
                      return (
                        <td key={s.name} className="px-2 py-2.5 text-right tabular-nums" style={{ background: v ? `${statusColor(s.name)}${Math.round(Math.min(share * 1.3 + 8, 48)).toString(16).padStart(2, "0")}` : undefined, color: v ? "#1e293b" : "#cbd5e1" }} title={v ? `${pct(v, total).toFixed(1)}% of this ad's leads` : ""}>
                          {v || "–"}
                        </td>
                      );
                    })}
                    <td className={`px-3 py-2.5 text-right text-xs font-semibold ${diff === 0 ? "text-emerald-600" : "text-rose-600"}`}>{diff === 0 ? "✓" : `${diff > 0 ? "−" : "+"}${num(Math.abs(diff))}`}</td>
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={statuses.length + 3} className="p-10 text-center text-slate-500">No ads match this filter or search.</td></tr>}
            </tbody>
            {rows.length > 0 && (
              <tfoot className="sticky bottom-0 bg-slate-900 text-white">
                <tr>
                  <td className="sticky left-0 bg-slate-900 px-4 py-2.5 text-xs font-semibold">Total · {num(rows.length)} ads</td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{num(rows.reduce((t, { a }) => t + (Number(a.totalLeads) || 0), 0))}</td>
                  {statuses.map((s) => (
                    <td key={s.name} className="px-2 py-2.5 text-right text-xs font-semibold tabular-nums">{num(rows.reduce((t, { a }) => t + (Number(a.statuses?.[s.name]) || 0), 0))}</td>
                  ))}
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        )}
      </div>
      <p className="mt-2 text-[11px] text-slate-400">Click any row to open its leads. Hover a tag to see which statuses its leads are in.</p>
    </div>
  );
}