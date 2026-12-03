"use client";
import React, { useEffect } from "react";
import { X, RefreshCw, ChevronDown, CalendarDays } from "lucide-react";

const STATUS_META = {
  achieved: { label: "Achieved", pill: "bg-[#DBEDDB] text-[#1C3829]", bar: "bg-[#448361]" },
  pending: { label: "In progress", pill: "bg-[#FDECC8] text-[#402C1B]", bar: "bg-[#37352F]" },
  default: { label: "No target", pill: "bg-[#E3E2E0] text-[#787774]", bar: "bg-[#37352F]" },
};

const initials = (name = "") =>
  name
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

export default function TargetsSidebar({
  open,
  onClose,
  month,
  setMonth,
  report,
  loading,
  onRefresh,
  expandedCounsellor,
  setExpandedCounsellor,
  formatINR,
}) {
  const summary = report?.summary;
  const rows = report?.data || [];

  // Close on Escape + lock background scroll while open
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[120]">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-[#37352F]/30"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Panel */}
      <aside
        role="dialog"
        aria-label="Monthly target and achievement"
        className="absolute right-0 top-0 flex h-full w-full max-w-[480px] flex-col bg-white text-[#37352F] shadow-[-12px_0_40px_rgba(15,15,15,.12)]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E9E9E7] px-5 py-4">
          <div>
            <h2 className="text-[17px] font-semibold leading-6">Targets</h2>
            <p className="text-[13px] text-[#787774]">
              Counsellor revenue against monthly targets
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded p-1.5 text-[#787774] hover:bg-[#F7F6F3]"
          >
            <X size={18} />
          </button>
        </div>

        {/* Month control */}
        <div className="flex items-center justify-between gap-2 border-b border-[#E9E9E7] px-5 py-2.5">
          <label className="flex items-center gap-2 text-[13px] text-[#787774]">
            <CalendarDays size={14} />
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="h-7 rounded-[4px] border border-[#E3E2E0] bg-white px-2 text-sm text-[#37352F] outline-none focus:border-[#2383E2]"
            />
          </label>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex h-7 items-center gap-1.5 rounded-[4px] px-2 text-[13px] text-[#787774] hover:bg-[#F7F6F3] disabled:opacity-50"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading && !report ? (
            <p className="px-5 py-16 text-center text-sm text-[#787774]">
              Loading targets…
            </p>
          ) : !summary ? (
            <p className="px-5 py-16 text-center text-sm text-[#787774]">
              No data for this month yet.
            </p>
          ) : (
            <>
              {/* Overall */}
              <section className="border-b border-[#E9E9E7] px-5 py-5">
                <div className="flex items-end justify-between">
                  <div>
                    <p className="text-xs text-[#787774]">Achieved</p>
                    <p className="mt-1 text-[28px] font-semibold leading-8 tracking-tight tabular-nums">
                      {formatINR(summary.totalAchievement)}
                    </p>
                    <p className="mt-1 text-[13px] text-[#787774]">
                      of {formatINR(summary.totalTarget)} target
                    </p>
                  </div>
                  <p className="text-[22px] font-semibold tabular-nums">
                    {summary.overallPercentage}%
                  </p>
                </div>

                <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-[#F1F1EF]">
                  <div
                    className="h-full rounded-full bg-[#37352F] transition-all duration-500"
                    style={{ width: `${Math.min(summary.overallPercentage, 100)}%` }}
                  />
                </div>

                <p className="mt-2 text-xs text-[#787774]">
                  {formatINR(summary.totalRemaining)} remaining ·{" "}
                  {summary.totalStudents} qualifying students
                </p>
              </section>

              {/* Counsellor status counts */}
              <section className="grid grid-cols-3 divide-x divide-[#E9E9E7] border-b border-[#E9E9E7]">
                {[
                  { label: "Achieved", value: summary.achievedCounsellors, color: "text-[#448361]" },
                  { label: "In progress", value: summary.pendingCounsellors, color: "text-[#CB912F]" },
                  { label: "No target", value: summary.targetNotAssigned, color: "text-[#787774]" },
                ].map((s) => (
                  <div key={s.label} className="px-5 py-3">
                    <p className="text-xs text-[#787774]">{s.label}</p>
                    <p className={`mt-0.5 text-lg font-semibold tabular-nums ${s.color}`}>
                      {s.value}
                    </p>
                  </div>
                ))}
              </section>

              {/* Counsellor list */}
              <section>
                <div className="flex items-center justify-between px-5 pb-1 pt-4">
                  <h3 className="text-xs font-medium text-[#787774]">Counsellors</h3>
                  <span className="text-xs text-[#9B9A97]">{rows.length}</span>
                </div>

                <ul>
                  {rows.map((item) => {
                    const expanded = expandedCounsellor === item.counsellorId;
                    const meta = STATUS_META[item.status] || STATUS_META.default;
                    const progress = Math.min(item.percentage || 0, 100);

                    return (
                      <li key={item.counsellorId} className="border-b border-[#F1F1EF] last:border-b-0">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedCounsellor(expanded ? null : item.counsellorId)
                          }
                          aria-expanded={expanded}
                          className="flex w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-[#F7F6F3]"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#F1F1EF] text-xs font-semibold">
                            {initials(item.counsellorName)}
                          </span>

                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2">
                              <span className="truncate text-sm font-medium">
                                {item.counsellorName}
                              </span>
                              <span
                                className={`shrink-0 rounded-[4px] px-1.5 py-0.5 text-[11px] font-medium ${meta.pill}`}
                              >
                                {meta.label}
                              </span>
                            </span>

                            {item.targetAssigned ? (
                              <>
                                <span className="mt-2 block h-1 overflow-hidden rounded-full bg-[#F1F1EF]">
                                  <span
                                    className={`block h-full rounded-full transition-all ${
                                      item.targetAchieved ? "bg-[#448361]" : "bg-[#37352F]"
                                    }`}
                                    style={{ width: `${progress}%` }}
                                  />
                                </span>
                                <span className="mt-1.5 flex justify-between text-xs text-[#787774] tabular-nums">
                                  <span>
                                    {formatINR(item.achievement)} of {formatINR(item.target)}
                                  </span>
                                  <span>{item.percentage}%</span>
                                </span>
                              </>
                            ) : (
                              <span className="mt-1 block text-xs text-[#787774] tabular-nums">
                                {formatINR(item.achievement)} · no target set
                              </span>
                            )}
                          </span>

                          <ChevronDown
                            size={15}
                            className={`shrink-0 text-[#9B9A97] transition-transform ${
                              expanded ? "rotate-180" : ""
                            }`}
                          />
                        </button>

                        {/* Student breakdown */}
                        {expanded && (
                          <div className="bg-[#FAFAF9] px-5 pb-4 pt-2">
                            {item.students?.length ? (
                              <>
                                <p className="mb-1 text-xs text-[#787774]">
                                  {item.studentCount} students
                                </p>
                                <ul className="divide-y divide-[#E9E9E7]">
                                  {item.students.map((student) => (
                                    <li
                                      key={student.studentId}
                                      className="flex items-center justify-between gap-3 py-2"
                                    >
                                      <div className="min-w-0">
                                        <p className="truncate text-[13px] font-medium">
                                          {student.studentName}
                                        </p>
                                        <p className="text-xs text-[#9B9A97]">
                                          {student.studentId}
                                          {student.assignedAt &&
                                            ` · ${new Date(student.assignedAt).toLocaleDateString(
                                              "en-IN",
                                              { timeZone: "Asia/Kolkata" }
                                            )}`}
                                        </p>
                                      </div>
                                      <span className="shrink-0 text-[13px] font-semibold tabular-nums">
                                        {formatINR(student.totalFee)}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                                <div className="mt-1 flex items-center justify-between border-t border-[#E9E9E7] pt-2 text-[13px] font-semibold">
                                  <span>Total</span>
                                  <span className="tabular-nums">
                                    {formatINR(item.achievement)}
                                  </span>
                                </div>
                              </>
                            ) : (
                              <p className="py-3 text-center text-xs text-[#9B9A97]">
                                No qualifying students this month.
                              </p>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}