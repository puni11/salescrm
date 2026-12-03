
"use client";

import { useEffect, useMemo, useState } from "react";
import {
  LayoutDashboard,
  Users,
  Layers,
  Wrench,
  BookOpen,
  CalendarDays,
  Clock,
  RefreshCw,
  Search,
  ChevronRight,
  ChevronDown,
  AlertTriangle,
  CheckCircle2,
  GraduationCap,
  ArrowUpRight,
  Activity,
  NotebookPen,
  Menu,
  FileText,
  CalendarCheck,
  MoreHorizontal
} from "lucide-react";
import toast from "react-hot-toast";

/* --------------------------------------------------
   HELPERS
-------------------------------------------------- */

const formatHours = (hours = 0) => {
  const minutes = Math.round(Number(hours || 0) * 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;

  if (!h) return `${m}m`;
  if (!m) return `${h}h`;
  return `${h}h ${m}m`;
};

const formatDate = date => {
  if (!date) return "N/A";

  const parsed = new Date(`${String(date).slice(0, 10)}T00:00:00`);

  if (Number.isNaN(parsed.getTime())) return "N/A";

  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
};

const formatTime = time => {
  if (!time) return "N/A";

  const [hour, minute] = String(time).split(":").map(Number);

  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    return time;
  }

  const date = new Date();
  date.setHours(hour, minute, 0, 0);

  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true
  });
};

const getStatusColor = status => {
  const value = String(status || "").toLowerCase();

  if (["completed", "paid", "success", "active", "ongoing"].some(x => value.includes(x))) {
    return "green";
  }

  if (["started", "pending", "partial", "scheduled", "due"].some(x => value.includes(x))) {
    return "yellow";
  }

  if (["cancelled", "failed", "overdue", "rejected"].some(x => value.includes(x))) {
    return "red";
  }

  return "gray";
};

const getInitials = name => {
  return String(name || "T")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map(word => word[0])
    .join("")
    .toUpperCase();
};

const todayString = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const values = Object.fromEntries(parts.map(p => [p.type, p.value]));

  return `${values.year}-${values.month}-${values.day}`;
};

/* --------------------------------------------------
   UI COMPONENTS
-------------------------------------------------- */

const Tag = ({ children, color = "gray" }) => {
  const styles = {
    gray: "bg-[#f1f1ef] text-[#66645f]",
    green: "bg-[#e5f3e8] text-[#287443]",
    yellow: "bg-[#fff3d9] text-[#9a6a12]",
    red: "bg-[#fde9e7] text-[#b5473e]",
    blue: "bg-[#e8f0fc] text-[#3867a8]",
    purple: "bg-[#f0eafa] text-[#7653a5]"
  };

  return (
    <span className={`inline-flex items-center rounded-md px-2 py-1 text-[11px] font-medium ${styles[color] || styles.gray}`}>
      {children}
    </span>
  );
};

const SectionTitle = ({ title, subtitle, action }) => (
  <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
    <div>
      <h2 className="text-[16px] font-semibold tracking-tight text-[#252521]">
        {title}
      </h2>
      {subtitle && (
        <p className="mt-1 text-[12px] text-[#999891]">{subtitle}</p>
      )}
    </div>
    {action}
  </div>
);

const Card = ({ children, className = "" }) => (
  <div className={`rounded-xl border border-[#eaeae7] bg-white ${className}`}>
    {children}
  </div>
);

const EmptyState = ({ message = "Nothing to display yet.", icon: Icon = FileText }) => (
  <div className="flex flex-col items-center justify-center py-12 text-center">
    <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#f5f5f3] text-[#aaa9a2]">
      <Icon size={20} />
    </div>
    <p className="text-[13px] text-[#85847d]">{message}</p>
  </div>
);

const ProgressBar = ({ value = 0, color = "bg-[#37352f]" }) => (
  <div className="h-1.5 overflow-hidden rounded-full bg-[#efefed]">
    <div
      className={`h-full rounded-full transition-all ${color}`}
      style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
    />
  </div>
);

const StatCard = ({ icon: Icon, label, value, note, accent = "gray" }) => {
  const accents = {
    gray: "bg-[#f3f3f1] text-[#65645e]",
    blue: "bg-[#eaf1fc] text-[#4a70ad]",
    green: "bg-[#e8f3e9] text-[#418454]",
    purple: "bg-[#f1ebf8] text-[#8063a5]",
    orange: "bg-[#fff1e3] text-[#b4773e]"
  };

  return (
    <Card className="p-4 transition hover:border-[#d6d6d1]">
      <div className="flex items-center justify-between">
        <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${accents[accent]}`}>
          <Icon size={17} />
        </div>
        <MoreHorizontal size={17} className="text-[#c4c3bd]" />
      </div>

      <p className="mt-4 text-[12px] text-[#8b8a83]">{label}</p>
      <p className="mt-1 text-[25px] font-semibold tracking-tight text-[#292924]">
        {value}
      </p>
      {note && <p className="mt-1 text-[11px] text-[#a09f98]">{note}</p>}
    </Card>
  );
};

/* --------------------------------------------------
   WEEKLY CHART
-------------------------------------------------- */

function WeeklyChart({ schedule = [] }) {
  const days = useMemo(() => {
    const today = todayString();
    const current = new Date(`${today}T00:00:00`);
    const weekday = current.getDay();
    const mondayOffset = weekday === 0 ? -6 : 1 - weekday;

    const monday = new Date(current);
    monday.setDate(current.getDate() + mondayOffset);

    const result = [];

    for (let i = 0; i < 7; i++) {
      const date = new Date(monday);
      date.setDate(monday.getDate() + i);

      const key = [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0")
      ].join("-");

      const hours = schedule
        .filter(item => item.date === key)
        .reduce((sum, item) => sum + Number(item.duration || 0), 0);

      result.push({
        key,
        label: date.toLocaleDateString("en-IN", { weekday: "short" }),
        hours,
        isToday: key === today
      });
    }

    return result;
  }, [schedule]);

  const max = Math.max(4, ...days.map(day => day.hours));

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[14px] font-semibold text-[#37352f]">
            Teaching activity
          </h3>
          <p className="mt-1 text-[11px] text-[#999891]">
            Scheduled teaching hours this week
          </p>
        </div>
        <Tag color="blue">This week</Tag>
      </div>

      <div className="mt-7 flex h-[170px] items-end justify-between gap-3">
        {days.map(day => {
          const height = day.hours
            ? Math.max(5, (day.hours / max) * 125)
            : 3;

          return (
            <div key={day.key} className="flex h-full flex-1 flex-col items-center justify-end">
              <span className="mb-2 text-[10px] text-[#85847d]">
                {day.hours ? `${day.hours.toFixed(1)}h` : ""}
              </span>

              <div className="flex h-[125px] w-full items-end justify-center">
                <div
                  className={`w-full max-w-[38px] rounded-t-md transition-all ${
                    day.isToday ? "bg-[#37352f]" : "bg-[#d9d9d4]"
                  }`}
                  style={{ height: `${height}px` }}
                  title={`${day.label}: ${formatHours(day.hours)}`}
                />
              </div>

              <span className={`mt-3 text-[11px] ${day.isToday ? "font-semibold text-[#37352f]" : "text-[#999891]"}`}>
                {day.label}
              </span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/* --------------------------------------------------
   TOOL CHART
-------------------------------------------------- */

function ToolChart({ tools = [] }) {
  const total = tools.reduce(
    (sum, tool) => sum + Number(tool.sessionCount || 0),
    0
  );

  const colors = [
    "bg-[#37352f]",
    "bg-[#8b8a83]",
    "bg-[#b8b7b0]",
    "bg-[#d5d4ce]",
    "bg-[#e9e8e3]"
  ];

  return (
    <Card className="p-5">
      <div>
        <h3 className="text-[14px] font-semibold text-[#37352f]">
          Tool distribution
        </h3>
        <p className="mt-1 text-[11px] text-[#999891]">
          Sessions by assigned tool
        </p>
      </div>

      {tools.length ? (
        <>
          <div className="mt-6 flex h-3 overflow-hidden rounded-full bg-[#f1f1ef]">
            {tools.map((tool, index) => (
              <div
                key={tool._id}
                className={colors[index % colors.length]}
                style={{
                  width: `${total ? (tool.sessionCount / total) * 100 : 0}%`
                }}
                title={tool.name}
              />
            ))}
          </div>

          <div className="mt-6 space-y-4">
            {tools.slice(0, 5).map((tool, index) => (
              <div key={tool._id}>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${colors[index % colors.length]}`} />
                    <span className="truncate text-[12px] text-[#55544e]">
                      {tool.shortName || tool.name}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#85847d]">
                    {tool.sessionCount || 0} sessions
                  </span>
                </div>

                <ProgressBar
                  value={total ? (tool.sessionCount / total) * 100 : 0}
                  color={colors[index % colors.length]}
                />
              </div>
            ))}
          </div>
        </>
      ) : (
        <EmptyState message="Tool workload will appear here." icon={Wrench} />
      )}
    </Card>
  );
}

/* --------------------------------------------------
   LEARNING SESSIONS
-------------------------------------------------- */

function LearningSessions({ sessions = [] }) {
  const [filter, setFilter] = useState("all");

  const filtered = sessions.filter(item => {
    if (filter === "all") return true;
    return item.status === filter;
  });

  const completed = sessions.filter(
    item => item.status === "completed"
  ).length;

  const percentage = sessions.length
    ? Math.round((completed / sessions.length) * 100)
    : 0;

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#f1ebf8] text-[#8063a5]">
                <GraduationCap size={18} />
              </div>
              <div>
                <h3 className="text-[14px] font-semibold">Learning progress</h3>
                <p className="text-[11px] text-[#999891]">
                  Your assigned learning sessions
                </p>
              </div>
            </div>
          </div>

          <p className="text-[26px] font-semibold text-[#37352f]">
            {percentage}%
          </p>
        </div>

        <div className="mt-5">
          <ProgressBar value={percentage} color="bg-[#8063a5]" />
        </div>

        <div className="mt-4 flex flex-wrap gap-5 text-[12px] text-[#85847d]">
          <span>{sessions.length} total assignments</span>
          <span>{completed} completed</span>
          <span>{sessions.length - completed} remaining</span>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-[14px] font-semibold">My learning assignments</h3>

        <div className="flex gap-1 rounded-lg bg-[#f3f3f1] p-1">
          {[
            ["all", "All"],
            ["started", "In progress"],
            ["completed", "Completed"]
          ].map(([value, label]) => (
            <button
              key={value}
              onClick={() => setFilter(value)}
              className={`rounded-md px-3 py-1.5 text-[11px] transition ${
                filter === value
                  ? "bg-white font-medium text-[#37352f] shadow-sm"
                  : "text-[#85847d] hover:text-[#37352f]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length ? (
        <div className="space-y-3">
          {filtered.map(item => (
            <Card key={item._id} className="p-4 transition hover:border-[#d6d6d1]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#f2f2ef] text-[#66645f]">
                    <BookOpen size={18} />
                  </div>

                  <div className="min-w-0">
                    <h4 className="text-[14px] font-semibold text-[#37352f]">
                      {item.toolName || "Learning session"}
                    </h4>

                    <p className="mt-1 text-[11px] text-[#999891]">
                      {formatDate(item.startDate)} – {formatDate(item.endDate)}
                    </p>
                  </div>
                </div>

                <Tag color={getStatusColor(item.status)}>
                  {item.status === "completed" ? "Completed" : "In progress"}
                </Tag>
              </div>

              {item.note && (
                <div className="mt-4 rounded-lg bg-[#f8f8f6] p-3">
                  <div className="mb-1 flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wide text-[#999891]">
                    <NotebookPen size={12} />
                    Notes
                  </div>
                  <p className="whitespace-pre-wrap text-[12px] leading-5 text-[#65645e]">
                    {item.note}
                  </p>
                </div>
              )}

              {item.completedAt && (
                <p className="mt-3 flex items-center gap-1.5 text-[11px] text-[#418454]">
                  <CheckCircle2 size={13} />
                  Completed on {formatDate(String(item.completedAt).slice(0, 10))}
                </p>
              )}
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            message="No learning assignments found."
            icon={GraduationCap}
          />
        </Card>
      )}
    </div>
  );
}

/* --------------------------------------------------
   MAIN DASHBOARD
-------------------------------------------------- */

export default function TrainerDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("overview");
  const [upcomingOpen, setUpcomingOpen] = useState(true);

  const fetchDashboard = async () => {
    try {
      setLoading(true);

      const response = await fetch("/api/trainer/dashboard", {
        cache: "no-store"
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to load dashboard");
      }

      setData(result);
    } catch (error) {
      toast.error(error.message || "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  const students = data?.students || [];
  const batches = data?.batches || [];
  const tools = data?.tools || [];
  const learningSessions = data?.learningSessions || [];
  const upcoming = data?.upcomingSessions || [];
  const todaySchedule = data?.todaySchedule || [];
  const dailySchedule = data?.dailySchedule || [];
  const summary = data?.summary || {};

  const filteredStudents = useMemo(() => {
    const query = search.toLowerCase().trim();

    if (!query) return students;

    return students.filter(student =>
      [
        student.name,
        student.email,
        student.phone,
        student.batchName,
        student.courseName
      ]
        .join(" ")
        .toLowerCase()
        .includes(query)
    );
  }, [students, search]);

  const filteredBatches = useMemo(() => {
    const query = search.toLowerCase().trim();

    if (!query) return batches;

    return batches.filter(batch =>
      [
        batch.name,
        batch.course?.name,
        ...(batch.tools || []).map(tool => tool.name)
      ]
        .join(" ")
        .toLowerCase()
        .includes(query)
    );
  }, [batches, search]);

  const navigation = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "batches", label: "My batches", icon: Layers, count: batches.length },
    { id: "students", label: "Students", icon: Users, count: students.length },
    { id: "tools", label: "Tools", icon: Wrench, count: tools.length },
    { id: "learning", label: "Learning sessions", icon: BookOpen, count: learningSessions.length }
  ];

  const changeTab = id => {
    setActiveTab(id);
    setSearch("");
  };

  if (loading && !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#fbfbfa]">
        <div className="flex items-center gap-3 text-[13px] text-[#85847d]">
          <RefreshCw size={16} className="animate-spin" />
          Loading your workspace...
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#fbfbfa]">
        <p className="text-[14px] text-[#85847d]">Unable to load your dashboard.</p>
        <button
          onClick={fetchDashboard}
          className="rounded-lg bg-[#37352f] px-4 py-2 text-[12px] text-white"
        >
          Try again
        </button>
      </div>
    );
  }

  const pageTitle = navigation.find(item => item.id === activeTab)?.label || "Overview";

  return (
    <div className="min-h-screen bg-[#fbfbfa] font-sans text-[#37352f]">

      {/* TOP HEADER */}

      <header className="sticky top-0 z-30 border-b border-[#eaeae7] bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between px-4 sm:px-8 lg:px-10">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#37352f] text-white">
              <GraduationCap size={17} />
            </div>

            <div>
              <p className="text-[13px] font-semibold">Trainer Workspace</p>
              <p className="text-[9px] text-[#999891]">Training management</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 text-[10px] text-[#85847d] sm:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#459b65]" />
              Live dashboard
            </div>

            <button
              onClick={fetchDashboard}
              disabled={loading}
              className="flex items-center gap-2 rounded-lg border border-[#eaeae7] bg-white px-3 py-2 text-[11px] text-[#65645e] hover:bg-[#f5f5f3]"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#e8e7e2] text-[11px] font-semibold">
              {getInitials(data.trainer?.name)}
            </div>
          </div>
        </div>
      </header>

      {/* FULL WIDTH MAIN */}

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-8 lg:px-10">

        {/* BREADCRUMB */}

        <div className="mb-6 flex items-center gap-2 text-[11px] text-[#999891]">
          <span>Trainer Workspace</span>
          <ChevronRight size={13} />
          <span className="font-medium text-[#55544e]">{pageTitle}</span>
        </div>

        {/* WELCOME */}

        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-[11px] text-[#999891]">
              {new Date().toLocaleDateString("en-IN", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric"
              })}
            </p>

            <h1 className="text-[26px] font-semibold tracking-tight sm:text-[32px]">
              {activeTab === "overview"
                ? `Good day, ${data.trainer?.name?.split(" ")[0] || "Trainer"}`
                : pageTitle}
            </h1>

            <p className="mt-1 text-[12px] text-[#85847d]">
              {activeTab === "overview"
                ? "Here's what's happening in your training workspace."
                : `Manage and review your ${pageTitle.toLowerCase()}.`}
            </p>
          </div>
        </div>

        {/* HORIZONTAL NAVIGATION */}

        <div className="mb-8 flex gap-1 overflow-x-auto border-b border-[#eaeae7]">
          {navigation.map(item => {
            const Icon = item.icon;

            return (
              <button
                key={item.id}
                onClick={() => changeTab(item.id)}
                className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-[12px] transition ${
                  activeTab === item.id
                    ? "border-[#37352f] font-semibold text-[#37352f]"
                    : "border-transparent text-[#85847d] hover:text-[#37352f]"
                }`}
              >
                <Icon size={15} />
                {item.label}
                {item.count !== undefined && (
                  <span className="text-[10px] text-[#aaa9a2]">{item.count}</span>
                )}
              </button>
            );
          })}
        </div>

        {/* OVERVIEW */}

        {activeTab === "overview" && (
          <div className="space-y-8">

            {/* KPI CARDS */}

            <section>
              <SectionTitle
                title="Workspace overview"
                subtitle="Your current training performance"
              />

              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                <StatCard
                  icon={Layers}
                  label="Assigned batches"
                  value={summary.totalBatches || 0}
                  note={`${summary.activeBatches || 0} active batches`}
                  accent="gray"
                />

                <StatCard
                  icon={Users}
                  label="Total students"
                  value={summary.totalStudents || 0}
                  note="Across your assigned batches"
                  accent="blue"
                />

                <StatCard
                  icon={Clock}
                  label="Teaching hours"
                  value={formatHours(summary.weeklyHours)}
                  note="Scheduled this week"
                  accent="green"
                />

                <StatCard
                  icon={BookOpen}
                  label="Learning sessions"
                  value={learningSessions.length}
                  note={`${summary.completedLearningSessions || 0} completed`}
                  accent="purple"
                />
              </div>
            </section>

            {/* CHARTS */}

            <section>
              <SectionTitle
                title="Activity analytics"
                subtitle="Understand your teaching workload"
              />

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <WeeklyChart schedule={dailySchedule} />
                <ToolChart tools={data.toolWorkload || []} />
              </div>
            </section>

            {/* WORKLOAD */}

            <section>
              <SectionTitle
                title="Workload summary"
                subtitle="Scheduled teaching hours"
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  {
                    title: "Today",
                    value: summary.todayHours,
                    classes: summary.todayClasses,
                    accent: "bg-[#f1f1ef]"
                  },
                  {
                    title: "This week",
                    value: summary.weeklyHours,
                    classes: summary.weeklyClasses,
                    accent: "bg-[#eaf1fc]"
                  },
                  {
                    title: "This month",
                    value: summary.monthlyHours,
                    classes: summary.monthlyClasses,
                    accent: "bg-[#e8f3e9]"
                  }
                ].map(item => (
                  <Card key={item.title} className="p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] text-[#85847d]">{item.title}</span>
                      <span className={`rounded-md p-2 ${item.accent}`}>
                        <Clock size={15} />
                      </span>
                    </div>
                    <p className="mt-4 text-[24px] font-semibold">
                      {formatHours(item.value)}
                    </p>
                    <p className="mt-1 text-[11px] text-[#999891]">
                      {item.classes || 0} scheduled sessions / batch days
                    </p>
                  </Card>
                ))}
              </div>
            </section>

            {/* TODAY + UPCOMING */}

            <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">

              <Card className="p-5">
                <SectionTitle
                  title="Today's schedule"
                  subtitle={formatDate(data.periods?.today)}
                  action={<CalendarDays size={17} className="text-[#aaa9a2]" />}
                />

                {todaySchedule.length ? (
                  <div className="space-y-1">
                    {todaySchedule.map((item, index) => (
                      <div
                        key={`${item.batchId}-${item.date}-${index}`}
                        className="flex gap-3 rounded-lg p-3 transition hover:bg-[#f8f8f6]"
                      >
                        <div className="w-[75px] shrink-0">
                          <p className="text-[12px] font-medium">
                            {formatTime(item.startTime)}
                          </p>
                          <p className="mt-1 text-[10px] text-[#999891]">
                            {formatTime(item.endTime)}
                          </p>
                        </div>

                        <div className="min-w-0 flex-1 border-l border-[#eaeae7] pl-3">
                          <p className="truncate text-[12px] font-semibold">
                            {item.batchName}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-1">
                            {(item.tools || []).map((tool, i) => (
                              <Tag key={tool._id || i} color="blue">
                                {tool.shortName || tool.name}
                              </Tag>
                            ))}
                          </div>
                        </div>

                        <span className="whitespace-nowrap text-[10px] text-[#999891]">
                          {formatHours(item.duration)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    message="No classes scheduled for today."
                    icon={CalendarCheck}
                  />
                )}
              </Card>

              <Card className="p-5">
                <button
                  onClick={() => setUpcomingOpen(!upcomingOpen)}
                  className="flex w-full items-center justify-between text-left"
                >
                  <div>
                    <h3 className="text-[14px] font-semibold">Upcoming sessions</h3>
                    <p className="mt-1 text-[11px] text-[#999891]">
                      Your next scheduled classes
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Tag>{upcoming.length} sessions</Tag>
                    {upcomingOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  </div>
                </button>

                {upcomingOpen && (
                  <div className="mt-4 divide-y divide-[#f0f0ed]">
                    {upcoming.length ? (
                      upcoming.slice(0, 6).map((item, index) => (
                        <div key={item._id || index} className="py-3 first:pt-0">
                          <div className="flex items-center justify-between gap-3">
                            <p className="truncate text-[12px] font-semibold">
                              {item.batchName}
                            </p>
                            <Tag color="blue">
                              {item.tool?.shortName || item.tool?.name || "Training"}
                            </Tag>
                          </div>
                          <p className="mt-2 flex items-center gap-2 text-[10px] text-[#999891]">
                            <CalendarDays size={12} />
                            {formatDate(item.startDate)}
                            <span>·</span>
                            <Clock size={12} />
                            {formatTime(item.startTime)}
                          </p>
                        </div>
                      ))
                    ) : (
                      <EmptyState message="No upcoming sessions." icon={CalendarDays} />
                    )}
                  </div>
                )}
              </Card>
            </section>

            {/* LEARNING PROGRESS */}

            <section>
              <SectionTitle
                title="Learning progress"
                subtitle="Your assigned development activities"
                action={
                  <button
                    onClick={() => changeTab("learning")}
                    className="flex items-center gap-1 text-[11px] font-medium text-[#77766f] hover:text-[#37352f]"
                  >
                    View all <ArrowUpRight size={13} />
                  </button>
                }
              />

              <LearningSessions sessions={learningSessions.slice(0, 3)} />
            </section>

            {/* CONFLICTS */}

            {data.conflicts?.length > 0 && (
              <Card className="border-[#f2d7d4] bg-[#fffafa] p-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 text-[#c75a4e]" size={18} />
                  <div>
                    <h3 className="text-[13px] font-semibold text-[#a4443b]">
                      Schedule conflicts detected
                    </h3>
                    {data.conflicts.map((conflict, index) => (
                      <p key={index} className="mt-1 text-[11px] text-[#8c615b]">
                        {conflict.batchNames?.join(" and ")} overlap on {formatDate(conflict.date)}.
                      </p>
                    ))}
                  </div>
                </div>
              </Card>
            )}
          </div>
        )}

        {/* BATCHES */}

        {activeTab === "batches" && (
          <div>
            <SectionTitle
              title="My batches"
              subtitle={`${batches.length} assigned batches`}
            />

            <div className="mb-4 flex max-w-md items-center gap-2 rounded-lg border border-[#eaeae7] bg-white px-3 py-2">
              <Search size={15} className="text-[#aaa9a2]" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search batches, courses or tools..."
                className="w-full bg-transparent text-[12px] outline-none placeholder:text-[#aaa9a2]"
              />
            </div>

            {filteredBatches.length ? (
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {filteredBatches.map(batch => {
                  const batchStudents = students.filter(
                    student => student.batchId === String(batch._id)
                  );

                  return (
                    <Card key={batch._id} className="p-5 transition hover:border-[#d5d5cf]">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#f1f1ef]">
                            <Layers size={18} className="text-[#65645e]" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="truncate text-[14px] font-semibold">
                              {batch.name}
                            </h3>
                            <p className="mt-1 text-[11px] text-[#999891]">
                              {batch.course?.name || "No course assigned"}
                            </p>
                          </div>
                        </div>

                        <Tag color={getStatusColor(batch.status)}>
                          {batch.status || "Active"}
                        </Tag>
                      </div>

                      <div className="mt-5 grid grid-cols-3 gap-3 border-y border-[#f0f0ed] py-4">
                        <div>
                          <p className="text-[19px] font-semibold">
                            {batchStudents.length}
                          </p>
                          <p className="text-[10px] text-[#999891]">Students</p>
                        </div>
                        <div>
                          <p className="text-[19px] font-semibold">
                            {batch.sessionCount || 0}
                          </p>
                          <p className="text-[10px] text-[#999891]">Sessions</p>
                        </div>
                        <div>
                          <p className="text-[19px] font-semibold">
                            {formatHours(batch.scheduledHours)}
                          </p>
                          <p className="text-[10px] text-[#999891]">Hours</p>
                        </div>
                      </div>

                      <div className="mt-4">
                        <p className="mb-2 text-[10px] font-medium uppercase tracking-wide text-[#aaa9a2]">
                          Assigned tools
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {batch.tools?.length ? batch.tools.map((tool, i) => (
                            <Tag key={tool._id || i} color="blue">
                              {tool.shortName || tool.name}
                            </Tag>
                          )) : (
                            <span className="text-[11px] text-[#aaa9a2]">No tools assigned</span>
                          )}
                        </div>
                      </div>

                      <div className="mt-4 flex items-center justify-between text-[11px] text-[#999891]">
                        <span>Started {formatDate(batch.startingDate)}</span>
                        <span>
                          {formatTime(batch.startingTime)} – {formatTime(batch.endingTime)}
                        </span>
                      </div>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <Card>
                <EmptyState message="No batches found." icon={Layers} />
              </Card>
            )}
          </div>
        )}

        {/* STUDENTS */}

        {activeTab === "students" && (
          <div>
            <SectionTitle
              title="Students database"
              subtitle={`${students.length} students across your batches`}
            />

            <div className="mb-4 flex max-w-md items-center gap-2 rounded-lg border border-[#eaeae7] bg-white px-3 py-2">
              <Search size={15} className="text-[#aaa9a2]" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search by student, phone, batch..."
                className="w-full bg-transparent text-[12px] outline-none placeholder:text-[#aaa9a2]"
              />
            </div>

            <Card className="overflow-hidden">
              {filteredStudents.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left">
                    <thead className="bg-[#f8f8f6]">
                      <tr className="text-[10px] font-medium uppercase tracking-wide text-[#999891]">
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3">Contact</th>
                        <th className="px-4 py-3">Batch</th>
                        <th className="px-4 py-3">Course</th>
                        <th className="px-4 py-3">Payment</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f0f0ed]">
                      {filteredStudents.map((student, index) => (
                        <tr
                          key={`${student.studentId}-${student.batchId}-${index}`}
                          className="transition hover:bg-[#fafaf9]"
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#eeede9] text-[10px] font-semibold">
                                {getInitials(student.name)}
                              </div>
                              <div>
                                <p className="text-[12px] font-medium">{student.name}</p>
                                <p className="mt-0.5 text-[10px] text-[#999891]">
                                  {student.email || "No email"}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[11px] text-[#77766f]">
                            {student.phone || "N/A"}
                          </td>
                          <td className="px-4 py-3 text-[11px]">
                            {student.batchName}
                          </td>
                          <td className="px-4 py-3 text-[11px] text-[#77766f]">
                            {student.courseName}
                          </td>
                          <td className="px-4 py-3">
                            <Tag color={getStatusColor(student.paymentStatus)}>
                              {student.paymentStatus || "N/A"}
                            </Tag>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState message="No students match your search." icon={Users} />
              )}
            </Card>
          </div>
        )}

        {/* TOOLS */}

        {activeTab === "tools" && (
          <div>
            <SectionTitle
              title="My tools"
              subtitle={`${tools.length} assigned tools`}
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {(data.toolWorkload || []).length ? (
                data.toolWorkload.map(tool => (
                  <Card key={tool._id} className="p-5 transition hover:border-[#d5d5cf]">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#f1f1ef]">
                        <Wrench size={18} className="text-[#65645e]" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate text-[13px] font-semibold">{tool.name}</h3>
                        <p className="text-[10px] text-[#999891]">
                          {tool.shortName || "Assigned tool"}
                        </p>
                      </div>
                    </div>

                    <div className="mt-5 grid grid-cols-3 gap-2 border-t border-[#f0f0ed] pt-4">
                      <div>
                        <p className="text-[19px] font-semibold">{tool.batchCount || 0}</p>
                        <p className="text-[10px] text-[#999891]">Batches</p>
                      </div>
                      <div>
                        <p className="text-[19px] font-semibold">{tool.sessionCount || 0}</p>
                        <p className="text-[10px] text-[#999891]">Sessions</p>
                      </div>
                      <div>
                        <p className="text-[19px] font-semibold">
                          {formatHours(tool.scheduledHours)}
                        </p>
                        <p className="text-[10px] text-[#999891]">Hours</p>
                      </div>
                    </div>
                  </Card>
                ))
              ) : (
                <div className="col-span-full">
                  <Card>
                    <EmptyState message="No tools assigned yet." icon={Wrench} />
                  </Card>
                </div>
              )}
            </div>
          </div>
        )}

        {/* LEARNING SESSIONS */}

        {activeTab === "learning" && (
          <div>
            <SectionTitle
              title="Learning sessions"
              subtitle="Track your assigned learning activities and progress"
            />

            <LearningSessions sessions={learningSessions} />
          </div>
        )}

        {/* FOOTER */}

        <footer className="mt-12 flex flex-wrap items-center justify-between gap-2 border-t border-[#eaeae7] py-5 text-[10px] text-[#aaa9a2]">
          <span>Trainer Workspace</span>
          <span>
            Last refreshed: {data.generatedAt
              ? new Date(data.generatedAt).toLocaleTimeString("en-IN", {
                  hour: "2-digit",
                  minute: "2-digit"
                })
              : "—"}
          </span>
        </footer>
      </main>
    </div>
  );
}
