"use client";

import { RotateCcw, Ban } from "lucide-react";

const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);

const day = (value) =>
  value
    ? new Date(value).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";

const revertClass =
  "inline-flex items-center gap-1.5 rounded-md border border-[#e9e9e7] bg-white px-2.5 py-1.5 text-sm text-[#37352f] hover:bg-[#f7f6f3]";

/* Section inside the student drawer */
export function BadDebtSection({ student, onMark, onRevert }) {
  const marked = student.badDebt > 0;
  if (!marked && !(student.balanceDue > 0)) return null;

  return (
    <section className="border-b border-[#e9e9e7] px-5 py-4">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#787774]">
        Bad debt
      </h3>

      {marked ? (
        <div className="rounded-md bg-[#ffe2dd] p-3">
          <p className="text-xl font-semibold text-[#5d1715]">{money(student.badDebt)}</p>
          <p className="mb-3 text-xs text-[#5d1715]">
            Marked as bad debt on {day(student.badDebtMarkedAt)}
          </p>
          <button type="button" className={revertClass} onClick={() => onRevert(student)}>
            <RotateCcw size={13} /> Revert
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => onMark(student)}
          className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[#f3c5bf] px-2.5 py-1.5 text-sm text-[#c4554d] hover:bg-[#ffe2dd]"
        >
          <Ban size={13} /> Mark {money(student.balanceDue)} as bad debt
        </button>
      )}
    </section>
  );
}

/* Section on the Overview tab */
export function BadDebtList({ students, onRevert, onOpen }) {
  const list = students.filter((s) => s.badDebt > 0);
  if (!list.length) return null;
  const total = list.reduce((sum, s) => sum + s.badDebt, 0);

  return (
    <section>
      <h2 className="text-lg font-semibold text-[#37352f]">Bad debts</h2>
      <p className="mb-2 text-sm text-[#787774]">
        {list.length} student{list.length === 1 ? "" : "s"}, {money(total)} in total
      </p>
      <div className="divide-y divide-[#e9e9e7] border-y border-[#e9e9e7]">
        {list.map((s) => (
          <div key={s.studentId} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
            <button type="button" className="text-left font-medium hover:underline" onClick={() => onOpen(s)}>
              {s.name}
              <span className="block text-xs font-normal text-[#787774]">
                Marked on {day(s.badDebtMarkedAt)}
              </span>
            </button>
            <div className="flex items-center gap-3">
              <span className="font-semibold tabular-nums text-[#c4554d]">{money(s.badDebt)}</span>
              <button type="button" className={revertClass} onClick={() => onRevert(s)}>
                <RotateCcw size={13} /> Revert
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}