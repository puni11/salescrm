"use client";

import BackButton from "@/lib/BackButton";
import { useCallback, useEffect, useState } from "react";
import ChangeCounsellor from "./ChangeCounsellorModal";

const inr = (n) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n || 0);
const thisMonth = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);
const fmtDate = (d) =>
  new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

const STATUS = {
  achieved: ["Achieved", "bg-green-100 text-green-800"],
  pending: ["In progress", "bg-amber-100 text-amber-800"],
  target_not_assigned: ["No target", "bg-neutral-100 text-neutral-600"],
};

/* ------------------------------ Split popup ------------------------------ */

function SplitModal({ row, options, counsellorName, onClose, onSaved }) {
  const [target, setTarget] = useState(row.split ? row.split.counsellorId || "none" : "");
  const [pct, setPct] = useState(row.split?.percentage ?? "");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const p = Number(pct) || 0;
  const splitAmt = (row.totalFee * p) / 100;
  const targetName =
    target === "none" ? "No counsellor" : options.find((o) => o.id === target)?.name || "—";

  async function request(method, body, url = "/api/target-split") {
    setSaving(true);
    setErr("");
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message);
      onSaved();
    } catch (e) {
      setErr(e.message);
      setSaving(false);
    }
  }

  function save() {
    if (!target) return setErr("Select a counsellor or 'No counsellor'");
    if (!(p > 0 && p <= 100)) return setErr("Percentage must be between 1 and 100");
    request("POST", {
      assignmentId: row.assignmentId,
      splitCounsellorId: target === "none" ? null : target,
      splitPercentage: p,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-lg border border-neutral-200 bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-base font-semibold text-neutral-900">Split amount</h2>
        <p className="mt-1 text-sm text-neutral-500">
          {row.studentName} · Fee {inr(row.totalFee)}
        </p>

        <label className="mt-4 block text-xs font-medium text-neutral-500">Split with</label>
        <select
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          className="mt-1 w-full rounded-md border border-neutral-300 bg-white px-2.5 py-2 text-sm outline-none focus:border-neutral-500"
        >
          <option value="" disabled>Select counsellor…</option>
          <option value="none">No counsellor</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </select>

        <label className="mt-3 block text-xs font-medium text-neutral-500">Split percentage</label>
        <div className="relative mt-1">
          <input
            type="number"
            min="1"
            max="100"
            value={pct}
            onChange={(e) => setPct(e.target.value)}
            placeholder="e.g. 50"
            className="w-full rounded-md border border-neutral-300 px-2.5 py-2 pr-8 text-sm outline-none focus:border-neutral-500"
          />
          <span className="absolute right-3 top-2 text-sm text-neutral-400">%</span>
        </div>

        <div className="mt-4 space-y-1 rounded-md bg-neutral-50 p-3 text-sm">
          <div className="flex justify-between">
            <span className="text-neutral-500">{targetName}</span>
            <span className="font-medium">{inr(splitAmt)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-neutral-500">{counsellorName} keeps</span>
            <span className="font-medium">{inr(row.totalFee - splitAmt)}</span>
          </div>
          {target === "none" && (
            <p className="pt-1 text-xs text-neutral-400">The split portion is not credited to any counsellor.</p>
          )}
        </div>

        {err && <p className="mt-3 text-sm text-red-600">{err}</p>}

        <div className="mt-5 flex items-center justify-between">
          {row.split ? (
            <button
              disabled={saving}
              onClick={() => request("DELETE", null, `/api/target-split?assignmentId=${row.assignmentId}`)}
              className="text-sm text-red-600 hover:underline disabled:opacity-50"
            >
              Remove split
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button onClick={onClose} className="rounded-md px-3 py-1.5 text-sm text-neutral-600 hover:bg-neutral-100">
              Cancel
            </button>
            <button
              onClick={save}
              disabled={saving}
              className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm text-white hover:bg-neutral-700 disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------- Charts ---------------------------------- */

const compact = (n) =>
  new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(n || 0);

function Progress({ label, pct, color, right }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs text-neutral-500">
        <span>{label}</span>
        <span className="flex items-center gap-2">
          {right}
          <span className="font-medium text-neutral-800">{pct}%</span>
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-neutral-100">
        <div className={`h-full ${color}`} style={{ width: `${Math.min(pct, 100)}%` }} />
      </div>
    </div>
  );
}

function Donut({ received, pending }) {
  const total = received + pending;
  const pct = total > 0 ? received / total : 0;
  const r = 54;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-6">
      <div className="relative h-28 w-28 shrink-0">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
          <circle cx="70" cy="70" r={r} fill="none" stroke={total > 0 ? "#fcd34d" : "#e5e5e5"} strokeWidth="16" />
          <circle cx="70" cy="70" r={r} fill="none" stroke="#16a34a" strokeWidth="16" strokeDasharray={`${c * pct} ${c}`} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-lg font-semibold">{Math.round(pct * 100)}%</span>
          <span className="text-xs text-neutral-500">collected</span>
        </div>
      </div>
      <div className="space-y-3 text-sm">
        <div>
          <div className="flex items-center gap-2 text-neutral-500">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-green-600" />Received
          </div>
          <div className="font-semibold">{inr(received)}</div>
        </div>
        <div>
          <div className="flex items-center gap-2 text-neutral-500">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-amber-300" />Pending
          </div>
          <div className="font-semibold">{inr(pending)}</div>
        </div>
      </div>
    </div>
  );
}

function TrendChart({ daily, month, target }) {
  if (!daily.length) {
    return <p className="py-8 text-center text-sm text-neutral-400">No data for this month</p>;
  }
  const [yr, mo] = month.split("-").map(Number);
  const days = new Date(yr, mo, 0).getDate();
  const last =
    month === thisMonth()
      ? Number(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(8))
      : days;
  const byDay = new Map(daily.map((d) => [Number(d.date.slice(8)), d]));

  let a = 0;
  let rc = 0;
  const pts = [{ day: 0, a: 0, r: 0 }];
  for (let d = 1; d <= last; d++) {
    const e = byDay.get(d);
    if (e) {
      a += e.achievement;
      rc += e.received;
    }
    pts.push({ day: d, a, r: rc });
  }

  const W = 520, H = 150, L = 44, R = 12, T = 12, B = 24;
  const ymax = Math.max(target, a, 1);
  const x = (d) => L + (d / days) * (W - L - R);
  const y = (v) => T + (1 - v / ymax) * (H - T - B);
  const line = (k) => pts.map((p) => `${x(p.day)},${y(p[k])}`).join(" ");

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(ymax * t)} y2={y(ymax * t)} stroke="#e5e5e5" />
            <text x={L - 6} y={y(ymax * t) + 4} textAnchor="end" fontSize="10" fill="#737373">
              {compact(ymax * t)}
            </text>
          </g>
        ))}
        {target > 0 && (
          <line x1={L} x2={W - R} y1={y(target)} y2={y(target)} stroke="#a3a3a3" strokeDasharray="4 4" />
        )}
        <polyline points={line("a")} fill="none" stroke="#262626" strokeWidth="2" />
        <polyline points={line("r")} fill="none" stroke="#16a34a" strokeWidth="2" />
        {pts
          .filter((p) => byDay.has(p.day))
          .map((p) => (
            <circle key={p.day} cx={x(p.day)} cy={y(p.a)} r="3" fill="#262626">
              <title>{`Day ${p.day} · Achievement ${inr(p.a)} · Received ${inr(p.r)}`}</title>
            </circle>
          ))}
        {[1, Math.round(days / 2), days].map((d) => (
          <text key={d} x={x(d)} y={H - 6} textAnchor="middle" fontSize="10" fill="#737373">
            {d}
          </text>
        ))}
      </svg>
      <div className="mt-1 flex flex-wrap gap-4 text-xs text-neutral-500">
        <span className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 bg-neutral-800" />Achievement</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 bg-green-600" />Received</span>
        {target > 0 && <span className="flex items-center gap-1.5"><span className="inline-block w-4 border-t border-dashed border-neutral-400" />Target</span>}
      </div>
    </div>
  );
}

/* --------------------------------- Page ---------------------------------- */

export default function CounsellorAchievementPage({ id, session }) {
  const [month, setMonth] = useState(thisMonth());
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [batch, setBatch] = useState(""); // batch filter ("" = all batches)
  const [sortBy, setSortBy] = useState("assignedAt");
  const [order, setOrder] = useState("desc");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalRow, setModalRow] = useState(null); // split popup
  const [changeRow, setChangeRow] = useState(null); // change counsellor popup

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ month, search, sortBy, order, page, limit: 15 });
      if (batch) qs.set("batch", batch);
      const res = await fetch(`/api/achievement/${id}?${qs}`);
      const json = await res.json();
      if (!json.success) throw new Error(json.message);
      setData(json);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [id, month, search, batch, sortBy, order, page]);

  useEffect(() => {
    load();
  }, [load]);

  const s = data?.summary;
  const totals = data?.students?.totals;
  const isAdmin = session?.user?.role === "admin";
  const [statusLabel, statusClass] = STATUS[s?.status] || STATUS.pending;

  if (!isAdmin && session?.user?.id !== id) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-10 text-neutral-800">
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-700">
          You are not authorized to view this counsellor's achievement report.
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3  text-neutral-800 lg:h-screen lg:overflow-hidden">
      {/* Header */}
      <BackButton />
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold leading-tight text-neutral-900">
            {data?.counsellor.counsellorName || "Counsellor"}
          </h1>
          <p className="text-xs text-neutral-500">Monthly achievement report</p>
        </div>
        <input
          type="month"
          value={month}
          onChange={(e) => {
            setMonth(e.target.value);
            setBatch(""); // batches differ per month
            setPage(1);
          }}
          className="rounded-md border border-neutral-300 px-2.5 py-1 text-sm outline-none focus:border-neutral-500"
        />
      </div>

      {error && <div className="shrink-0 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

      {/* Summary row: stats | collection donut | trend */}
      {s && (
        <div className="grid shrink-0 gap-3 lg:grid-cols-12">
          <div className="rounded-lg border border-neutral-200 p-4 lg:col-span-5">
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-3">
              {[
                ["Target", inr(s.target), ""],
                ["Achievement", inr(s.achievement), ""],
                ["Received", inr(s.received), "text-green-700"],
                ["Pending", inr(s.pending), "text-amber-700"],
                ["Students", s.studentCount, ""],
              ].map(([label, value, cls]) => (
                <div key={label}>
                  <div className="text-xs text-neutral-500">{label}</div>
                  <div className={`mt-0.5 text-lg font-semibold ${cls}`}>{value}</div>
                </div>
              ))}
            </div>
            <div className="mt-4 space-y-2.5">
              <Progress
                label={`Target progress · ${inr(s.remaining)} to go`}
                pct={s.percentage}
                color="bg-neutral-800"
                right={<span className={`rounded px-2 py-0.5 text-xs font-medium ${statusClass}`}>{statusLabel}</span>}
              />
              <Progress label="Fee collected" pct={s.collectionPercentage} color="bg-green-600" />
            </div>
            {(s.splitGiven > 0 || s.splitReceived > 0) && (
              <p className="mt-2 text-xs text-neutral-500">
                Split given: {inr(s.splitGiven)} · Split received: {inr(s.splitReceived)}
              </p>
            )}
          </div>

          <div className="rounded-lg border border-neutral-200 p-4 lg:col-span-3">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-neutral-500">Fee collection</h3>
            <Donut received={s.received} pending={s.pending} />
          </div>

          <div className="rounded-lg border border-neutral-200 p-4 lg:col-span-4">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">Cumulative trend</h3>
            <TrendChart daily={s.daily || []} month={month} target={s.target} />
          </div>
        </div>
      )}

      {/* Student list (fills the remaining height, scrolls inside) */}
      <div className="flex min-h-0 flex-1 flex-col rounded-lg border border-neutral-200">
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-neutral-200 p-2.5">
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search student or batch…"
            className="w-56 rounded-md border border-neutral-300 px-2.5 py-1 text-sm outline-none focus:border-neutral-500"
          />

          {/* Batch filter */}
          <select
            value={batch}
            onChange={(e) => {
              setBatch(e.target.value);
              setPage(1);
            }}
            className={`max-w-[220px] rounded-md border bg-white px-2 py-1 text-sm ${
              batch ? "border-neutral-800" : "border-neutral-300"
            }`}
          >
            <option value="">All batches</option>
            {(data?.batchOptions || []).map((b) => (
              <option key={b.value} value={b.value}>
                {b.label} ({b.count})
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-sm"
          >
            <option value="assignedAt">Sort: Assigned date</option>
            <option value="totalFee">Sort: Fee</option>
            <option value="creditedAmount">Sort: Credited</option>
            <option value="receivedAmount">Sort: Received</option>
            <option value="pendingAmount">Sort: Pending</option>
            <option value="studentName">Sort: Name</option>
          </select>
          <button
            onClick={() => setOrder(order === "asc" ? "desc" : "asc")}
            className="rounded-md border border-neutral-300 px-2 py-1 text-sm hover:bg-neutral-50"
          >
            {order === "asc" ? "↑ Asc" : "↓ Desc"}
          </button>

          {batch && (
            <button
              onClick={() => {
                setBatch("");
                setPage(1);
              }}
              className="text-xs text-neutral-500 hover:text-neutral-900 hover:underline"
            >
              Clear batch
            </button>
          )}

          <div className="ml-auto flex items-center gap-2 text-xs text-neutral-500">
            <span>{data?.students.total ?? 0} students</span>
            {data && data.students.totalPages > 1 && (
              <>
                <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded px-2 py-1 hover:bg-neutral-100 disabled:opacity-40">
                  ←
                </button>
                <span>{page} / {data.students.totalPages}</span>
                <button disabled={page >= data.students.totalPages} onClick={() => setPage(page + 1)} className="rounded px-2 py-1 hover:bg-neutral-100 disabled:opacity-40">
                  →
                </button>
              </>
            )}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full min-w-[960px] text-[13px]">
            <thead className="sticky top-0 z-10 bg-white shadow-[0_1px_0_0_#e5e5e5]">
              <tr className="text-left text-xs text-neutral-500">
                <th className="px-3 py-2 font-medium">Student</th>
                <th className="px-3 py-2 font-medium">Batch</th>
                <th className="px-3 py-2 font-medium">Assigned</th>
                <th className="px-3 py-2 text-right font-medium">Fee</th>
                {isAdmin && <th className="px-3 py-2 font-medium">Split</th>}
                <th className="px-3 py-2 text-right font-medium">Credited</th>
                <th className="px-3 py-2 text-right font-medium">Received</th>
                <th className="px-3 py-2 text-right font-medium">Pending</th>
                {isAdmin && <th className="w-60 px-3 py-2" />}
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={9} className="px-3 py-8 text-center text-neutral-400">Loading…</td></tr>
              )}
              {!loading && data?.students.data.length === 0 && (
                <tr><td colSpan={9} className="px-3 py-8 text-center text-neutral-400">No students for this selection</td></tr>
              )}
              {!loading &&
                data?.students.data.map((r) => (
                  <tr key={r.assignmentId} className="group border-b border-neutral-100 last:border-0 hover:bg-neutral-50">
                    <td className="px-3 py-1.5 font-medium">
                      {r.studentName}
                      {r.type === "received" && (
                        <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 text-xs font-normal text-blue-700">
                          from {r.fromCounsellorName}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-1.5">
                      {r.batchName ? (
                        <span
                          title={r.batchName}
                          className="inline-block max-w-[180px] truncate rounded bg-neutral-100 px-1.5 py-0.5 align-middle text-xs text-neutral-700"
                        >
                          {r.batchName}
                        </span>
                      ) : (
                        <span className="text-neutral-300">—</span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-neutral-500">{fmtDate(r.assignedAt)}</td>
                    <td className="px-3 py-1.5 text-right">{inr(r.totalFee)}</td>
                    {isAdmin && (
                      <td className="px-3 py-1.5">
                        {r.split ? (
                          <span className="rounded bg-orange-50 px-1.5 py-0.5 text-xs text-orange-700">
                            {r.type === "own" ? `${r.split.percentage}% → ${r.split.counsellorName}` : `${r.split.percentage}% received`}
                          </span>
                        ) : (
                          <span className="text-neutral-300">—</span>
                        )}
                      </td>
                    )}
                    <td className="px-3 py-1.5 text-right font-medium">{inr(r.creditedAmount)}</td>
                    <td className="px-3 py-1.5 text-right text-green-700">{inr(r.receivedAmount)}</td>
                    <td className="px-3 py-1.5 text-right">
                      {r.creditedAmount === 0 ? (
                        <span className="text-neutral-300">—</span>
                      ) : r.pendingAmount > 0 ? (
                        <span className="text-amber-700">{inr(r.pendingAmount)}</span>
                      ) : (
                        <span className="rounded bg-green-50 px-1.5 py-0.5 text-xs text-green-700">Paid</span>
                      )}
                    </td>
                    {isAdmin && (
                      <td className="px-3 py-1.5 text-right">
                        {r.type === "own" && (
                          <div className="flex justify-end gap-1 opacity-0 focus-within:opacity-100 group-hover:opacity-100">
                            <button
                              onClick={() => setModalRow(r)}
                              className="rounded px-2 py-1 text-xs text-neutral-600 hover:bg-neutral-200"
                            >
                              Split amount
                            </button>
                            <button
                              onClick={() => setChangeRow(r)}
                              className="rounded px-2 py-1 text-xs text-neutral-600 hover:bg-neutral-200"
                            >
                              Change counsellor
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
            </tbody>

            {/* Totals of the current filter (all pages) */}
            {!loading && totals && data?.students.data.length > 0 && (
              <tfoot className="sticky bottom-0 z-10 bg-white text-xs font-semibold shadow-[0_-1px_0_0_#e5e5e5]">
                <tr>
                  <td colSpan={3} className="px-3 py-2">
                    Total · {data.students.total} students{batch ? " (selected batch)" : ""}
                  </td>
                  <td className="px-3 py-2 text-right">{inr(totals.fee)}</td>
                  {isAdmin && <td />}
                  <td className="px-3 py-2 text-right">{inr(totals.credited)}</td>
                  <td className="px-3 py-2 text-right text-green-700">{inr(totals.received)}</td>
                  <td className="px-3 py-2 text-right text-amber-700">{inr(totals.pending)}</td>
                  {isAdmin && <td />}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Split popup */}
      {modalRow && (
        <SplitModal
          row={modalRow}
          options={data?.counsellorOptions || []}
          counsellorName={data?.counsellor.counsellorName}
          onClose={() => setModalRow(null)}
          onSaved={() => {
            setModalRow(null);
            load();
          }}
        />
      )}

      {/* Change counsellor popup (your existing component; reloads the page after saving) */}
      {changeRow && (
        <ChangeCounsellor
          selectedLead={changeRow.studentId}
          counsellor={data?.counsellorOptions || []}
          setChangeCounsellorModal={(open) => {
            if (!open) setChangeRow(null);
          }}
        />
      )}
    </div>
  );
}