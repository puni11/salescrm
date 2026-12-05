
"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Clock,
  CalendarDays,
  BookOpen,
  Users,
  Wrench,
  Activity,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Loader2,
  TrendingUp,
  BriefcaseBusiness,
  CalendarCheck,
} from "lucide-react";

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

const formatDate = (date) => {
  if (!date) return "—";

  return new Date(
    `${String(date).slice(0, 10)}T00:00:00`
  ).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

function todaySessionsCount(data) {
  return (
    (data.currentSessions?.length || 0) +
    (data.upcomingSessions?.filter(
      (session) => session.isUpcomingToday
    ).length || 0)
  );
}

function formatHours(minutes = 0) {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  if (hours && remainingMinutes) {
    return `${hours}h ${remainingMinutes}m`;
  }

  if (hours) return `${hours}h`;

  return `${remainingMinutes}m`;
}

// --------------------------------------------------
// DESIGN TOKENS
// --------------------------------------------------

const TAG = {
  gray: "bg-[#e3e2e0] text-[#32302c]",
  green: "bg-[#dbeddb] text-[#1c3829]",
  blue: "bg-[#d3e5ef] text-[#183347]",
  red: "bg-[#ffe2dd] text-[#5d1715]",
  orange: "bg-[#fdecc8] text-[#6e4b15]",
};

function Tag({ color = "gray", children }) {
  return (
    <span
      className={`inline-flex items-center rounded-[3px] px-1.5 py-0.5 text-[13px] leading-[1.3] ${TAG[color]}`}
    >
      {children}
    </span>
  );
}

function SectionTitle({ children, count }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <h2 className="text-base font-semibold text-[#37352f]">
        {children}
      </h2>

      {count !== undefined && (
        <span className="text-sm text-[#9b9a97]">
          {count}
        </span>
      )}
    </div>
  );
}

function IconButton({ onClick, label, children }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      className="inline-flex items-center gap-1.5 rounded-[4px] px-2 py-1 text-sm text-[#787774] transition-colors hover:bg-[rgba(55,53,47,0.06)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2383e2]"
    >
      {children}
    </button>
  );
}

function Stat({ label, value, icon: Icon }) {
  return (
    <div className="px-4 py-3 first:pl-0">
      <div className="flex items-center gap-1.5 text-[13px] text-[#787774]">
        {Icon && <Icon className="h-3.5 w-3.5" />}
        {label}
      </div>

      <p className="mt-1 text-2xl font-semibold text-[#37352f]">
        {value ?? 0}
      </p>
    </div>
  );
}

function StatRow({ children, cols = "sm:grid-cols-4" }) {
  return (
    <div
      className={`grid grid-cols-2 divide-[rgba(55,53,47,0.09)] border-y border-[rgba(55,53,47,0.09)] sm:divide-x ${cols}`}
    >
      {children}
    </div>
  );
}

// --------------------------------------------------
// WORKLOAD COMPONENTS
// --------------------------------------------------

function WorkloadMetric({
  label,
  value,
  description,
  icon: Icon,
}) {
  return (
    <div className="rounded-[5px] border border-[rgba(55,53,47,0.09)] bg-white p-3">
      <div className="flex items-center gap-2 text-xs text-[#787774]">
        {Icon && <Icon className="h-3.5 w-3.5" />}
        {label}
      </div>

      <p className="mt-2 text-xl font-semibold text-[#37352f]">
        {value || "0m"}
      </p>

      {description && (
        <p className="mt-1 text-xs text-[#9b9a97]">
          {description}
        </p>
      )}
    </div>
  );
}

function WorkloadProgress({ weekday, weekend, total }) {
  const weekdayMinutes = weekday?.totalMinutes || 0;
  const weekendMinutes = weekend?.totalMinutes || 0;
  const totalMinutes = total || 0;

  const weekdayPercentage = totalMinutes
    ? (weekdayMinutes / totalMinutes) * 100
    : 0;

  const weekendPercentage = totalMinutes
    ? (weekendMinutes / totalMinutes) * 100
    : 0;

  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="text-[#787774]">
            Weekday workload
          </span>

          <span className="font-medium text-[#37352f]">
            {Math.round(weekdayPercentage)}%
          </span>
        </div>

        <div className="h-2 overflow-hidden rounded-full bg-[#f1f1ef]">
          <div
            className="h-full rounded-full bg-[#529cca]"
            style={{
              width: `${weekdayPercentage}%`,
            }}
          />
        </div>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="text-[#787774]">
            Weekend workload
          </span>

          <span className="font-medium text-[#37352f]">
            {Math.round(weekendPercentage)}%
          </span>
        </div>

        <div className="h-2 overflow-hidden rounded-full bg-[#f1f1ef]">
          <div
            className="h-full rounded-full bg-[#a78bca]"
            style={{
              width: `${weekendPercentage}%`,
            }}
          />
        </div>
      </div>
    </div>
  );
}

function WorkloadCard({
  title,
  data,
  icon: Icon,
}) {
  const weekday = data?.weekday || {};
  const weekend = data?.weekend || {};

  return (
    <div className="rounded-[6px] border border-[rgba(55,53,47,0.09)] bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Icon className="h-4 w-4 text-[#787774]" />

            <h3 className="font-semibold text-[#37352f]">
              {title}
            </h3>
          </div>

          <p className="mt-1 text-xs text-[#9b9a97]">
            {formatDate(data?.period?.startDate)}
            {" - "}
            {formatDate(data?.period?.endDate)}
          </p>
        </div>

        <Tag color="green">Scheduled</Tag>
      </div>

      <div className="mt-5">
        <p className="text-xs text-[#787774]">
          Total scheduled workload
        </p>

        <p className="mt-1 text-3xl font-semibold text-[#37352f]">
          {data?.totalHours || "0m"}
        </p>

        <p className="mt-1 text-xs text-[#9b9a97]">
          {data?.totalScheduledSessions || 0} scheduled sessions
          {" · "}
          {data?.totalTeachingDays || 0} teaching days
        </p>
      </div>

      <div className="my-4 border-t border-[rgba(55,53,47,0.09)]" />

      <div className="grid grid-cols-2 gap-3">
        <WorkloadMetric
          label="Monday - Friday"
          value={weekday.totalHours || "0m"}
          description={`${weekday.sessions || 0} sessions · ${weekday.teachingDays || 0} days`}
          icon={BriefcaseBusiness}
        />

        <WorkloadMetric
          label="Saturday - Sunday"
          value={weekend.totalHours || "0m"}
          description={`${weekend.sessions || 0} sessions · ${weekend.teachingDays || 0} days`}
          icon={CalendarDays}
        />
      </div>

      <div className="mt-5">
        <WorkloadProgress
          weekday={weekday}
          weekend={weekend}
          total={data?.totalMinutes || 0}
        />
      </div>
    </div>
  );
}

function DailyWorkload({ items = [] }) {
  if (!items.length) {
    return (
      <div className="rounded-[4px] bg-[#f7f6f3] px-4 py-3 text-sm text-[#787774]">
        No scheduled workload for this period.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-[5px] border border-[rgba(55,53,47,0.09)]">
      <div className="grid grid-cols-[1.2fr_1fr_1fr_0.8fr] gap-2 bg-[#f7f6f3] px-3 py-2 text-xs font-medium text-[#787774]">
        <span>Date</span>
        <span>Day</span>
        <span>Batch type</span>
        <span className="text-right">Hours</span>
      </div>

      <div className="max-h-[360px] divide-y divide-[rgba(55,53,47,0.09)] overflow-y-auto">
        {items.map((item) => (
          <div
            key={item.date}
            className="grid grid-cols-[1.2fr_1fr_1fr_0.8fr] items-center gap-2 px-3 py-3 text-sm"
          >
            <span className="font-medium text-[#37352f]">
              {formatDate(item.date)}
            </span>

            <span className="text-[#787774]">
              {item.day}
            </span>

            <span>
              <Tag
                color={
                  item.type === "weekend"
                    ? "blue"
                    : "green"
                }
              >
                {item.type === "weekend"
                  ? "Weekend"
                  : "Weekday"}
              </Tag>
            </span>

            <span className="text-right font-medium text-[#37352f]">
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

  const selectedData =
    period === "weekly"
      ? workload.weekly
      : workload.monthly;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <SectionTitle>
            Scheduled workload
          </SectionTitle>

          <p className="text-xs text-[#9b9a97]">
            Trainer's planned teaching hours, based on batch schedules
          </p>
        </div>

        <div className="flex rounded-[4px] border border-[rgba(55,53,47,0.12)] p-0.5">
          <button
            onClick={() => setPeriod("weekly")}
            className={`rounded-[3px] px-3 py-1.5 text-xs transition-colors ${
              period === "weekly"
                ? "bg-[#37352f] text-white"
                : "text-[#787774] hover:bg-[#f1f1ef]"
            }`}
          >
            Weekly
          </button>

          <button
            onClick={() => setPeriod("monthly")}
            className={`rounded-[3px] px-3 py-1.5 text-xs transition-colors ${
              period === "monthly"
                ? "bg-[#37352f] text-white"
                : "text-[#787774] hover:bg-[#f1f1ef]"
            }`}
          >
            Monthly
          </button>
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

      <div className="rounded-[6px] border border-[rgba(55,53,47,0.09)] bg-white p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-[#37352f]">
              {period === "weekly"
                ? "Weekly daily breakdown"
                : "Monthly daily breakdown"}
            </h3>

            <p className="mt-1 text-xs text-[#9b9a97]">
              Scheduled hours for each applicable teaching day
            </p>
          </div>

          <Tag>
            {selectedData?.dailyBreakdown?.length || 0} days
          </Tag>
        </div>

        <DailyWorkload
          items={selectedData?.dailyBreakdown || []}
        />
      </div>

      <p className="text-xs text-[#9b9a97]">
        Workload is calculated from scheduled batch timings.
        Overlapping sessions are counted only once per day.
        Weekend batches count Saturday and Sunday; normal batches
        count Monday to Friday.
      </p>
    </section>
  );
}

// --------------------------------------------------
// SESSION COMPONENTS
// --------------------------------------------------

function SessionRow({ session }) {
  const status = session.isBusyNow
    ? { color: "red", label: "Currently Teaching" }
    : session.isUpcomingToday
    ? { color: "blue", label: "Upcoming Today" }
    : { color: "gray", label: "Upcoming" };

  return (
    <div className="-mx-2 rounded-[4px] px-2 py-3 transition-colors hover:bg-[rgba(55,53,47,0.06)]">
      <div className="flex flex-wrap items-center gap-1.5">
        <BookOpen className="h-4 w-4 text-[#9b9a97]" />

        <span className="font-medium text-[#37352f]">
          {session.batch?.name || "Batch"}
        </span>

        <Tag color={status.color}>
          {status.label}
        </Tag>

        {session.isWeekendBatch && (
          <Tag color="blue">Weekend Batch</Tag>
        )}
      </div>

      <p className="mt-1 pl-[22px] text-sm text-[#787774]">
        {session.batch?.course?.name || "Course"}
      </p>

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 pl-[22px] text-[13px] text-[#787774]">
        <span className="flex items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5" />

          {formatDate(session.date)}

          {session.endDate &&
            session.endDate !== session.date &&
            ` - ${formatDate(session.endDate)}`}
        </span>

        <span className="flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5" />
          {session.timeRange}
        </span>

        <span className="flex items-center gap-1.5">
          <Wrench className="h-3.5 w-3.5" />
          {session.tool?.name || "Tool"}
        </span>

        <span className="flex items-center gap-1.5">
          <Activity className="h-3.5 w-3.5" />
          {session.durationFormatted}
        </span>
      </div>

      {session.isBusyNow && (
        <div className="ml-[22px] mt-2 rounded-[4px] bg-[#fdebec] px-3 py-2 text-sm text-[#37352f]">
          Busy until {session.endingTimeFormatted}

          <span className="text-[#787774]">
            {" "}
            · {session.remainingBusyFormatted} remaining
          </span>
        </div>
      )}
    </div>
  );
}

function SessionList({ items }) {
  return (
    <div className="divide-y divide-[rgba(55,53,47,0.09)]">
      {items.map((session) => (
        <SessionRow
          key={session._id}
          session={session}
        />
      ))}
    </div>
  );
}

function EmptyState({ message }) {
  return (
    <div className="flex items-center gap-3 rounded-[4px] bg-[#f7f6f3] px-4 py-3 text-sm text-[#787774]">
      <CalendarDays className="h-4 w-4 shrink-0 text-[#9b9a97]" />
      {message}
    </div>
  );
}

// --------------------------------------------------
// MAIN COMPONENT
// --------------------------------------------------

export default function TrainerDetail({
  trainerId,
  onBack,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("overview");

  const fetchTrainer = async () => {
    try {
      setLoading(true);
      setError("");

      const response = await fetch(
        `/api/trainers/${trainerId}`,
        {
          cache: "no-store",
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Unable to fetch trainer"
        );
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
  }, [trainerId]);

  if (loading) {
    return (
      <div className="flex min-h-[300px] items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-[#9b9a97]" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-[4px] bg-[#fdebec] p-4 text-sm text-[#37352f]">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 text-[#e03e3e]" />

          <div>
            <p className="font-medium">{error}</p>

            <button
              onClick={fetchTrainer}
              className="mt-3 rounded-[4px] border border-[rgba(55,53,47,0.16)] bg-white px-3 py-1 hover:bg-[rgba(55,53,47,0.06)]"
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
  const workload = data.workload || {};

  const tabs = [
    "overview",
    "batches",
    "occupancy",
    "attendance",
  ];

  return (
    <div className="space-y-8 px-8 text-[#37352f]">
      {/* TOP BAR */}

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1 text-sm text-[#787774]">
          {onBack && (
            <IconButton
              onClick={onBack}
              label="Back"
            >
              <ArrowLeft className="h-4 w-4" />
            </IconButton>
          )}

          <span>Trainers</span>

          <span className="text-[#9b9a97]">/</span>

          <span className="text-[#37352f]">
            {trainer?.name}
          </span>
        </div>

        <IconButton
          onClick={fetchTrainer}
          label="Refresh"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </IconButton>
      </div>

      {/* TITLE */}

      <div>
        <h1 className="text-4xl font-bold leading-tight text-[#37352f]">
          {trainer?.name}
        </h1>

        <p className="mt-1 text-sm text-[#787774]">
          Trainer details and teaching schedule
        </p>
      </div>

      {/* OCCUPANCY CALLOUT */}

      <div
        className={`flex gap-3 rounded-[4px] p-4 ${
          occupancy.isOccupied
            ? "bg-[#fdebec]"
            : "bg-[#edf3ec]"
        }`}
      >
        {occupancy.isOccupied ? (
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#e03e3e]" />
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

          {!occupancy.isOccupied &&
            occupancy.upcomingSessions?.length > 0 && (
              <p className="mt-0.5 text-[#787774]">
                Next session:{" "}
                {occupancy.upcomingSessions[0].startingTimeFormatted}
                {" - "}
                {occupancy.upcomingSessions[0].endingTimeFormatted}
              </p>
            )}

          <p className="mt-1 text-xs text-[#9b9a97]">
            {data.currentTime} · {data.today}
          </p>
        </div>
      </div>

      {/* TABS */}

      <div className="-mt-3 overflow-x-auto border-b border-[rgba(55,53,47,0.09)]">
        <div className="flex min-w-max gap-1">
          {tabs.map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`-mb-px border-b-2 px-2 py-2 text-sm capitalize transition-colors ${
                activeTab === tab
                  ? "border-[#37352f] font-medium text-[#37352f]"
                  : "border-transparent text-[#787774] hover:bg-[rgba(55,53,47,0.06)]"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* OVERVIEW */}

      {activeTab === "overview" && (
        <div className="space-y-8">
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

          <p className="-mt-6 text-xs text-[#9b9a97]">
            Teaching time counts overlapping sessions only once.
          </p>

          {/* NEW WORKLOAD SECTION */}

          <WorkloadSection workload={workload} />

          {/* CURRENTLY TEACHING */}

          <section>
            <SectionTitle>
              Currently teaching
            </SectionTitle>

            {data.currentSessions?.length ? (
              <SessionList items={data.currentSessions} />
            ) : (
              <EmptyState message="No session currently in progress" />
            )}
          </section>

          {/* UPCOMING */}

          <section>
            <SectionTitle>
              Upcoming sessions
            </SectionTitle>

            {data.upcomingSessions?.length ? (
              <SessionList
                items={data.upcomingSessions.slice(0, 5)}
              />
            ) : (
              <EmptyState message="No upcoming sessions" />
            )}
          </section>

          {/* TRAINER TOOLS */}

          <section>
            <SectionTitle>
              Trainer tools
            </SectionTitle>

            <div className="flex flex-wrap gap-1.5">
              {(data.tools || []).map((item) => (
                <Tag key={item.toolId}>
                  {item.tool?.name}
                </Tag>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* BATCHES */}

      {activeTab === "batches" && (
        <section>
          <SectionTitle count={(data.batches || []).length}>
            Assigned batches
          </SectionTitle>

          <div className="divide-y divide-[rgba(55,53,47,0.09)]">
            {(data.batches || []).map((batch) => (
              <div key={batch._id} className="py-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  <BookOpen className="h-4 w-4 text-[#9b9a97]" />

                  <span className="font-medium">
                    {batch.name}
                  </span>

                  {batch.isCurrentlyTeaching && (
                    <Tag color="red">Teaching</Tag>
                  )}

                  {batch.isWeekEndBatch ? (
                    <Tag color="blue">Weekend Batch</Tag>
                  ) : (
                    <Tag color="green">Weekday Batch</Tag>
                  )}
                </div>

                <p className="mt-1 pl-[22px] text-sm text-[#787774]">
                  {batch.course?.name || "Course"}
                </p>

                <div className="mt-2 flex flex-wrap gap-1.5 pl-[22px]">
                  <Tag>
                    {batch.startingTimeFormatted ||
                      batch.startingTime ||
                      "—"}
                    {" - "}
                    {batch.endingTimeFormatted ||
                      batch.endingTime ||
                      "—"}
                  </Tag>

                  <Tag>
                    {batch.isWeekEndBatch
                      ? "Saturday & Sunday"
                      : "Monday - Friday"}
                  </Tag>

                  <Tag>
                    {batch.activeSessionCount} active sessions
                  </Tag>

                  <Tag>
                    {batch.upcomingSessionCount} upcoming
                  </Tag>
                </div>

                {batch.trainerTools?.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-[22px]">
                    <Wrench className="h-3.5 w-3.5 text-[#9b9a97]" />

                    {batch.trainerTools.map((item) => (
                      <Tag key={item.toolId}>
                        {item.tool?.name}
                      </Tag>
                    ))}
                  </div>
                )}

                {batch.sessions?.length > 0 && (
                  <div className="ml-[22px] mt-3 border-l-2 border-[rgba(55,53,47,0.09)] pl-4">
                    <SessionList items={batch.sessions} />
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* OCCUPANCY */}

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

          {/* WORKLOAD ALSO AVAILABLE HERE */}

          <WorkloadSection workload={workload} />

          <section>
            <SectionTitle>
              Current occupancy
            </SectionTitle>

            {occupancy.currentSessions?.length ? (
              <SessionList items={occupancy.currentSessions} />
            ) : (
              <EmptyState message="Trainer is available right now" />
            )}
          </section>

          <section>
            <SectionTitle>
              Upcoming schedule
            </SectionTitle>

            {occupancy.upcomingSessions?.length ? (
              <SessionList items={occupancy.upcomingSessions} />
            ) : (
              <EmptyState message="No upcoming sessions" />
            )}
          </section>
        </div>
      )}

      {/* ATTENDANCE */}

      {activeTab === "attendance" && (
        <EmptyState message="Attendance module can be connected here" />
      )}
    </div>
  );
}
