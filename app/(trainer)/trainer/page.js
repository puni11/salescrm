
"use client";

import { useEffect, useMemo, useState } from "react";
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
  BarChart3,
  GraduationCap,
  CalendarRange,
  Timer,
} from "lucide-react";

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

const formatDate = (date) => {
  if (!date) return "—";

  return new Date(`${String(date).slice(0, 10)}T00:00:00`).toLocaleDateString(
    "en-IN",
    {
      day: "numeric",
      month: "short",
      year: "numeric",
    }
  );
};

const formatHours = (hours = 0) => {
  const value = Number(hours || 0);

  if (value < 1) {
    return `${Math.round(value * 60)} min`;
  }

  const wholeHours = Math.floor(value);
  const minutes = Math.round((value - wholeHours) * 60);

  return minutes
    ? `${wholeHours}h ${minutes}m`
    : `${wholeHours}h`;
};

const formatTime = (time) => {
  if (!time) return "—";

  const [hours, minutes] = time.split(":");
  const date = new Date();

  date.setHours(Number(hours), Number(minutes), 0, 0);

  return date.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  });
};

const TAG = {
  gray: "bg-[#e3e2e0] text-[#32302c]",
  green: "bg-[#dbeddb] text-[#1c3829]",
  blue: "bg-[#d3e5ef] text-[#183347]",
  red: "bg-[#ffe2dd] text-[#5d1715]",
  orange: "bg-[#faebdd] text-[#754b25]",
};

function Tag({ color = "gray", children }) {
  return (
    <span
      className={`inline-flex items-center rounded-[3px] px-1.5 py-0.5 text-[11px] leading-[1.4] ${TAG[color]}`}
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

function Card({ children, className = "" }) {
  return (
    <div
      className={`rounded-[5px] border border-[rgba(55,53,47,0.09)] bg-white ${className}`}
    >
      {children}
    </div>
  );
}

function EmptyState({ message }) {
  return (
    <div className="flex items-center gap-3 rounded-[4px] bg-[#f7f6f3] px-4 py-5 text-sm text-[#787774]">
      <CalendarDays className="h-4 w-4 text-[#9b9a97]" />
      {message}
    </div>
  );
}

function Stat({ label, value, icon: Icon }) {
  return (
    <div className="px-4 py-3 first:pl-0">
      <div className="flex items-center gap-1.5 text-[12px] text-[#787774]">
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

function IconButton({ onClick, label, children }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      className="inline-flex items-center gap-1.5 rounded-[4px] px-2 py-1 text-sm text-[#787774] transition-colors hover:bg-[rgba(55,53,47,0.06)]"
    >
      {children}
    </button>
  );
}

// --------------------------------------------------
// WORKLOAD COMPONENTS
// --------------------------------------------------

function WorkloadMetric({ label, value, icon: Icon }) {
  return (
    <div className="rounded-[5px] bg-[#f7f7f5] p-3">
      <div className="flex items-center gap-1.5 text-[11px] text-[#85847d]">
        {Icon && <Icon size={13} />}
        {label}
      </div>

      <p className="mt-2 text-xl font-semibold text-[#37352f]">
        {value}
      </p>
    </div>
  );
}

function WorkloadCard({ title, workload, color = "gray" }) {
  const weekdayHours = workload?.weekday?.totalHours || 0;
  const weekendHours = workload?.weekend?.totalHours || 0;
  const totalHours = workload?.totalHours || 0;

  const weekdayPercent = totalHours
    ? (weekdayHours / totalHours) * 100
    : 0;

  const weekendPercent = totalHours
    ? (weekendHours / totalHours) * 100
    : 0;

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[13px] font-semibold text-[#37352f]">
            {title}
          </p>

          <p className="mt-1 text-[11px] text-[#999891]">
            {formatDate(workload?.period?.startDate)} –{" "}
            {formatDate(workload?.period?.endDate)}
          </p>
        </div>

        <div className="rounded-lg bg-[#f1f1ef] p-2 text-[#65645e]">
          <Clock size={17} />
        </div>
      </div>

      <div className="mt-5">
        <p className="text-[11px] text-[#999891]">
          Total scheduled teaching hours
        </p>

        <p className="mt-1 text-3xl font-semibold tracking-tight text-[#37352f]">
          {formatHours(totalHours)}
        </p>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-2">
        <WorkloadMetric
          label="Weekdays"
          value={formatHours(weekdayHours)}
        />

        <WorkloadMetric
          label="Weekends"
          value={formatHours(weekendHours)}
        />
      </div>

      <div className="mt-4">
        <div className="mb-2 flex h-2 overflow-hidden rounded-full bg-[#efefed]">
          <div
            className="bg-[#6b8f71]"
            style={{ width: `${weekdayPercent}%` }}
          />

          <div
            className="bg-[#d5a66c]"
            style={{ width: `${weekendPercent}%` }}
          />
        </div>

        <div className="flex flex-wrap justify-between gap-2 text-[10px] text-[#85847d]">
          <span>
            Weekdays {weekdayPercent.toFixed(0)}%
          </span>

          <span>
            Weekends {weekendPercent.toFixed(0)}%
          </span>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[rgba(55,53,47,0.09)] pt-3">
        <div>
          <p className="text-[11px] text-[#999891]">
            Scheduled sessions
          </p>

          <p className="mt-1 text-lg font-semibold">
            {workload?.totalScheduledSessions || 0}
          </p>
        </div>

        <div>
          <p className="text-[11px] text-[#999891]">
            Teaching days
          </p>

          <p className="mt-1 text-lg font-semibold">
            {workload?.totalTeachingDays || 0}
          </p>
        </div>
      </div>
    </Card>
  );
}

function DailyWorkload({ workload }) {
  const days = workload?.dailyBreakdown || [];

  if (!days.length) {
    return (
      <EmptyState message="No scheduled workload found for this period." />
    );
  }

  const maxHours = Math.max(
    1,
    ...days.map((day) => Number(day.totalHours || 0))
  );

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-[rgba(55,53,47,0.09)] px-4 py-3">
        <h3 className="text-[13px] font-semibold text-[#37352f]">
          Daily workload
        </h3>

        <p className="mt-1 text-[11px] text-[#999891]">
          Scheduled teaching hours for each day
        </p>
      </div>

      <div className="divide-y divide-[rgba(55,53,47,0.07)]">
        {days.map((day) => {
          const hours = Number(day.totalHours || 0);
          const percentage = (hours / maxHours) * 100;

          return (
            <div
              key={day.date}
              className="grid grid-cols-[1fr_auto] items-center gap-4 px-4 py-3 sm:grid-cols-[1fr_1.2fr_auto]"
            >
              <div>
                <p className="text-[12px] font-medium text-[#37352f]">
                  {day.day}
                </p>

                <p className="mt-0.5 text-[11px] text-[#999891]">
                  {formatDate(day.date)}
                </p>
              </div>

              <div className="hidden sm:block">
                <div className="h-1.5 overflow-hidden rounded-full bg-[#efefed]">
                  <div
                    className="h-full rounded-full bg-[#6b8f71]"
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </div>

              <div className="text-right">
                <p className="text-[13px] font-semibold text-[#37352f]">
                  {formatHours(hours)}
                </p>

                <p className="mt-0.5 text-[10px] text-[#999891]">
                  {day.sessions || 0} sessions
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

// --------------------------------------------------
// SESSION COMPONENTS
// --------------------------------------------------

function SessionRow({ session }) {
  const weekend = session.isWeekEndBatch;

  return (
    <div className="rounded-[4px] px-2 py-3 transition-colors hover:bg-[rgba(55,53,47,0.04)]">
      <div className="flex flex-wrap items-center gap-1.5">
        <BookOpen className="h-4 w-4 text-[#9b9a97]" />

        <span className="font-medium text-[#37352f]">
          {session.batchName || session.batch?.name || "Batch"}
        </span>

        <Tag color={weekend ? "orange" : "blue"}>
          {weekend ? "Weekend" : "Weekday"}
        </Tag>
      </div>

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 pl-[22px] text-[12px] text-[#787774]">
        <span className="flex items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5" />
          {formatDate(session.startDate || session.date)}
        </span>

        <span className="flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5" />
          {formatTime(session.startTime)} –{" "}
          {formatTime(session.endTime)}
        </span>

        <span className="flex items-center gap-1.5">
          <Timer className="h-3.5 w-3.5" />
          {formatHours(session.duration)}
        </span>
      </div>

      {session.tools?.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5 pl-[22px]">
          {session.tools.map((tool) => (
            <Tag key={tool._id}>{tool.name}</Tag>
          ))}
        </div>
      )}
    </div>
  );
}

function SessionList({ items = [] }) {
  if (!items.length) {
    return <EmptyState message="No scheduled sessions found." />;
  }

  return (
    <div className="divide-y divide-[rgba(55,53,47,0.09)]">
      {items.map((session, index) => (
        <SessionRow
          key={`${session._id || session.batchId}-${session.date || session.startDate}-${index}`}
          session={session}
        />
      ))}
    </div>
  );
}

// --------------------------------------------------
// MAIN COMPONENT
// --------------------------------------------------

export default function TrainerDetail({ trainerId, onBack }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("overview");
  const [workloadPeriod, setWorkloadPeriod] = useState("weekly");

  const fetchTrainer = async () => {
    try {
      setLoading(true);
      setError("");

      // This is the endpoint used by the updated API.
      const response = await fetch("/api/trainer/dashboard", {
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Unable to fetch trainer dashboard"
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
    fetchTrainer();
  }, []);

  const summary = data?.summary || {};
  const workload = data?.workload || {};
  const batches = data?.batches || [];
  const tools = data?.tools || [];
  const students = data?.students || [];
  const upcomingSessions = data?.upcomingSessions || [];
  const todaySchedule = data?.todaySchedule || [];
  const dailySchedule = data?.dailySchedule || [];

  const selectedWorkload =
    workloadPeriod === "weekly"
      ? workload.weekly
      : workload.monthly;

  const selectedDays = useMemo(() => {
    return [...dailySchedule].sort((a, b) =>
      (a.date || "").localeCompare(b.date || "")
    );
  }, [dailySchedule]);

  const filteredUpcoming = useMemo(() => {
    return [...upcomingSessions].sort((a, b) =>
      (a.startDate || "").localeCompare(b.startDate || "")
    );
  }, [upcomingSessions]);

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

  const trainer = data.trainer || {};

  const tabs = [
    "overview",
    "workload",
    "batches",
    "students",
    "tools",
    "schedule",
    "attendance",
  ];

  return (
    <div className="space-y-8 px-4 text-[#37352f] sm:px-8">
      {/* TOP BAR */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1 text-sm text-[#787774]">
          {onBack && (
            <IconButton onClick={onBack} label="Back">
              <ArrowLeft className="h-4 w-4" />
            </IconButton>
          )}

          <span>Trainers</span>
          <span className="text-[#9b9a97]">/</span>
          <span className="text-[#37352f]">
            {trainer.name || "Trainer"}
          </span>
        </div>

        <IconButton onClick={fetchTrainer} label="Refresh">
          <RefreshCw className="h-4 w-4" />
          Refresh
        </IconButton>
      </div>

      {/* TITLE */}
      <div>
        <h1 className="text-3xl font-bold leading-tight text-[#37352f] sm:text-4xl">
          {trainer.name || "Trainer Dashboard"}
        </h1>

        <p className="mt-1 text-sm text-[#787774]">
          Trainer details, scheduled workload and teaching activity
        </p>

        {trainer.email && (
          <p className="mt-1 text-xs text-[#999891]">
            {trainer.email}
          </p>
        )}
      </div>

      {/* TODAY STATUS */}
      <div className="flex gap-3 rounded-[4px] bg-[#edf3ec] p-4">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#448361]" />

        <div className="text-sm">
          <p className="font-medium">
            Trainer dashboard
          </p>

          <p className="mt-0.5 text-[#787774]">
            Showing scheduled teaching activity based on assigned batches.
          </p>

          <p className="mt-1 text-xs text-[#9b9a97]">
            {data.timezone || "Asia/Kolkata"} · {data.periods?.today || ""}
          </p>
        </div>
      </div>

      {/* NAVIGATION */}
      <div className="-mt-3 overflow-x-auto border-b border-[rgba(55,53,47,0.09)]">
        <div className="flex min-w-max gap-1">
          {tabs.map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm capitalize transition-colors ${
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
          <section>
            <SectionTitle>Teaching summary</SectionTitle>

            <StatRow cols="sm:grid-cols-5">
              <Stat
                label="Today's hours"
                value={formatHours(summary.todayHours)}
                icon={Clock}
              />

              <Stat
                label="Weekly hours"
                value={formatHours(summary.weeklyHours)}
                icon={CalendarDays}
              />

              <Stat
                label="Monthly hours"
                value={formatHours(summary.monthlyHours)}
                icon={BarChart3}
              />

              <Stat
                label="Total batches"
                value={summary.totalBatches}
                icon={BookOpen}
              />

              <Stat
                label="Students"
                value={summary.totalStudents}
                icon={Users}
              />
            </StatRow>

            <p className="mt-2 text-[11px] text-[#9b9a97]">
              Scheduled teaching time. Overlapping sessions are counted only once in total workload.
            </p>
          </section>

          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <SectionTitle>Teaching workload</SectionTitle>

              <div className="flex rounded-[4px] bg-[#f1f1ef] p-1">
                {["weekly", "monthly"].map((period) => (
                  <button
                    key={period}
                    onClick={() => setWorkloadPeriod(period)}
                    className={`rounded-[3px] px-3 py-1.5 text-[11px] capitalize ${
                      workloadPeriod === period
                        ? "bg-white font-semibold text-[#37352f] shadow-sm"
                        : "text-[#85847d]"
                    }`}
                  >
                    {period}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <WorkloadCard
                title="Weekly workload"
                workload={workload.weekly}
              />

              <WorkloadCard
                title="Monthly workload"
                workload={workload.monthly}
              />
            </div>
          </section>

          <section>
            <SectionTitle>Upcoming sessions</SectionTitle>

            <SessionList items={filteredUpcoming.slice(0, 5)} />
          </section>

          <section>
            <SectionTitle>Today's schedule</SectionTitle>

            <SessionList items={todaySchedule} />
          </section>

          <section>
            <SectionTitle>Trainer tools</SectionTitle>

            {tools.length ? (
              <div className="flex flex-wrap gap-1.5">
                {tools.map((tool) => (
                  <Tag key={tool._id}>
                    {tool.name}
                  </Tag>
                ))}
              </div>
            ) : (
              <EmptyState message="No tools assigned." />
            )}
          </section>
        </div>
      )}

      {/* WORKLOAD */}
      {activeTab === "workload" && (
        <div className="space-y-6">
          <div>
            <SectionTitle>Scheduled teaching workload</SectionTitle>

            <p className="text-[12px] text-[#999891]">
              Weekly and monthly hours are calculated from scheduled batch timings, not attendance.
            </p>
          </div>

          <div className="flex rounded-[4px] bg-[#f1f1ef] p-1">
            <button
              onClick={() => setWorkloadPeriod("weekly")}
              className={`flex-1 rounded-[3px] px-3 py-2 text-sm ${
                workloadPeriod === "weekly"
                  ? "bg-white font-semibold shadow-sm"
                  : "text-[#85847d]"
              }`}
            >
              Weekly
            </button>

            <button
              onClick={() => setWorkloadPeriod("monthly")}
              className={`flex-1 rounded-[3px] px-3 py-2 text-sm ${
                workloadPeriod === "monthly"
                  ? "bg-white font-semibold shadow-sm"
                  : "text-[#85847d]"
              }`}
            >
              Monthly
            </button>
          </div>

          <WorkloadCard
            title={
              workloadPeriod === "weekly"
                ? "Weekly workload"
                : "Monthly workload"
            }
            workload={selectedWorkload}
          />

          <DailyWorkload workload={selectedWorkload} />
        </div>
      )}

      {/* BATCHES */}
      {activeTab === "batches" && (
        <section>
          <SectionTitle count={batches.length}>
            Assigned batches
          </SectionTitle>

          {batches.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {batches.map((batch) => (
                <Card key={batch._id} className="p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <BookOpen className="h-4 w-4 text-[#9b9a97]" />

                    <span className="font-semibold text-[14px]">
                      {batch.name}
                    </span>

                    <Tag
                      color={batch.isWeekEndBatch ? "orange" : "blue"}
                    >
                      {batch.isWeekEndBatch ? "Weekend" : "Weekday"}
                    </Tag>
                  </div>

                  <p className="mt-2 text-[12px] text-[#787774]">
                    {batch.course?.name || "Course"}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <Tag>
                      {formatTime(batch.startingTime)} –{" "}
                      {formatTime(batch.endingTime)}
                    </Tag>

                    <Tag>{batch.sessionCount || 0} sessions</Tag>

                    <Tag>
                      {batch.upcomingSessionCount || 0} upcoming
                    </Tag>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[rgba(55,53,47,0.09)] pt-3">
                    <div>
                      <p className="text-[11px] text-[#999891]">
                        Scheduled hours
                      </p>

                      <p className="mt-1 font-semibold">
                        {formatHours(batch.scheduledHours)}
                      </p>
                    </div>

                    <div>
                      <p className="text-[11px] text-[#999891]">
                        Starting date
                      </p>

                      <p className="mt-1 text-[12px] font-medium">
                        {formatDate(batch.startingDate)}
                      </p>
                    </div>
                  </div>

                  {batch.tools?.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {batch.tools.map((tool) => (
                        <Tag key={tool._id}>
                          {tool.name}
                        </Tag>
                      ))}
                    </div>
                  )}

                  {batch.nextSession && (
                    <div className="mt-3 rounded-[4px] bg-[#f7f7f5] p-3">
                      <p className="text-[10px] uppercase tracking-wide text-[#999891]">
                        Next scheduled session
                      </p>

                      <p className="mt-1 text-[12px] font-medium">
                        {formatDate(batch.nextSession.startDate)}
                      </p>
                    </div>
                  )}
                </Card>
              ))}
            </div>
          ) : (
            <EmptyState message="No assigned batches found." />
          )}
        </section>
      )}

      {/* STUDENTS */}
      {activeTab === "students" && (
        <section>
          <SectionTitle count={students.length}>
            Assigned students
          </SectionTitle>

          {students.length ? (
            <Card className="overflow-hidden">
              <div className="divide-y divide-[rgba(55,53,47,0.09)]">
                {students.map((student, index) => (
                  <div
                    key={`${student.studentId}-${student.batchId}-${index}`}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#f1f1ef] text-[#65645e]">
                        <Users size={16} />
                      </div>

                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium">
                          {student.name || "Student"}
                        </p>

                        <p className="mt-0.5 truncate text-[11px] text-[#999891]">
                          {student.email || student.phone || "No contact details"}
                        </p>

                        <p className="mt-1 text-[11px] text-[#787774]">
                          {student.batchName}
                        </p>
                      </div>
                    </div>

                    <Tag color="gray">
                      {student.leadStatus || "N/A"}
                    </Tag>
                  </div>
                ))}
              </div>
            </Card>
          ) : (
            <EmptyState message="No assigned students found." />
          )}
        </section>
      )}

      {/* TOOLS */}
      {activeTab === "tools" && (
        <section>
          <SectionTitle count={tools.length}>
            Assigned tools
          </SectionTitle>

          {tools.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {tools.map((tool) => {
                const statsForTool = (data.toolWorkload || []).find(
                  (item) => String(item._id) === String(tool._id)
                );

                return (
                  <Card key={tool._id} className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="rounded-lg bg-[#f1f1ef] p-2 text-[#65645e]">
                        <Wrench size={17} />
                      </div>

                      <div>
                        <p className="text-[13px] font-semibold">
                          {tool.name}
                        </p>

                        <p className="text-[11px] text-[#999891]">
                          {tool.shortName || "Assigned tool"}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[rgba(55,53,47,0.09)] pt-3">
                      <div>
                        <p className="text-[11px] text-[#999891]">
                          Sessions
                        </p>

                        <p className="mt-1 font-semibold">
                          {statsForTool?.sessionCount || 0}
                        </p>
                      </div>

                      <div>
                        <p className="text-[11px] text-[#999891]">
                          Scheduled hours
                        </p>

                        <p className="mt-1 font-semibold">
                          {formatHours(statsForTool?.scheduledHours)}
                        </p>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
            <EmptyState message="No tools assigned." />
          )}
        </section>
      )}

      {/* SCHEDULE */}
      {activeTab === "schedule" && (
        <section>
          <SectionTitle count={selectedDays.length}>
            Scheduled teaching calendar
          </SectionTitle>

          <p className="mb-4 text-[12px] text-[#999891]">
            All scheduled teaching dates and assigned batches.
          </p>

          {selectedDays.length ? (
            <Card className="overflow-hidden">
              <div className="divide-y divide-[rgba(55,53,47,0.09)]">
                {selectedDays.map((day, index) => (
                  <div
                    key={`${day.date}-${day.batchId}-${index}`}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div>
                      <p className="text-[13px] font-medium">
                        {day.batchName}
                      </p>

                      <p className="mt-1 text-[11px] text-[#999891]">
                        {formatDate(day.date)}
                      </p>

                      <p className="mt-1 text-[11px] text-[#787774]">
                        {formatTime(day.startTime)} –{" "}
                        {formatTime(day.endTime)}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="text-[13px] font-semibold">
                        {formatHours(day.duration)}
                      </p>

                      <Tag
                        color={
                          day.isWeekEndBatch ? "orange" : "blue"
                        }
                      >
                        {day.isWeekEndBatch ? "Weekend" : "Weekday"}
                      </Tag>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ) : (
            <EmptyState message="No scheduled teaching dates found." />
          )}
        </section>
      )}

      {/* ATTENDANCE */}
      {activeTab === "attendance" && (
        <EmptyState message="Attendance is not included in this scheduled-workload API response." />
      )}
    </div>
  );
}
