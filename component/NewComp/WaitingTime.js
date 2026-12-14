"use client";

import { useEffect, useMemo, useState, Fragment } from "react";

const API = "/api/wait-time";

const fmt = (m) => {
  if (m == null) return "—";
  const r = Math.round(m);
  const h = Math.floor(r / 60);
  return h ? `${h}h ${r % 60}m` : `${r}m`;
};

// Notion tag colours
const TAG = {
  green: "bg-[#DBEDDB] text-[#1C3829] dark:bg-[#2B593F] dark:text-[#E8F5E9]",
  yellow: "bg-[#FDECC8] text-[#402C1B] dark:bg-[#89632A] dark:text-[#FFF8E1]",
  red: "bg-[#FFE2DD] text-[#5D1715] dark:bg-[#6E3630] dark:text-[#FFEBEE]",
  gray: "bg-[#E3E2E0] text-[#32302C] dark:bg-[#5A5A5A] dark:text-white",
  blue: "bg-[#D3E5EF] text-[#183347] dark:bg-[#28456C] dark:text-[#E3F2FD]",
  purple: "bg-[#E8DEEE] text-[#412454] dark:bg-[#492F64] dark:text-[#F3E5F5]",
  orange: "bg-[#FADEC9] text-[#49290E] dark:bg-[#854C1D] dark:text-[#FFF3E0]",
};

const speedColor = (m) => (m == null ? "gray" : m <= 30 ? "green" : m <= 120 ? "yellow" : "red");
const CHANNEL = { CALL: ["📞 Call", "blue"], WHATSAPP: ["💬 WhatsApp", "green"], NOTE: ["📝 Note", "purple"], UPDATE: ["✏️ Lead updated", "gray"] };

const muted = "text-[#37352F]/60 dark:text-white/50";
const line = "border-[#37352F]/10 dark:border-white/10";
const soft = "bg-[#F7F6F3] dark:bg-[#252525]";

function Tag({ color = "gray", className = "", children }) {
  return <span className={`inline-block rounded-[3px] px-1.5 text-[13px] leading-5 ${TAG[color]} ${className}`}>{children}</span>;
}

const COLUMNS = [
  { key: "counsellorName", label: "Counsellor", icon: "Aa" },
  { key: "avgWaitingMinutes", label: "Avg wait", icon: "⏱" },
  { key: "medianWaitingMinutes", label: "Median", icon: "#" },
  { key: "totalLeads", label: "Leads", icon: "#" },
  { key: "responseRate", label: "Responded", icon: "%" },
  { key: "pendingLeads", label: "Waiting now", icon: "#" },
  { key: "first", label: "First touch", icon: "≡" },
];

export default function LeadWaitingTimePage() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState({ key: "avgWaitingMinutes", dir: 1 });
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    setLoading(true);
    setError("");
    fetch(`${API}?days=${days}&includeLeads=true`)
      .then((r) => r.json())
      .then((j) => (j.success ? setData(j) : setError(j.error || "Could not load data.")))
      .catch(() => setError("Could not reach the server. Check your connection and refresh."))
      .finally(() => setLoading(false));
  }, [days]);

  const rows = useMemo(() => {
    if (!data) return [];
    const list = [...data.counsellors];
    if (sort.key === "first") return list;
    return list.sort((a, b) => {
      const x = a[sort.key] ?? Infinity, y = b[sort.key] ?? Infinity;
      return (typeof x === "string" ? x.localeCompare(y) : x - y) * sort.dir;
    });
  }, [data, sort]);

  const toggleSort = (key) =>
    key !== "first" && setSort((s) => ({ key, dir: s.key === key ? -s.dir : 1 }));

  const o = data?.overall;

  return (
    <div className="min-h-screen bg-white text-[#37352F] text-sm dark:bg-[#191919] dark:text-white/90">

      <main className=" px-4 pb-20 sm:px-12">
        <h1 className="mt-3 mb-4 text-3xl font-bold tracking-tight sm:text-4xl">Lead waiting time</h1>

        <div className="mb-4 grid gap-1.5">
          <div className="flex min-h-[30px] items-center gap-3">
            <span className={`w-32 sm:w-40 ${muted}`}>📅 Period</span>
            <select
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="cursor-pointer rounded bg-transparent px-1.5 py-1 hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-[#2383E2] dark:hover:bg-white/5"
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
          </div>
          <div className="flex min-h-[30px] items-center gap-3">
            <span className={`w-32 sm:w-40 ${muted}`}>🕥 Counted hours</span>
            <span>Mon – Sat, 10:30 AM – 7:00 PM IST</span>
          </div>
        </div>

        <div className={`flex gap-2.5 rounded px-4 py-3.5 leading-relaxed ${soft}`}>
          <span>💡</span>
          <p>Time between 7 PM and 10:30 AM, and all of Sunday, is not counted. A call, WhatsApp, note or lead update during those hours still ends the wait.</p>
        </div>

        {loading && <p className={`mt-6 ${muted}`}>Loading…</p>}
        {error && (
          <div className="mt-4 flex gap-2.5 rounded bg-[#FDEBEC] px-4 py-3.5 text-[#5D1715] dark:bg-[#522E2A] dark:text-[#FFEBEE]">
            <span>⚠️</span><p>{error}</p>
          </div>
        )}

        {o && !loading && (
          <>
            <h2 className="mt-9 mb-2.5 text-xl font-semibold">Overview</h2>
            <div className={`grid grid-cols-2 rounded border md:grid-cols-4 ${line}`}>
              <Stat label="Average wait" value={fmt(o.avgWaitingMinutes)} tag={speedColor(o.avgWaitingMinutes)} />
              <Stat label="Median wait" value={fmt(o.medianWaitingMinutes)} />
              <Stat label="Leads responded" value={`${o.respondedLeads} / ${o.totalLeads}`} sub={`${o.responseRate}%`} />
              <Stat label="Still waiting" value={o.pendingLeads} sub={o.pendingLeads ? `avg ${fmt(o.pendingAvgWaitingMinutes)} so far` : null} />
            </div>

            <h2 className="mt-9 mb-2.5 text-xl font-semibold">By counsellor</h2>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse whitespace-nowrap">
                <thead>
                  <tr>
                    {COLUMNS.map((c, i) => (
                      <th
                        key={c.key}
                        onClick={() => toggleSort(c.key)}
                        className={`cursor-pointer select-none border-y px-2 py-2 text-left font-normal hover:bg-black/5 dark:hover:bg-white/5 ${line} ${muted} ${i ? "border-l" : ""}`}
                      >
                        <span className="mr-1 text-xs opacity-60">{c.icon}</span>
                        {c.label}
                        {sort.key === c.key && <span> {sort.dir === 1 ? "↑" : "↓"}</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const td = `border-b border-l px-2 py-[7px] ${line}`;
                    return (
                      <Fragment key={r.counsellorId}>
                        <tr
                          onClick={() => setSelected(r)}
                          className="group cursor-pointer hover:bg-black/[0.03] dark:hover:bg-white/5"
                        >
                          <td className={`border-b px-2 py-[7px] font-medium ${line}`}>
                            <div className="flex items-center gap-2">
                              <span className={`inline-grid h-5 w-5 place-items-center rounded-full border text-[11px] ${line} ${soft}`}>
                                {r.counsellorName[0]}
                              </span>
                              {r.counsellorName}
                              <span className={`ml-2 rounded border px-1.5 text-[11px] opacity-0 group-hover:opacity-100 ${line} ${muted}`}>Open</span>
                            </div>
                          </td>
                          <td className={td}><Tag color={speedColor(r.avgWaitingMinutes)}>{fmt(r.avgWaitingMinutes)}</Tag></td>
                          <td className={td}>{fmt(r.medianWaitingMinutes)}</td>
                          <td className={td}>{r.totalLeads}</td>
                          <td className={td}><Bar pct={r.responseRate} /></td>
                          <td className={td}>{r.pendingLeads ? <Tag color="orange">{r.pendingLeads}</Tag> : <span className={muted}>0</span>}</td>
                          <td className={td}>
                            <div className="flex flex-wrap gap-1">
                              {Object.entries(r.firstInteractionBy).filter(([, n]) => n).map(([k, n]) => (
                                <Tag key={k} color={CHANNEL[k][1]}>{CHANNEL[k][0]} {n}</Tag>
                              ))}
                            </div>
                          </td>
                        </tr>
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!rows.length && <p className={`mt-4 ${muted}`}>No leads were created in this period.</p>}
          </>
        )}
      </main>

      {selected && <LeadOverlay counsellor={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

function LeadOverlay({ counsellor: c, onClose }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");

  // close on Esc, stop the page behind from scrolling
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const leads = (c.leads || []).filter((l) => {
    if (filter === "waiting" && l.responded) return false;
    if (filter === "responded" && !l.responded) return false;
    const q = query.trim().toLowerCase();
    return !q || (l.name || "").toLowerCase().includes(q) || (l.phone || "").includes(q);
  });

  const chip = (key, label) => (
    <button
      onClick={() => setFilter(key)}
      className={`rounded px-2 py-1 ${filter === key ? "bg-black/[0.06] dark:bg-white/10" : `hover:bg-black/5 dark:hover:bg-white/5 ${muted}`}`}
    >
      {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-3 sm:p-10" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Leads for ${c.counsellorName}`}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-lg bg-white shadow-2xl dark:bg-[#202020]"
      >
        <div className={`flex items-center justify-between border-b px-4 py-2 ${line}`}>
          <span className={`text-xs ${muted}`}>Lead waiting time / {c.counsellorName}</span>
          <button onClick={onClose} aria-label="Close" className={`rounded px-2 py-0.5 text-lg hover:bg-black/5 dark:hover:bg-white/10 ${muted}`}>×</button>
        </div>

        <div className="overflow-y-auto px-5 pb-6 sm:px-10">
          <div className="mt-6 flex items-center gap-3">
            <span className={`inline-grid h-10 w-10 place-items-center rounded-full border text-lg ${line} ${soft}`}>{c.counsellorName[0]}</span>
            <h2 className="text-2xl font-bold">{c.counsellorName}</h2>
          </div>

          <div className="mt-4 grid gap-1.5">
            <Prop label="⏱ Avg wait"><Tag color={speedColor(c.avgWaitingMinutes)}>{fmt(c.avgWaitingMinutes)}</Tag></Prop>
            <Prop label="# Median">{fmt(c.medianWaitingMinutes)}</Prop>
            <Prop label="% Responded"><Bar pct={c.responseRate} /> <span className={`ml-2 ${muted}`}>{c.respondedLeads} of {c.totalLeads}</span></Prop>
            <Prop label="⏳ Waiting now">
              {c.pendingLeads ? <Tag color="orange">{c.pendingLeads} · avg {fmt(c.pendingAvgWaitingMinutes)} so far</Tag> : <span className={muted}>None</span>}
            </Prop>
          </div>

          <div className={`mt-6 flex flex-wrap items-center gap-2 border-b pb-2 ${line}`}>
            {chip("all", `All ${c.totalLeads}`)}
            {chip("waiting", `Waiting ${c.pendingLeads}`)}
            {chip("responded", `Responded ${c.respondedLeads}`)}
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name or phone"
              className={`ml-auto w-full rounded border bg-transparent px-2 py-1 outline-none focus:border-[#2383E2] sm:w-56 ${line}`}
            />
          </div>

          <div className="overflow-x-auto">
            {leads.length ? <LeadList leads={leads} /> : <p className={`py-6 ${muted}`}>No leads match this filter.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

function Prop({ label, children }) {
  return (
    <div className="flex min-h-[30px] items-center gap-3">
      <span className={`w-32 shrink-0 ${muted}`}>{label}</span>
      <div className="flex items-center">{children}</div>
    </div>
  );
}

function Stat({ label, value, sub, tag }) {
  return (
    <div className={`grid gap-1.5 border-r px-4 py-3.5 last:border-r-0 ${line}`}>
      <div className={`text-xs ${muted}`}>{label}</div>
      <div className="text-[22px] font-semibold">
        {tag ? <Tag color={tag} className="px-2 py-0.5 !text-xl">{value}</Tag> : value}
      </div>
      {sub && <div className={`text-xs ${muted}`}>{sub}</div>}
    </div>
  );
}

function Bar({ pct }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-1 w-[70px] overflow-hidden rounded-sm bg-black/10 dark:bg-white/10">
        <div className="h-full bg-[#448361]" style={{ width: `${pct}%` }} />
      </div>
      <span>{pct}%</span>
    </div>
  );
}

function LeadList({ leads = [] }) {
  const sorted = [...leads].sort((a, b) => b.waitingMinutes - a.waitingMinutes);
  const d = (v) =>
    v ? new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—";
  const th = `border-b px-2 py-1.5 text-left font-normal ${line} ${muted}`;
  const td = `border-b px-2 py-1.5 ${line}`;

  return (
    <table className="w-full border-collapse whitespace-nowrap text-[13px]">
      <thead>
        <tr>
          <th className={th}>Lead</th><th className={th}>Phone</th><th className={th}>Created</th>
          <th className={th}>First touch</th><th className={th}>Wait</th>
        </tr>
      </thead>
      <tbody>
        {sorted.map((l) => (
          <tr key={l.leadId}>
            <td className={td}>📄 {l.name || "Unnamed lead"}</td>
            <td className={`${td} ${muted}`}>{l.phone}</td>
            <td className={td}>{d(l.createdAt)}</td>
            <td className={td}>
              {l.responded ? (
                <>
                  <Tag color={CHANNEL[l.firstInteractionType][1]}>{CHANNEL[l.firstInteractionType][0]}</Tag>{" "}
                  <span className={`text-xs ${muted}`}>{d(l.firstInteractionAt)}</span>
                </>
              ) : (
                <Tag color="orange">Waiting</Tag>
              )}
            </td>
            <td className={td}><Tag color={l.responded ? speedColor(l.waitingMinutes) : "red"}>{fmt(l.waitingMinutes)}</Tag></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}