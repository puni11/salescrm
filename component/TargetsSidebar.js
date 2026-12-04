"use client";
import React from "react";
import { RefreshCw, CalendarDays } from "lucide-react";

const STATUS_META = {
  achieved: { label: "Achieved", pill: "bg-[#DBEDDB] text-[#1C3829]" },
  pending: { label: "In progress", pill: "bg-[#FDECC8] text-[#402C1B]" },
  default: { label: "No target", pill: "bg-[#E3E2E0] text-[#787774]" },
};

const initials = (name = "") =>
  name.split(" ").filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

export default function TargetsPanel({
  month,
  setMonth,
  report,
  loading,
  onRefresh,
  formatINR,
}) {
  const summary = report?.summary;
  const rows = report?.data || [];

  return (
    <section className="rounded-lg border border-gray-300 text-[#37352F]">
      {/* Header */}
      <div className="flex items-center justify-between px-4 pb-1 pt-4">
        <div>
          <h2 className="text-[15px] font-semibold leading-5">Targets</h2>
          <p className="text-xs text-[#787774]">Counsellor revenue vs monthly target</p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh targets"
          className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] text-[#787774] hover:bg-[#F7F6F3] disabled:opacity-50"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
        </button>
      </div>

      {/* Month */}
      <div className="flex items-center gap-2 border-b border-[#E9E9E7] px-4 py-2.5 text-[#787774]">
        <CalendarDays size={14} />
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="h-7 flex-1 rounded-[4px] border border-[#E3E2E0] bg-white px-2 text-sm text-[#37352F] outline-none focus:border-[#2383E2]"
        />
      </div>

      {loading && !report ? (
        <p className="px-4 py-10 text-center text-sm text-[#787774]">Loading targets…</p>
      ) : !summary ? (
        <p className="px-4 py-10 text-center text-sm text-[#787774]">No data for this month yet.</p>
      ) : (
        <>
          {/* Overall */}
          <div className="border-b border-[#E9E9E7] px-4 py-4">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-xs text-[#787774]">Achieved</p>
                <p className="mt-0.5 text-[24px] font-semibold leading-7 tracking-tight tabular-nums">
                  {formatINR(summary.totalAchievement)}
                </p>
                <p className="mt-0.5 text-xs text-[#787774]">
                  of {formatINR(summary.totalTarget)} target
                </p>
              </div>
              <p className="text-xl font-semibold tabular-nums">{summary.overallPercentage}%</p>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#F1F1EF]">
              <div
                className="h-full rounded-full bg-[#37352F] transition-all duration-500"
                style={{ width: `${Math.min(summary.overallPercentage, 100)}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-[#787774]">
              {formatINR(summary.totalRemaining)} remaining · {summary.totalStudents} qualifying students
            </p>
          </div>

          {/* Status counts */}
          <div className="grid grid-cols-3 divide-x divide-[#E9E9E7] border-b border-[#E9E9E7]">
            {[
              { label: "Achieved", value: summary.achievedCounsellors, color: "text-[#448361]" },
              { label: "In progress", value: summary.pendingCounsellors, color: "text-[#CB912F]" },
              { label: "No target", value: summary.targetNotAssigned, color: "text-[#787774]" },
            ].map((s) => (
              <div key={s.label} className="px-3 py-2.5">
                <p className="text-[11px] text-[#787774]">{s.label}</p>
                <p className={`text-lg font-semibold tabular-nums ${s.color}`}>{s.value}</p>
              </div>
            ))}
          </div>

          {/* Counsellors */}
          <div className="flex items-center justify-between px-4 pb-1 pt-3">
            <h3 className="text-xs font-medium text-[#787774]">Counsellors</h3>
            <span className="text-xs text-[#9B9A97]">{rows.length}</span>
          </div>

          <ul className="max-h-[240px] overflow-y-auto">
            {rows.map((item) => {
              const meta = STATUS_META[item.status] || STATUS_META.default;
              const progress = Math.min(item.percentage || 0, 100);

              return (
                <li key={item.counsellorId} className="border-b border-[#F1F1EF] last:border-b-0">
                  <div className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left transition-colors hover:bg-[#F7F6F3]">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#F1F1EF] text-[11px] font-semibold">
                      {initials(item.counsellorName)}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-medium">{item.counsellorName}</span>
                        <span className={`shrink-0 rounded-[4px] px-1.5 py-0.5 text-[10px] font-medium ${meta.pill}`}>
                          {meta.label}
                        </span>
                      </span>

                      {item.targetAssigned ? (
                        <>
                          <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-[#F1F1EF]">
                            <span
                              className={`block h-full rounded-full transition-all ${
                                item.targetAchieved ? "bg-[#448361]" : "bg-[#37352F]"
                              }`}
                              style={{ width: `${progress}%` }}
                            />
                          </span>
                          <span className="mt-1 flex justify-between text-[11px] text-[#787774] tabular-nums">
                            <span>{formatINR(item.achievement)} of {formatINR(item.target)}</span>
                            <span>{item.percentage}%</span>
                          </span>
                        </>
                      ) : (
                        <span className="mt-0.5 block text-[11px] text-[#787774] tabular-nums">
                          {formatINR(item.achievement)} · no target set
                        </span>
                      )}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}