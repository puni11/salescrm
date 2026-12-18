"use client";

import {
  X,
  Phone,
  BookOpen,
  User,
  Clock,
  CircleDot,
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from "lucide-react";

// Notion's soft tag colors
const TAG_COLORS = [
  "bg-[#d3e5ef] text-[#183347]",
  "bg-[#dbeddb] text-[#1c3829]",
  "bg-[#fdecc8] text-[#402c1b]",
  "bg-[#e8deee] text-[#412454]",
  "bg-[#f5e0e9] text-[#4c2337]",
  "bg-[#fadec9] text-[#49290e]",
];

// Same text always gets the same color
const tagColor = (text = "") =>
  TAG_COLORS[
    [...text].reduce((sum, c) => sum + c.charCodeAt(0), 0) % TAG_COLORS.length
  ];

const toDateString = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};
const formatDate = (date) => {
  if (!date) return "";

  return new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};

const COLUMNS =
  "md:grid md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)_90px] md:gap-3";

const HEADINGS = [
  [User, "Name"],
  [CircleDot, "Status"],
  [Phone, "Phone"],
  [BookOpen, "Course"],
  [Clock, "Time"],
];

export default function DailyFollowupScreen({
  session,
  followups = [],
  onClose,
  selectedDate,
  onDateChange,
  loading = false,
}) {
  if (session?.user?.role === "trainer") {
    return null;
  }

  const today = toDateString(new Date());
  const isToday = selectedDate === today;

  const shiftDate = (days) => {
    const date = new Date(`${selectedDate || today}T00:00:00`);
    date.setDate(date.getDate() + days);
    onDateChange?.(toDateString(date));
  };

  const iconButton =
    "h-7 w-7 shrink-0 flex items-center justify-center rounded text-[#787774] hover:bg-[#37352f]/[0.08] disabled:opacity-30 disabled:hover:bg-transparent";

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/40 p-3 sm:p-6">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white text-[#37352f] shadow-[0_16px_48px_rgba(15,15,15,0.2)]">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <div className="flex items-center gap-0.5">
            <button
              onClick={() => shiftDate(-1)}
              aria-label="Previous day"
              className={iconButton}
            >
              <ChevronLeft size={16} />
            </button>

            <label className="flex items-center gap-1.5 rounded px-1.5 py-1 text-sm hover:bg-[#37352f]/[0.08]">
              <CalendarDays size={14} className="text-[#787774]" />
              <input
  type="date"
  value={selectedDate || ""}
  max={today}
  onChange={(e) => {
    const date = e.target.value;

    if (date && date !== selectedDate) {
      console.log("Date changed:", date);
      onDateChange(date);
    }
  }}
  className="cursor-pointer bg-transparent outline-none"
/>
            </label>

            <button
              onClick={() => shiftDate(1)}
              disabled={!selectedDate || selectedDate >= today}
              aria-label="Next day"
              className={iconButton}
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <button onClick={onClose} aria-label="Close" className={iconButton}>
            <X size={18} />
          </button>
        </div>

        {/* Page title */}
        <div className="px-5 pb-4 pt-3 sm:px-12">
          <h2 className="text-3xl font-bold tracking-tight">
            {isToday ? "Today's follow-ups" : "Follow-ups"}
          </h2>
          <p className="mt-1 text-sm text-[#787774]">
            {loading
              ? "Loading follow-ups..."
              : `${followups.length} follow-up${
                  followups.length !== 1 ? "s" : ""
                } scheduled for ${isToday ? "today" : formatDate(selectedDate)}`}
          </p>
        </div>

        {/* Database view */}
        <div className="flex-1 overflow-y-auto px-5 pb-6 sm:px-12">
          {loading ? (
            <div className="flex justify-center border-t border-[#e9e9e7] py-16 text-[#9b9a97]">
              <Loader2 size={22} className="animate-spin" />
            </div>
          ) : followups.length === 0 ? (
            <div className="border-t border-[#e9e9e7] py-16 text-center">
              <p className="text-sm font-medium">No follow-ups found</p>
              <p className="mt-1 text-sm text-[#9b9a97]">
                Pick another date to see its follow-ups.
              </p>
            </div>
          ) : (
            <>
              <div
                className={`hidden border-y border-[#e9e9e7] py-2 text-xs text-[#787774] ${COLUMNS}`}
              >
                {HEADINGS.map(([Icon, label]) => (
                  <span key={label} className="flex items-center gap-1.5">
                    <Icon size={13} />
                    {label}
                  </span>
                ))}
              </div>

              {followups.map((followup) => (
                <div
                  key={followup._id}
                  className="border-b border-[#e9e9e7] py-2.5 text-sm hover:bg-[#f7f7f5]"
                >
                  <div
                    className={`flex flex-wrap items-center gap-x-4 gap-y-1 ${COLUMNS}`}
                  >
                    <span className="w-full break-words font-medium md:w-auto">
                      {followup.name}
                    </span>

                    <span>
                      {followup.followUpStatus && (
                        <span
                          className={`inline-block rounded px-1.5 py-0.5 text-xs ${tagColor(
                            followup.followUpStatus
                          )}`}
                        >
                          {followup.followUpStatus}
                        </span>
                      )}
                    </span>

                    <span className="break-words tabular-nums">
                      {followup.phone || (
                        <span className="text-[#9b9a97]">No phone</span>
                      )}
                    </span>

                    <span className="break-words">
                      {followup.course || (
                        <span className="text-[#9b9a97]">No course</span>
                      )}
                    </span>

                    <span className="tabular-nums">
                      {followup.followUpTime || (
                        <span className="text-[#9b9a97]">Not set</span>
                      )}
                    </span>
                  </div>

                  {/* Comment as a Notion callout */}
                  {followup.comment && (
                    <div className="mt-2 flex gap-2 rounded-md bg-[#f1f1ef] px-3 py-2 text-xs leading-relaxed">
                      <span aria-hidden="true">💬</span>
                      <p className="min-w-0 whitespace-pre-wrap break-words">
                        {followup.comment}
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#e9e9e7] px-5 py-3 sm:px-12">
          <span className="text-xs text-[#9b9a97]">
            {formatDate(selectedDate)}
          </span>

          <button
            onClick={onClose}
            className="flex items-center gap-1.5 rounded-md bg-[#2383e2] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#1b6ec2]"
          >
            Continue to CRM <ArrowRight size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}