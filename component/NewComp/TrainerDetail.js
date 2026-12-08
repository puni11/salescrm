"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Clock,
  Clock2,
  CalendarDays,
  CalendarCheck,
  BookOpen,
  Users,
  Wrench,
  Activity,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Loader2,
  Search,
  BriefcaseBusiness,
  Check,
} from "lucide-react";

/* ---------- helpers ---------- */

const formatDate = (date) => {
  if (!date) return "—";
  return new Date(`${String(date).slice(0, 10)}T00:00:00`).toLocaleDateString(
    "en-IN",
    { day: "numeric", month: "short", year: "numeric" }
  );
};

function todaySessionsCount(data) {
  return (
    (data.currentSessions?.length || 0) +
    (data.upcomingSessions?.filter((s) => s.isUpcomingToday).length || 0)
  );
}

// ongoing | upcoming | completed
const sessionState = (session) => {
  const status = String(session?.status || "").toLowerCase();
  if (session?.isBusyNow || status === "ongoing" || status === "active") {
    return "ongoing";
  }
  if (status === "completed") return "completed";
  return "upcoming";
};

const sessionStart = (session) =>
  String(session?.startDate || session?.date || "");

const sessionToolId = (session) =>
  String(session?.tool?._id || session?.toolId || "");

/**
 * Keep only batches that have an ongoing or upcoming (scheduled) session.
 * Completed sessions are dropped, batches with nothing live/scheduled are hidden.
 */
function prepareBatches(batches = []) {
  return batches
    .map((batch) => {
      const sessions = (batch.sessions || [])
        .map((s) => ({ ...s, _state: sessionState(s) }))
        .filter((s) => s._state !== "completed")
        .sort((a, b) => sessionStart(a).localeCompare(sessionStart(b)));

      const ongoing = sessions.filter((s) => s._state === "ongoing");
      const upcoming = sessions.filter((s) => s._state === "upcoming");

      const isLive = Boolean(batch.isCurrentlyTeaching) || ongoing.length > 0;
      const hasUpcoming =
        upcoming.length > 0 ||
        (sessions.length === 0 &&
          (batch.upcomingSessionCount > 0 || batch.activeSessionCount > 0));

      return {
        ...batch,
        _sessions: sessions,
        _ongoing: ongoing,
        _upcoming: upcoming,
        _isLive: isLive,
        _keep: isLive || hasUpcoming,
      };
    })
    .filter((batch) => batch._keep)
    // ongoing batches first
    .sort((a, b) => Number(b._isLive) - Number(a._isLive));
}

/* ---------- design tokens / small building blocks ---------- */

const hoverBg = "hover:bg-[rgba(55,53,47,0.06)]";

const TAG = {
  gray: "bg-[#E3E2E0] text-[#32302C]",
  green: "bg-[#DBEDDB] text-[#1C3829]",
  blue: "bg-[#D3E5EF] text-[#183347]",
  red: "bg-[#FFE2DD] text-[#5D1715]",
  orange: "bg-[#FDECC8] text-[#402C1B]",
  purple: "bg-[#E8DEEE] text-[#412454]",
};

function Pill({ color = "gray", className = "", children }) {
  return (
    <span
      className={`inline-flex max-w-full items-center truncate rounded-[3px] px-1.5 py-0.5 text-[12px] leading-5 ${
        className || TAG[color]
      }`}
    >
      {children}
    </span>
  );
}

function SectionTitle({ children, count }) {
  return (
    <div className="mb-2 flex items-center gap-2">
      <h2 className="text-base font-semibold text-[#37352F]">{children}</h2>
      {count !== undefined && (
        <span className="rounded-[3px] bg-[rgba(55,53,47,0.08)] px-1 text-xs text-[#787774]">
          {count}
        </span>
      )}
    </div>
  );
}

function IconButton({ onClick, label, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`inline-flex items-center gap-1.5 rounded-[4px] px-2 py-1 text-sm text-[#787774] transition-colors ${hoverBg} focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2383E2]`}
    >
      {children}
    </button>
  );
}

function TabButton({ label, count, selected, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`-mb-px flex items-center gap-1.5 border-b-2 px-2 pb-2 pt-1 text-sm capitalize transition-colors ${
        selected
          ? "border-[#37352F] font-medium text-[#37352F]"
          : "border-transparent text-[#787774] hover:text-[#37352F]"
      }`}
    >
      {label}
      {count !== undefined && (
        <span className="rounded-[3px] bg-[rgba(55,53,47,0.08)] px-1 text-xs text-[#787774]">
          {count}
        </span>
      )}
    </button>
  );
}

function Stat({ label, value, icon: Icon }) {
  return (
    <div className="px-4 py-3 first:pl-0">
      <div className="flex items-center gap-1.5 text-[13px] text-[#787774]">
        {Icon && <Icon className="h-3.5 w-3.5 text-[#9B9A97]" />}
        {label}
      </div>
      <p className="mt-1 text-2xl font-semibold text-[#37352F]">{value ?? 0}</p>
    </div>
  );
}

function StatRow({ children, cols = "sm:grid-cols-4" }) {
  return (
    <div
      className={`grid grid-cols-2 divide-[#E9E9E7] border-y border-[#E9E9E7] sm:divide-x ${cols}`}
    >
      {children}
    </div>
  );
}

function EmptyState({ message }) {
  return (
    <div className="flex items-center gap-3 rounded-[4px] bg-[#F7F6F3] px-4 py-3 text-sm text-[#787774]">
      <CalendarDays className="h-4 w-4 shrink-0 text-[#9B9A97]" />
      {message}
    </div>
  );
}

/** Session summary slot (same look as BatchManager). */
function SessionBlock({ label, dotClass, session, dateLabel, date }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-xs text-[#787774]">
        <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
        {label}
      </div>

      {session ? (
        <>
          <p className="mt-1 truncate text-sm font-medium text-[#37352F]">
            {session.tool?.shortName ||
              session.tool?.name ||
              session.toolName ||
              "Untitled topic"}
          </p>
          {session.timeRange && (
            <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-[#787774]">
              <Clock2 size={12} className="shrink-0 text-[#B8B7B2]" />
              {session.timeRange}
            </p>
          )}
          {date && (
            <p className="mt-0.5 text-xs text-[#9B9A97]">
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

function ToolChip({ name, state }) {
  const styles = {
    ongoing: "bg-[#DBEDDB] text-[#1C3829]",
    upcoming: "bg-[#37352F] text-white",
    notScheduled: "bg-[rgba(55,53,47,0.08)] text-[#787774]",
  };
  const titles = {
    ongoing: "Ongoing",
    upcoming: "Upcoming",
    notScheduled: "Not scheduled",
  };

  return (
    <span
      title={titles[state]}
      className={`inline-flex items-center gap-1 rounded-[3px] px-1.5 py-0.5 text-[12px] leading-5 ${styles[state]}`}
    >
      {state === "ongoing" && (
        <span className="h-1.5 w-1.5 rounded-full bg-[#2F9E5B]" />
      )}
      {state === "upcoming" && <Check size={11} />}
      {name}
    </span>
  );
}

/* ---------- sessions (overview / occupancy) ---------- */

function SessionRow({ session }) {
  const state = sessionState(session);
  const status =
    state === "ongoing"
      ? { color: "red", label: "Currently Teaching" }
      : session.isUpcomingToday
      ? { color: "blue", label: "Upcoming Today" }
      : { color: "gray", label: "Upcoming" };

  return (
    <div
      className={`group -mx-2 rounded-[4px] px-2 py-3 transition-colors ${hoverBg}`}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <BookOpen className="h-4 w-4 text-[#9B9A97]" />
        <span className="text-[15px] font-semibold text-[#37352F]">
          {session.batch?.name || "Batch"}
        </span>
        <Pill color={status.color}>{status.label}</Pill>
        {session.isWeekendBatch && <Pill color="purple">Weekend</Pill>}
      </div>

      <p className="mt-1 pl-[22px] text-sm text-[#787774]">
        {session.batch?.course?.name || "Course"}
      </p>

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 pl-[22px] text-xs text-[#787774]">
        <span className="flex items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5 text-[#9B9A97]" />
          {formatDate(session.date)}
          {session.endDate &&
            session.endDate !== session.date &&
            ` – ${formatDate(session.endDate)}`}
        </span>
        <span className="flex items-center gap-1.5">
          <Clock2 className="h-3.5 w-3.5 text-[#9B9A97]" />
          {session.timeRange}
        </span>
        <span className="flex items-center gap-1.5">
          <Wrench className="h-3.5 w-3.5 text-[#9B9A97]" />
          {session.tool?.name || "Tool"}
        </span>
        <span className="flex items-center gap-1.5">
          <Activity className="h-3.5 w-3.5 text-[#9B9A97]" />
          {session.durationFormatted}
        </span>
      </div>

      {state === "ongoing" && session.endingTimeFormatted && (
        <div className="ml-[22px] mt-2 rounded-[4px] bg-[#FDEBEC] px-3 py-2 text-sm text-[#37352F]">
          Busy until {session.endingTimeFormatted}
          {session.remainingBusyFormatted && (
            <span className="text-[#787774]">
              {" "}
              · {session.remainingBusyFormatted} remaining
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function SessionList({ items }) {
  return (
    <div className="divide-y divide-[#E9E9E7]">
      {items.map((session, index) => (
        <SessionRow key={session._id || index} session={session} />
      ))}
    </div>
  );
}

/* ---------- workload ---------- */

function WorkloadMetric({ label, value, description, icon: Icon }) {
  return (
    <div className="rounded-[5px] border border-[#E9E9E7] bg-white p-3">
      <div className="flex items-center gap-2 text-xs text-[#787774]">
        {Icon && <Icon className="h-3.5 w-3.5 text-[#9B9A97]" />}
        {label}
      </div>
      <p className="mt-2 text-xl font-semibold text-[#37352F]">
        {value || "0m"}
      </p>
      {description && (
        <p className="mt-1 text-xs text-[#9B9A97]">{description}</p>
      )}
    </div>
  );
}

function ProgressRow({ label, percentage, color }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-xs">
        <span className="text-[#787774]">{label}</span>
        <span className="font-medium text-[#37352F]">
          {Math.round(percentage)}%
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[#F1F1EF]">
        <div
          className={`h-full rounded-full ${color}`}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}

function WorkloadCard({ title, data, icon: Icon }) {
  const weekday = data?.weekday || {};
  const weekend = data?.weekend || {};
  const total = data?.totalMinutes || 0;
  const pct = (m) => (total ? ((m || 0) / total) * 100 : 0);

  return (
    <div className="rounded-[6px] border border-[#E9E9E7] bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Icon className="h-4 w-4 text-[#787774]" />
            <h3 className="font-semibold text-[#37352F]">{title}</h3>
          </div>
          <p className="mt-1 text-xs text-[#9B9A97]">
            {formatDate(data?.period?.startDate)} –{" "}
            {formatDate(data?.period?.endDate)}
          </p>
        </div>
        <Pill color="green">Scheduled</Pill>
      </div>

      <div className="mt-5">
        <p className="text-xs text-[#787774]">Total scheduled workload</p>
        <p className="mt-1 text-3xl font-semibold text-[#37352F]">
          {data?.totalHours || "0m"}
        </p>
        <p className="mt-1 text-xs text-[#9B9A97]">
          {data?.totalScheduledSessions || 0} scheduled sessions ·{" "}
          {data?.totalTeachingDays || 0} teaching days
        </p>
      </div>

      <div className="my-4 border-t border-[#E9E9E7]" />

      <div className="grid grid-cols-2 gap-3">
        <WorkloadMetric
          label="Monday – Friday"
          value={weekday.totalHours}
          description={`${weekday.sessions || 0} sessions · ${
            weekday.teachingDays || 0
          } days`}
          icon={BriefcaseBusiness}
        />
        <WorkloadMetric
          label="Saturday – Sunday"
          value={weekend.totalHours}
          description={`${weekend.sessions || 0} sessions · ${
            weekend.teachingDays || 0
          } days`}
          icon={CalendarDays}
        />
      </div>

      <div className="mt-5 space-y-3">
        <ProgressRow
          label="Weekday workload"
          percentage={pct(weekday.totalMinutes)}
          color="bg-[#529CCA]"
        />
        <ProgressRow
          label="Weekend workload"
          percentage={pct(weekend.totalMinutes)}
          color="bg-[#A78BCA]"
        />
      </div>
    </div>
  );
}

function DailyWorkload({ items = [] }) {
  if (!items.length) {
    return <EmptyState message="No scheduled workload for this period." />;
  }

  return (
    <div className="overflow-hidden rounded-[5px] border border-[#E9E9E7]">
      <div className="grid grid-cols-[1.2fr_1fr_1fr_0.8fr] gap-2 bg-[#FAFAF9] px-3 py-2 text-xs font-medium text-[#787774]">
        <span>Date</span>
        <span>Day</span>
        <span>Batch type</span>
        <span className="text-right">Hours</span>
      </div>

      <div className="max-h-[360px] divide-y divide-[#E9E9E7] overflow-y-auto">
        {items.map((item) => (
          <div
            key={item.date}
            className="grid grid-cols-[1.2fr_1fr_1fr_0.8fr] items-center gap-2 px-3 py-3 text-sm"
          >
            <span className="font-medium text-[#37352F]">
              {formatDate(item.date)}
            </span>
            <span className="text-[#787774]">{item.day}</span>
            <span>
              <Pill color={item.type === "weekend" ? "purple" : "green"}>
                {item.type === "weekend" ? "Weekend" : "Weekday"}
              </Pill>
            </span>
            <span className="text-right font-medium text-[#37352F]">
              {item.totalHours}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function WorkloadSection({ workload }) {
  const [period, setPeriod] = useState("weekly");

  if (!workload) {
    return (
      <EmptyState message="Workload information is not available. Please check the trainer API." />
    );
  }

  const selectedData = period === "weekly" ? workload.weekly : workload.monthly;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <SectionTitle>Scheduled workload</SectionTitle>
          <p className="-mt-1 text-xs text-[#9B9A97]">
            Planned teaching hours, based on batch schedules
          </p>
        </div>

        <div className="inline-flex h-8 items-center rounded-[5px] border border-[#E3E2E0] bg-white p-0.5">
          {["weekly", "monthly"].map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setPeriod(value)}
              aria-pressed={period === value}
              className={`inline-flex h-7 items-center rounded-[3px] px-2.5 text-xs capitalize transition-colors ${
                period === value
                  ? "bg-[#F1F1EF] font-medium text-[#37352F]"
                  : "text-[#787774] hover:bg-[#F7F6F3]"
              }`}
            >
              {value}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <WorkloadCard
          title="Weekly workload"
          data={workload.weekly}
          icon={CalendarDays}
        />
        <WorkloadCard
          title="Monthly workload"
          data={workload.monthly}
          icon={CalendarCheck}
        />
      </div>

      <div className="rounded-[6px] border border-[#E9E9E7] bg-white p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-[#37352F]">
              {period === "weekly"
                ? "Weekly daily breakdown"
                : "Monthly daily breakdown"}
            </h3>
            <p className="mt-1 text-xs text-[#9B9A97]">
              Scheduled hours for each applicable teaching day
            </p>
          </div>
          <Pill>{selectedData?.dailyBreakdown?.length || 0} days</Pill>
        </div>

        <DailyWorkload items={selectedData?.dailyBreakdown || []} />
      </div>

      <p className="text-xs text-[#9B9A97]">
        Workload is calculated from scheduled batch timings. Overlapping
        sessions are counted only once per day. Weekend batches count Saturday
        and Sunday; normal batches count Monday to Friday.
      </p>
    </section>
  );
}

/* ---------- batches tab (current + upcoming only) ---------- */

function BatchRow({ batch }) {
  const timing =
    (batch.startingTimeFormatted || batch.startingTime) &&
    (batch.endingTimeFormatted || batch.endingTime)
      ? `${batch.startingTimeFormatted || batch.startingTime} – ${
          batch.endingTimeFormatted || batch.endingTime
        }`
      : "Time not set";

  const ongoingSession = batch._ongoing[0] || null;
  const upcomingSession = batch._upcoming[0] || null;

  // Tool chips: ongoing / upcoming / not scheduled
  const ongoingToolIds = new Set(batch._ongoing.map(sessionToolId));
  const upcomingToolIds = new Set(batch._upcoming.map(sessionToolId));
  const toolChips = (batch.trainerTools || [])
    .map((item) => {
      const id = String(item.toolId || item.tool?._id || "");
      const state = ongoingToolIds.has(id)
        ? "ongoing"
        : upcomingToolIds.has(id)
        ? "upcoming"
        : "notScheduled";
      return {
        key: id || item.tool?.name,
        name: item.tool?.shortName || item.tool?.name || "Tool",
        state,
        order: { ongoing: 0, upcoming: 1, notScheduled: 2 }[state],
      };
    })
    .sort((a, b) => a.order - b.order);

  return (
    <div className="group border-b border-[#E9E9E7] px-2 py-4 transition-colors hover:bg-[rgba(55,53,47,0.025)]">
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(2,minmax(0,1fr))_auto]">
        {/* Identity */}
        <div className="min-w-0 sm:col-span-2 lg:col-span-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="block truncate text-[15px] font-semibold text-[#37352F]">
              {batch.name}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <Pill color="blue">Course - {batch.course?.name || "Course"}</Pill>
              {batch.isWeekEndBatch ? (
                <Pill color="purple">Weekend</Pill>
              ) : (
                <Pill color="gray">Weekday</Pill>
              )}
            </div>
          </div>

          <div className="mt-2.5 space-y-1 text-xs text-[#787774]">
            <p className="flex items-center gap-1.5">
              <Clock2 size={12} className="text-[#9B9A97]" />
              {timing}
            </p>
            <p className="flex items-center gap-1.5">
              <CalendarDays size={12} className="text-[#9B9A97]" />
              {batch.isWeekEndBatch ? "Saturday & Sunday" : "Monday – Friday"}
            </p>
          </div>
        </div>

        {/* Ongoing */}
        <SessionBlock
          label="Ongoing"
          dotClass="bg-[#2F9E5B]"
          session={ongoingSession}
          dateLabel="Ends"
          date={ongoingSession?.endDate || ongoingSession?.date}
        />

        {/* Upcoming */}
        <SessionBlock
          label="Upcoming"
          dotClass="bg-[#37352F]"
          session={upcomingSession}
          dateLabel="Starts"
          date={upcomingSession ? sessionStart(upcomingSession) : null}
        />

        {/* Status */}
        <div className="flex items-start justify-between gap-2 sm:col-span-2 lg:col-span-1 lg:flex-col lg:items-end">
          {batch._isLive ? (
            <Pill color="green">Teaching now</Pill>
          ) : (
            <Pill color="blue">Upcoming</Pill>
          )}
        </div>
      </div>

      {/* Tools */}
      {toolChips.length > 0 && (
        <div className="mt-3.5 border-t border-[#F0F0EE] pt-2.5">
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-[#9B9A97]">
            <Wrench size={12} />
            My tools
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {toolChips.map((chip) => (
              <ToolChip key={chip.key} name={chip.name} state={chip.state} />
            ))}
          </div>
        </div>
      )}

      {/* Scheduled sessions */}
      {batch._sessions.length > 0 && (
        <div className="mt-3.5 border-t border-[#F0F0EE] pt-2.5">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-[#9B9A97]">
            <CalendarDays size={12} />
            Session schedule
          </div>
          <div className="space-y-2">
            {batch._sessions.map((item, index) => (
              <div
                key={item._id || index}
                className="flex flex-col gap-1 rounded-[4px] bg-[rgba(55,53,47,0.035)] px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#37352F]">
                    {item.tool?.shortName ||
                      item.tool?.name ||
                      item.toolName ||
                      "Tool"}
                  </p>
                  <p className="text-xs text-[#9B9A97]">
                    {formatDate(sessionStart(item))}
                    {item.endDate && item.endDate !== sessionStart(item)
                      ? ` – ${formatDate(item.endDate)}`
                      : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-xs text-[#787774]">
                  <span>{item.timeRange || timing}</span>
                  <Pill color={item._state === "ongoing" ? "green" : "blue"}>
                    {item._state === "ongoing" ? "ongoing" : "scheduled"}
                  </Pill>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function BatchesTab({ batches }) {
  const [stateFilter, setStateFilter] = useState("all"); // all | ongoing | upcoming
  const [weekendFilter, setWeekendFilter] = useState("all"); // all | weekend | weekday
  const [search, setSearch] = useState("");

  const liveBatches = useMemo(() => prepareBatches(batches), [batches]);

  const counts = useMemo(
    () => ({
      all: liveBatches.length,
      ongoing: liveBatches.filter((b) => b._isLive).length,
      upcoming: liveBatches.filter((b) => !b._isLive).length,
      weekend: liveBatches.filter((b) => b.isWeekEndBatch).length,
      weekday: liveBatches.filter((b) => !b.isWeekEndBatch).length,
    }),
    [liveBatches]
  );

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return liveBatches.filter((batch) => {
      const matchesSearch =
        !query ||
        batch.name?.toLowerCase().includes(query) ||
        batch.course?.name?.toLowerCase().includes(query);
      const matchesState =
        stateFilter === "all" ||
        (stateFilter === "ongoing" ? batch._isLive : !batch._isLive);
      const matchesWeekend =
        weekendFilter === "all" ||
        (weekendFilter === "weekend"
          ? batch.isWeekEndBatch
          : !batch.isWeekEndBatch);
      return matchesSearch && matchesState && matchesWeekend;
    });
  }, [liveBatches, search, stateFilter, weekendFilter]);

  const isFiltered =
    search || stateFilter !== "all" || weekendFilter !== "all";

  return (
    <section>
      {/* Tabs + toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E9E9E7]">
        <div className="flex flex-wrap items-center gap-1">
          <TabButton
            label="All"
            count={counts.all}
            selected={stateFilter === "all"}
            onClick={() => setStateFilter("all")}
          />
          <TabButton
            label="Ongoing"
            count={counts.ongoing}
            selected={stateFilter === "ongoing"}
            onClick={() => setStateFilter("ongoing")}
          />
          <TabButton
            label="Upcoming"
            count={counts.upcoming}
            selected={stateFilter === "upcoming"}
            onClick={() => setStateFilter("upcoming")}
          />

          <span
            className="mx-1.5 -mb-px h-4 w-px self-center bg-[#E3E2E0]"
            aria-hidden="true"
          />

          {[
            ["weekend", "Weekend", counts.weekend],
            ["weekday", "Weekday", counts.weekday],
          ].map(([key, label, count]) => {
            const selected = weekendFilter === key;
            return (
              <TabButton
                key={key}
                label={label}
                count={count}
                selected={selected}
                onClick={() => setWeekendFilter(selected ? "all" : key)}
              />
            );
          })}
        </div>

        <div className="relative pb-1.5">
          <Search
            size={14}
            className="pointer-events-none absolute left-2 top-[14px] -translate-y-1/2 text-[#9B9A97]"
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search"
            className="h-7 w-32 rounded-[4px] bg-transparent pl-7 pr-2 text-sm outline-none transition-all placeholder:text-[#9B9A97] hover:bg-[rgba(55,53,47,0.06)] focus:w-52 focus:bg-white focus:ring-2 focus:ring-[#2383E2]/40"
          />
        </div>
      </div>

      {/* List */}
      {visible.length === 0 ? (
        <div className="py-14 text-center">
          <p className="text-sm text-[#787774]">
            {isFiltered
              ? "No matching batches found."
              : "No ongoing or upcoming batches for this trainer."}
          </p>
          {!isFiltered && (
            <p className="mt-1 text-xs text-[#9B9A97]">
              Batches appear here when a session is scheduled or in progress.
            </p>
          )}
        </div>
      ) : (
        <div>
          {visible.map((batch) => (
            <BatchRow key={batch._id} batch={batch} />
          ))}
        </div>
      )}

      {visible.length > 0 && (
        <p className="mt-3 px-2 text-xs text-[#9B9A97]">
          Showing {visible.length} of {liveBatches.length} ongoing and upcoming
          batches
        </p>
      )}
    </section>
  );
}

/* ---------- main component ---------- */

const TABS = ["overview", "batches", "occupancy", "attendance"];

export default function TrainerDetail({ trainerId, onBack }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("overview");

  const fetchTrainer = async () => {
    try {
      setLoading(true);
      setError("");

      const response = await fetch(`/api/trainers/${trainerId}`, {
        cache: "no-store",
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to fetch trainer");
      }
      setData(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (trainerId) fetchTrainer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trainerId]);

  // Number of ongoing + upcoming batches (shown on the tab)
  const liveBatchCount = useMemo(
    () => prepareBatches(data?.batches || []).length,
    [data]
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-[#9B9A97]">
        <Loader2 size={16} className="animate-spin" /> Loading trainer
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-[4px] bg-[#FDEBEC] p-4 text-sm text-[#37352F]">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 text-[#E03E3E]" />
          <div>
            <p className="font-medium">{error}</p>
            <button
              type="button"
              onClick={fetchTrainer}
              className="mt-3 rounded-[4px] border border-[#E3E2E0] bg-white px-3 py-1 text-sm transition-colors hover:bg-[rgba(55,53,47,0.06)]"
            >
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const trainer = data.trainer;
  const stats = data.stats || {};
  const occupancy = data.occupancy || {};
  const workload = data.workload || null;

  const tabCounts = { batches: liveBatchCount };

  return (
    <div className="w-full space-y-6 text-[#37352F]">
      {/* Top bar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1 text-sm text-[#787774]">
          {onBack && (
            <IconButton onClick={onBack} label="Back">
              <ArrowLeft className="h-4 w-4" />
            </IconButton>
          )}
          <span>Trainers</span>
          <span className="text-[#9B9A97]">/</span>
          <span className="text-[#37352F]">{trainer?.name}</span>
        </div>

        <IconButton onClick={fetchTrainer} label="Refresh">
          <RefreshCw className="h-4 w-4" />
          Refresh
        </IconButton>
      </div>

      {/* Title */}
      <div>
        <h2 className="text-[24px] font-bold leading-tight tracking-[-0.01em] sm:text-[32px]">
          {trainer?.name}
        </h2>
        <p className="mt-1 text-[15px] text-[#787774]">
          Trainer details and teaching schedule.
        </p>
      </div>

      {/* Occupancy callout */}
      <div
        className={`flex gap-3 rounded-[4px] p-4 ${
          occupancy.isOccupied ? "bg-[#FDEBEC]" : "bg-[#EDF3EC]"
        }`}
      >
        {occupancy.isOccupied ? (
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#E03E3E]" />
        ) : (
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#448361]" />
        )}

        <div className="text-sm">
          <p className="font-medium">
            {occupancy.isOccupied
              ? "Trainer is currently busy"
              : "Trainer is currently available"}
          </p>

          {occupancy.isOccupied && (
            <p className="mt-0.5 text-[#787774]">
              Busy from {occupancy.busyFrom || "—"} until{" "}
              {occupancy.busyUntil || "—"}
            </p>
          )}

          {!occupancy.isOccupied && occupancy.upcomingSessions?.length > 0 && (
            <p className="mt-0.5 text-[#787774]">
              Next session:{" "}
              {occupancy.upcomingSessions[0].startingTimeFormatted} –{" "}
              {occupancy.upcomingSessions[0].endingTimeFormatted}
            </p>
          )}

          <p className="mt-1 text-xs text-[#9B9A97]">
            {data.currentTime} · {data.today}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="overflow-x-auto border-b border-[#E9E9E7]">
        <div className="flex min-w-max items-center gap-1">
          {TABS.map((tab) => (
            <TabButton
              key={tab}
              label={tab}
              count={tabCounts[tab]}
              selected={activeTab === tab}
              onClick={() => setActiveTab(tab)}
            />
          ))}
        </div>
      </div>

      {/* Overview */}
      {activeTab === "overview" && (
        <div className="space-y-8">
          <div>
            <StatRow cols="sm:grid-cols-5">
              <Stat
                label="Teaching today"
                value={stats.todayTeachingTime || "0m"}
                icon={Clock}
              />
              <Stat
                label="Total batches"
                value={stats.totalBatches}
                icon={BookOpen}
              />
              <Stat
                label="Active batches"
                value={stats.activeBatches}
                icon={Activity}
              />
              <Stat
                label="Upcoming batches"
                value={stats.upcomingBatches}
                icon={CalendarDays}
              />
              <Stat
                label="Today's sessions"
                value={todaySessionsCount(data)}
                icon={Users}
              />
            </StatRow>
            <p className="mt-2 text-xs text-[#9B9A97]">
              Teaching time counts overlapping sessions only once.
            </p>
          </div>

          <WorkloadSection workload={workload} />

          <section>
            <SectionTitle>Currently teaching</SectionTitle>
            {data.currentSessions?.length ? (
              <SessionList items={data.currentSessions} />
            ) : (
              <EmptyState message="No session currently in progress" />
            )}
          </section>

          <section>
            <SectionTitle>Upcoming sessions</SectionTitle>
            {data.upcomingSessions?.length ? (
              <SessionList items={data.upcomingSessions.slice(0, 5)} />
            ) : (
              <EmptyState message="No upcoming sessions" />
            )}
          </section>

          <section>
            <SectionTitle>Trainer tools</SectionTitle>
            <div className="flex flex-wrap gap-1.5">
              {(data.tools || []).length ? (
                data.tools.map((item) => (
                  <Pill key={item.toolId} color="blue">
                    {item.tool?.name}
                  </Pill>
                ))
              ) : (
                <span className="text-xs text-[#C7C6C3]">No tools</span>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Batches: only ongoing + upcoming (scheduled) batches */}
      {activeTab === "batches" && <BatchesTab batches={data.batches || []} />}

      {/* Occupancy */}
      {activeTab === "occupancy" && (
        <div className="space-y-8">
          <StatRow cols="sm:grid-cols-4">
            <Stat
              label="Current sessions"
              value={occupancy.totalActiveSessions}
              icon={Activity}
            />
            <Stat
              label="Upcoming sessions"
              value={occupancy.totalUpcomingSessions}
              icon={CalendarDays}
            />
            <Stat
              label="Teaching today"
              value={stats.todayTeachingTime}
              icon={Clock}
            />
            <Stat
              label="Assigned tools"
              value={stats.totalTools}
              icon={Wrench}
            />
          </StatRow>

          <WorkloadSection workload={workload} />

          <section>
            <SectionTitle>Current occupancy</SectionTitle>
            {occupancy.currentSessions?.length ? (
              <SessionList items={occupancy.currentSessions} />
            ) : (
              <EmptyState message="Trainer is available right now" />
            )}
          </section>

          <section>
            <SectionTitle>Upcoming schedule</SectionTitle>
            {occupancy.upcomingSessions?.length ? (
              <SessionList items={occupancy.upcomingSessions} />
            ) : (
              <EmptyState message="No upcoming sessions" />
            )}
          </section>
        </div>
      )}

      {/* Attendance */}
      {activeTab === "attendance" && (
        <EmptyState message="Attendance module can be connected here" />
      )}
    </div>
  );
}