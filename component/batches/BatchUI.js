"use client";

import { formatDate } from "@/lib/batches/batchUtils";
import { Check, User } from "lucide-react";

/* ---------- small building blocks ---------- */

export function Pill({ className = "", children }) {
  return (
    <span
      className={`inline-flex max-w-full items-center truncate rounded-[3px] px-1.5 py-0.5 text-[12px] leading-5 ${className}`}
    >
      {children}
    </span>
  );
}

/**
 * Session summary slot.
 * Completed sessions are intentionally muted; active and upcoming stay prominent.
 */
export function SessionBlock({ label, dotClass, session, toolName, dateLabel, date, muted = false }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-xs text-[#787774]">
        <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
        {label}
      </div>

      {session ? (
        <>
          <p className={`mt-1 truncate text-sm font-medium ${muted ? "text-[#A8A7A3]" : "text-[#37352F]"}`}>
            {toolName || session.toolName || "Untitled topic"}
          </p>
          <p className={`mt-0.5 flex items-center gap-1 truncate text-xs ${muted ? "text-[#B8B7B2]" : "text-[#787774]"}`}>
            <User size={12} className="shrink-0 text-[#B8B7B2]" />
            {session.trainerName || "Trainer unavailable"}
          </p>
          {date && (
            <p className={`mt-0.5 text-xs ${muted ? "text-[#C2C1BC]" : "text-[#9B9A97]"}`}>
              {dateLabel} {formatDate(date)}
            </p>
          )}
        </>
      ) : (
        <p className="mt-1 text-sm text-[#C7C6C3]">Nothing scheduled</p>
      )}
    </div>
  );
}

export function ToolChip({ name, state }) {
  const styles = {
    ongoing: "bg-[#DBEDDB] text-[#1C3829]",
    upcoming: "bg-[#37352F] text-white",
    notScheduled: "bg-[#37352F] text-white",
    completed:
      "bg-[rgba(55,53,47,0.05)] text-[#9B9A97] line-through decoration-[#C7C6C3] opacity-70",
  };
  const titles = {
    ongoing: "Ongoing",
    upcoming: "Upcoming",
    completed: "Completed",
    notScheduled: "Not scheduled",
  };

  return (
    <span
      title={titles[state]}
      className={`inline-flex items-center gap-1 rounded-[3px] px-1.5 py-0.5 text-[12px] leading-5 transition-opacity ${styles[state]}`}
    >
      {state === "ongoing" && (
        <span className="h-1.5 w-1.5 rounded-full bg-[#2F9E5B]" />
      )}
      {state === "completed" && <Check size={11} className="no-underline" />}
      {name}
    </span>
  );
}

export function Property({ icon: Icon, label, hint, children }) {
  return (
    <div className="flex flex-col gap-1 py-0.5 sm:flex-row sm:items-start sm:gap-2">
      <div className="w-36 shrink-0 px-1 py-1.5">
        <div className="flex items-center gap-2 text-sm text-[#787774]">
          <Icon size={15} className="text-[#9B9A97]" />
          {label}
        </div>
        {hint && (
          <p className="mt-0.5 pl-[23px] text-[11px] leading-snug text-[#9B9A97]">
            {hint}
          </p>
        )}
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

const fieldClass =
  "w-full rounded-[4px] bg-transparent px-2 py-1.5 text-sm text-[#37352F] outline-none transition-colors placeholder:text-[#C7C6C3] hover:bg-[rgba(55,53,47,0.06)] focus:bg-white focus:ring-2 focus:ring-[#2383E2]/40";

// Shared tab button so status tabs and type tabs look identical.
export function TabButton({ label, count, selected, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`-mb-px flex items-center gap-1.5 border-b-2 px-2 pb-2 pt-1 text-sm transition-colors ${
        selected
          ? "border-[#37352F] font-medium text-[#37352F]"
          : "border-transparent text-[#787774] hover:text-[#37352F]"
      }`}
    >
      {label}
      <span className="rounded-[3px] bg-[rgba(55,53,47,0.08)] px-1 text-xs text-[#787774]">
        {count}
      </span>
    </button>
  );
}

