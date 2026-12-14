"use client";

import { useMemo } from "react";
import { scopeToTag, timeAgo } from "@/lib/adsChatEngine";
import { groupTotals, statusColor } from "@/lib/adsStatus";

export { scopeToTag };

/* ------------------------------------------------------------------ */
/*  Tag + latest-status pieces for the Facebook Ads dashboard.         */
/*  Data comes from /api/facebook-ads (tags, tagStatuses, latestLead,  */
/*  staleNew) which mirrors the contacts API's status and tag rules.   */
/* ------------------------------------------------------------------ */

const STATUS_COLORS = {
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
const WON = ["Registered", "Converted"];
const WARM = ["Interested", "Course Interested", "Demo Requested", "Follow Up", "Registered", "Converted"];
const PENDING = ["New Lead", "Call Back"];

const num = (v) => (Number(v) || 0).toLocaleString("en-IN");
const sumKeys = (o, keys) => keys.reduce((t, k) => t + (Number(o?.[k]) || 0), 0);
const pct = (a, b) => (b ? (a / b) * 100 : 0);

const TAG_PALETTE = [
  "bg-sky-50 text-sky-700 ring-sky-200",
  "bg-violet-50 text-violet-700 ring-violet-200",
  "bg-emerald-50 text-emerald-700 ring-emerald-200",
  "bg-amber-50 text-amber-800 ring-amber-200",
  "bg-rose-50 text-rose-700 ring-rose-200",
  "bg-teal-50 text-teal-700 ring-teal-200",
];
export const tagClass = (tag) => {
  let h = 0;
  for (const ch of String(tag)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TAG_PALETTE[h % TAG_PALETTE.length];
};

function StatusPill({ status }) {
  const c = statusColor(status);
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium" style={{ background: `${c}1a`, color: c }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />
      {status || "Unassigned"}
    </span>
  );
}

function Card({ title, subtitle, right, children }) {
  return (
    <section className="min-w-0 rounded-[20px] border border-slate-200/70 bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_12px_32px_-16px_rgba(16,24,40,0.12)] sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-tight text-slate-900">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs leading-5 text-slate-500">{subtitle}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

/* ------------------------------ small reusable bits ------------------------------ */

// `tags` can be a { tag: count } object (ad level) or an array of names (lead level).
export function TagChips({ tags, max = 3 }) {
  const list = Array.isArray(tags)
    ? tags.map((t) => [t, null])
    : Object.entries(tags || {}).sort((a, b) => b[1] - a[1]);
  if (!list.length) return <span className="text-slate-300">—</span>;
  return (
    <div className="flex max-w-[220px] flex-wrap gap-1">
      {list.slice(0, max).map(([tag, n]) => (
        <span key={tag} className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ring-inset ${tagClass(tag)}`}>
          {tag}{n != null ? ` · ${num(n)}` : ""}
        </span>
      ))}
      {list.length > max && <span className="px-1 text-[10px] text-slate-400">+{list.length - max}</span>}
    </div>
  );
}

// Table cell: status of the newest lead on this ad, plus a stale warning.
export function LatestStatusCell({ a }) {
  const l = a.latestLead;
  if (!l) return <span className="text-slate-300">—</span>;
  return (
    <div className="space-y-1">
      <StatusPill status={l.status} />
      <div className="text-[10px] text-slate-400">{timeAgo(l.createdAt)}</div>
      {a.staleNew > 0 && <div className="text-[10px] font-medium text-rose-500">{num(a.staleNew)} new &gt;24h</div>}
    </div>
  );
}

/* ------------------------------ header tag filter ------------------------------ */

export function TagFilterBar({ ads, value, onChange }) {
  const tags = useMemo(() => {
    const t = {};
    for (const a of ads) for (const [k, v] of Object.entries(a.tags || {})) t[k] = (t[k] || 0) + v;
    return Object.entries(t).sort((a, b) => b[1] - a[1]).slice(0, 14);
  }, [ads]);

  if (!tags.length) return null;

  const chip = (key, label, n) => (
    <button
      key={key}
      onClick={() => onChange(key)}
      className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${value === key ? "bg-black text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
    >
      {label}
      {n != null && <span className={`tabular-nums ${value === key ? "text-white/70" : "text-slate-400"}`}>{num(n)}</span>}
    </button>
  );

  return (
    <div className="relative mt-3 flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-xs text-slate-600">Tag</span>
      {chip("all", "All tags", null)}
      {tags.map(([tag, n]) => chip(tag, tag, n))}
    </div>
  );
}

/* ------------------------------ tag performance ------------------------------ */

export function TagPanel({ ads, activeTag, onPickTag }) {
  const rows = useMemo(() => {
    const map = {};
    let untagged = 0;
    for (const a of ads) {
      untagged += a.untagged || 0;
      for (const [tag, st] of Object.entries(a.tagStatuses || {})) {
        const g = groupTotals(st);
        const r = (map[tag] ||= { tag, total: 0, waiting: 0, warm: 0, won: 0, notInterested: 0, invalid: 0, other: 0, ads: 0 });
        for (const k of ["total", "waiting", "warm", "won", "notInterested", "invalid", "other"]) r[k] += g[k];
        r.ads += 1;
      }
    }
    return { list: Object.values(map).sort((a, b) => b.total - a.total), untagged };
  }, [ads]);

  const max = Math.max(1, ...rows.list.map((r) => r.total));

  return (
    <Card
      title="Tag performance"
      subtitle="Every tag, with where its leads stand. The columns add up to the Leads count · click a tag to filter the dashboard"
      right={activeTag !== "all" && <button onClick={() => onPickTag("all")} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50">Clear tag ×</button>}
    >
      {rows.list.length === 0 ? (
        <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No tags on these leads yet. Tags you set in the contacts list will appear here.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs text-slate-500">
              <tr>
                <th className="pb-2 font-medium">Tag</th>
                <th className="pb-2 text-right font-medium">Leads</th>
                <th className="pb-2 text-right font-medium">Waiting</th>
                <th className="pb-2 text-right font-medium">Warm</th>
                <th className="pb-2 text-right font-medium">Won</th>
                <th className="pb-2 text-right font-medium">Not int.</th>
                <th className="pb-2 text-right font-medium">Invalid</th>
                <th className="pb-2 text-right font-medium">Other</th>
                <th className="w-28 pb-2 pl-4 font-medium">Win rate</th>
              </tr>
            </thead>
            <tbody>
              {rows.list.slice(0, 10).map((r) => {
                const rate = pct(r.won, r.total);
                return (
                  <tr key={r.tag} onClick={() => onPickTag(activeTag === r.tag ? "all" : r.tag)} className={`cursor-pointer border-t border-slate-100 transition hover:bg-slate-50 ${activeTag === r.tag ? "bg-indigo-50" : ""}`}>
                    <td className="py-2.5 pr-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${tagClass(r.tag)}`}>{r.tag}</span>
                      <span className="ml-2 text-[11px] text-slate-400">{r.ads} {r.ads === 1 ? "ad" : "ads"}</span>
                    </td>
                    <td className="py-2.5 text-right font-semibold tabular-nums">{num(r.total)}</td>
                    <td className="py-2.5 text-right tabular-nums text-amber-600">{num(r.waiting)}</td>
                    <td className="py-2.5 text-right tabular-nums text-violet-600">{num(r.warm)}</td>
                    <td className="py-2.5 text-right font-semibold tabular-nums text-emerald-600">{num(r.won)}</td>
                    <td className="py-2.5 text-right tabular-nums text-slate-500">{num(r.notInterested)}</td>
                    <td className={`py-2.5 text-right tabular-nums ${pct(r.invalid, r.total) >= 25 ? "font-semibold text-rose-600" : "text-slate-600"}`} title={`${pct(r.invalid, r.total).toFixed(0)}% of this tag`}>{num(r.invalid)}</td>
                    <td className="py-2.5 text-right tabular-nums text-sky-600">{num(r.other)}</td>
                    <td className="py-2.5 pl-4">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.max(rate > 0 ? 4 : 0, Math.min(100, (r.total / max) * 100 * (rate / 100) * 4))}%` }} />
                        </div>
                        <span className="w-9 text-right text-xs tabular-nums text-slate-600">{rate.toFixed(0)}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {rows.untagged > 0 && <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">{num(rows.untagged)} leads have no tag. Tagging them lets you see which kinds of lead each ad really produces.</p>}
    </Card>
  );
}

/* ------------------------------ latest status per ad ------------------------------ */

export function LatestStatusPanel({ ads, onPick }) {
  const { rows, mix, stale, staleAd } = useMemo(() => {
    const withLatest = ads.filter((a) => a.latestLead?.createdAt);
    const rows = [...withLatest].sort((a, b) => new Date(b.latestLead.createdAt) - new Date(a.latestLead.createdAt)).slice(0, 6);
    const mix = {};
    for (const a of withLatest) mix[a.latestLead.status] = (mix[a.latestLead.status] || 0) + 1;
    const stale = ads.reduce((t, a) => t + (a.staleNew || 0), 0);
    const staleAd = [...ads].sort((a, b) => (b.staleNew || 0) - (a.staleNew || 0))[0];
    return { rows, mix, stale, staleAd };
  }, [ads]);

  return (
    <Card title="Latest lead status" subtitle="The newest lead on each ad and where it stands now">
      {stale > 0 && (
        <button onClick={() => staleAd && onPick(String(staleAd.adId))} className="mb-4 block w-full rounded-xl bg-rose-50 p-3 text-left text-xs leading-5 text-rose-700 transition hover:bg-rose-100">
          <span className="font-semibold">{num(stale)} new leads</span> have had no contact for over 24 hours. Biggest queue: <span className="font-semibold">{staleAd?.adName || staleAd?.adId}</span> ({num(staleAd?.staleNew)}).
        </button>
      )}

      {Object.keys(mix).length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {Object.entries(mix).sort((a, b) => b[1] - a[1]).map(([status, n]) => (
            <span key={status} className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <StatusPill status={status} /> {n} {n === 1 ? "ad" : "ads"}
            </span>
          ))}
        </div>
      )}

      <div className="space-y-1">
        {rows.map((a) => (
          <button key={a.adId} onClick={() => onPick(String(a.adId))} className="flex w-full min-w-0 items-start justify-between gap-3 rounded-xl p-2 text-left transition hover:bg-slate-50">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-800">{a.latestLead.name || "Unnamed lead"}</p>
              <p className="truncate text-xs text-slate-500">{a.adName || `Ad ${a.adId}`} · {timeAgo(a.latestLead.createdAt)}{a.latestLead.assignedTo ? ` · ${a.latestLead.assignedTo}` : ""}</p>
              {a.latestLead.tags?.length > 0 && <div className="mt-1"><TagChips tags={a.latestLead.tags} max={3} /></div>}
            </div>
            <StatusPill status={a.latestLead.status} />
          </button>
        ))}
        {!rows.length && <p className="py-4 text-sm text-slate-500">No recent lead timestamps are available.</p>}
      </div>
    </Card>
  );
}