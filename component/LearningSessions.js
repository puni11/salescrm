
"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  Plus,
  Search,
  Filter,
  MoreHorizontal,
  ChevronDown,
  ChevronRight,
  Calendar,
  Clock,
  Check,
  CheckCircle2,
  Circle,
  FileText,
  GraduationCap,
  X,
  Trash2,
  Pencil,
  Eye,
  Loader2,
  LayoutGrid,
  Table2,
  RefreshCw,
  ArrowUpRight,
} from "lucide-react";
import { toast } from "react-hot-toast";

const API = "/api/learning-sessions";
const TRAINERS_API = "/api/trainers";
const TOOLS_API = "/api/tools";

const isManager = (role) =>
  ["admin", "trainerManager"].includes(role);

const formatDate = (date) => {
  if (!date) return "—";

  return new Date(date).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const initialForm = {
  trainerId: "",
  toolId: "",
  startDate: "",
  endDate: "",
  status: "started",
  note: "",
};

function Status({ status }) {
  const completed = status === "completed";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs ${
        completed
          ? "bg-emerald-50 text-emerald-700"
          : "bg-amber-50 text-amber-700"
      }`}
    >
      {completed ? <CheckCircle2 size={13} /> : <Circle size={12} />}
      {completed ? "Completed" : "Started"}
    </span>
  );
}

function Property({ icon: Icon, label, children }) {
  return (
    <div className="grid grid-cols-[125px_1fr] items-center gap-3 py-2">
      <div className="flex items-center gap-2 text-sm text-gray-400">
        <Icon size={15} />
        {label}
      </div>
      <div className="min-w-0 text-sm text-gray-700">{children}</div>
    </div>
  );
}

function SessionEditor({
  session,
  trainers,
  tools,
  onClose,
  onSave,
  onComplete,
  manager,
  saving,
}) {
  const [form, setForm] = useState(initialForm);

  useEffect(() => {
    setForm(
      session
        ? {
            trainerId: session.trainerId || "",
            toolId: session.toolId || "",
            startDate: session.startDate
              ? new Date(session.startDate).toISOString().slice(0, 10)
              : "",
            endDate: session.endDate
              ? new Date(session.endDate).toISOString().slice(0, 10)
              : "",
            status: session.status || "started",
            note: session.note || "",
          }
        : initialForm
    );
  }, [session]);

  const update = (key, value) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const input =
    "w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-gray-400";

  const submit = (e) => {
    e.preventDefault();

    if (!form.trainerId || !form.toolId) {
      toast.error("Select a trainer and tool");
      return;
    }

    if (!form.startDate || !form.endDate) {
      toast.error("Select both dates");
      return;
    }

    if (form.endDate < form.startDate) {
      toast.error("End date cannot be before start date");
      return;
    }

    onSave(form);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/20 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-2xl flex-col overflow-hidden bg-white shadow-2xl">

        <div className="flex h-14 items-center justify-between border-b border-gray-100 px-5">
          <div className="flex items-center gap-2 text-sm text-gray-500">
            <BookOpen size={16} />
            Learning Sessions
            <ChevronRight size={14} />
            {session ? "Edit session" : "New session"}
          </div>

          <button onClick={onClose} className="p-2 text-gray-400 hover:text-black">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={submit} className="flex flex-1 flex-col overflow-hidden">

          <div className="flex-1 overflow-y-auto px-6 py-8 sm:px-10">

            <div className="mb-6">
              <span className="text-xs text-gray-400">LEARNING DOCUMENT</span>

              <h1 className="mt-3 text-3xl font-semibold tracking-tight text-gray-900">
                {session ? "Edit learning session" : "Untitled session"}
              </h1>

              <p className="mt-2 text-sm text-gray-400">
                Create a structured learning plan for a trainer.
              </p>
            </div>

            <div className="mb-8 border-y border-gray-100 py-3">
              <Property icon={GraduationCap} label="Trainer">
                {manager ? (
                  <select
                    className={input}
                    value={form.trainerId}
                    onChange={(e) => update("trainerId", e.target.value)}
                    required
                  >
                    <option value="">Select trainer</option>
                    {trainers.map((t) => (
                      <option key={t._id} value={t._id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                ) : session?.trainerName}
              </Property>

              <Property icon={BookOpen} label="Learning tool">
                {manager ? (
                  <select
                    className={input}
                    value={form.toolId}
                    onChange={(e) => update("toolId", e.target.value)}
                    required
                  >
                    <option value="">Select tool</option>
                    {tools.map((t) => (
                      <option key={t._id} value={t._id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                ) : session?.toolName}
              </Property>

              <Property icon={Calendar} label="Start date">
                {manager ? (
                  <input
                    type="date"
                    className={input}
                    value={form.startDate}
                    onChange={(e) => update("startDate", e.target.value)}
                    required
                  />
                ) : formatDate(session?.startDate)}
              </Property>

              <Property icon={Calendar} label="End date">
                {manager ? (
                  <input
                    type="date"
                    className={input}
                    min={form.startDate || undefined}
                    value={form.endDate}
                    onChange={(e) => update("endDate", e.target.value)}
                    required
                  />
                ) : formatDate(session?.endDate)}
              </Property>

              <Property icon={Clock} label="Status">
                {manager ? (
                  <select
                    className={input}
                    value={form.status}
                    onChange={(e) => update("status", e.target.value)}
                  >
                    <option value="started">Started</option>
                    <option value="completed">Completed</option>
                  </select>
                ) : (
                  <Status status={session?.status} />
                )}
              </Property>
            </div>

            <div>
              <div className="mb-3 flex items-center gap-2">
                <FileText size={17} className="text-gray-400" />
                <h3 className="text-sm font-semibold text-gray-800">
                  Learning notes
                </h3>
              </div>

              {manager ? (
                <textarea
                  rows={12}
                  maxLength={5000}
                  value={form.note}
                  onChange={(e) => update("note", e.target.value)}
                  placeholder="Add learning objectives, instructions, assignments, resources and expectations..."
                  className="w-full resize-none rounded-lg border border-gray-100 bg-gray-50/50 p-4 text-sm leading-7 text-gray-700 outline-none placeholder:text-gray-300 focus:border-gray-300"
                />
              ) : (
                <div className="min-h-40 whitespace-pre-wrap rounded-lg bg-gray-50 p-4 text-sm leading-7 text-gray-600">
                  {session?.note || "No learning notes added yet."}
                </div>
              )}

              {manager && (
                <p className="mt-2 text-right text-xs text-gray-400">
                  {form.note.length}/5000
                </p>
              )}
            </div>

            {session?.completedAt && (
              <p className="mt-6 text-xs text-emerald-700">
                Completed on {formatDate(session.completedAt)}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-gray-100 px-5 py-4">
            <span className="text-xs text-gray-400">
              {session ? "Last session details" : "New learning assignment"}
            </span>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50"
              >
                Close
              </button>

              {manager && (
                <button
                  disabled={saving}
                  type="submit"
                  className="flex items-center gap-2 rounded-md bg-gray-900 px-4 py-2 text-sm text-white hover:bg-black disabled:opacity-50"
                >
                  {saving && <Loader2 size={14} className="animate-spin" />}
                  {session ? "Save changes" : "Create session"}
                </button>
              )}

              {!manager && session?.status === "started" && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={onComplete}
                  className="flex items-center gap-2 rounded-md bg-emerald-600 px-4 py-2 text-sm text-white hover:bg-emerald-700"
                >
                  <Check size={15} />
                  Mark completed
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function LearningSessions({ role }) {
  const manager = isManager(role);
  const trainer = role === "trainer";

  const [sessions, setSessions] = useState([]);
  const [trainers, setTrainers] = useState([]);
  const [tools, setTools] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [trainerFilter, setTrainerFilter] = useState("");
  const [toolFilter, setToolFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [view, setView] = useState("table");
  const [editorOpen, setEditorOpen] = useState(false);
  const [selected, setSelected] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [menuOpen, setMenuOpen] = useState(null);

  const fetchSessions = useCallback(async () => {
    setLoading(true);

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "20",
      });

      if (search.trim()) params.set("search", search.trim());
      if (status) params.set("status", status);
      if (manager && trainerFilter) params.set("trainerId", trainerFilter);
      if (manager && toolFilter) params.set("toolId", toolFilter);
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);

      const response = await fetch(`${API}?${params}`, {
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to load sessions");
      }

      setSessions(result.data || []);
      setTotal(result.total ?? result.count ?? 0);
      setTotalPages(result.totalPages || 1);
    } catch (error) {
      toast.error(error.message);
      setSessions([]);
    } finally {
      setLoading(false);
    }
  }, [
    page,
    search,
    status,
    trainerFilter,
    toolFilter,
    startDate,
    endDate,
    manager,
  ]);

  const fetchOptions = useCallback(async () => {
    if (!manager) return;

    try {
      const [a, b] = await Promise.all([
        fetch(`${TRAINERS_API}?status=active`, { cache: "no-store" }),
        fetch(`${TOOLS_API}?status=active`, { cache: "no-store" }),
      ]);

      const [trainerResult, toolResult] = await Promise.all([
        a.json(),
        b.json(),
      ]);

      if (!a.ok || !trainerResult.success) {
        throw new Error(trainerResult.message || "Failed to load trainers");
      }

      if (!b.ok || !toolResult.success) {
        throw new Error(toolResult.message || "Failed to load tools");
      }

      setTrainers(trainerResult.data || []);
      setTools(toolResult.data || []);
    } catch (error) {
      toast.error(error.message);
    }
  }, [manager]);

  useEffect(() => {
    fetchOptions();
  }, [fetchOptions]);

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  const saveSession = async (form) => {
    setSaving(true);

    try {
      const response = await fetch(
        selected ? `${API}?id=${selected._id}` : API,
        {
          method: selected ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to save");
      }

      toast.success(result.message);
      setEditorOpen(false);
      setSelected(null);
      fetchSessions();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const completeSession = async () => {
    if (!selected) return;

    setSaving(true);

    try {
      const response = await fetch(`${API}?id=${selected._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "completed" }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to complete session");
      }

      toast.success("Learning session completed");
      setEditorOpen(false);
      setSelected(null);
      fetchSessions();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteSession = async () => {
    if (!deleteTarget) return;

    try {
      const response = await fetch(`${API}?id=${deleteTarget._id}`, {
        method: "DELETE",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Delete failed");
      }

      toast.success("Session deleted");
      setDeleteTarget(null);
      setMenuOpen(null);
      fetchSessions();
    } catch (error) {
      toast.error(error.message);
    }
  };

  const openNew = () => {
    setSelected(null);
    setEditorOpen(true);
  };

  const openSession = (item) => {
    setSelected(item);
    setEditorOpen(true);
  };

  const clearFilters = () => {
    setSearch("");
    setStatus("");
    setTrainerFilter("");
    setToolFilter("");
    setStartDate("");
    setEndDate("");
    setPage(1);
  };

  const hasFilters =
    search || status || trainerFilter || toolFilter || startDate || endDate;

  const startedCount = sessions.filter(
    (s) => s.status === "started"
  ).length;

  const completedCount = sessions.filter(
    (s) => s.status === "completed"
  ).length;

  const grouped = [
    {
      title: "In progress",
      status: "started",
      items: sessions.filter((s) => s.status === "started"),
    },
    {
      title: "Completed",
      status: "completed",
      items: sessions.filter((s) => s.status === "completed"),
    },
  ];

  return (
    <div className="min-h-screen bg-white text-gray-900">

   

      <div className="px-4 py-8 sm:px-8 lg:px-12">

        {/* Breadcrumb */}
        <div className="mb-8 flex items-center gap-2 text-xs text-gray-400">
          <span>Workspace</span>
          <ChevronRight size={12} />
          <span>Training</span>
          <ChevronRight size={12} />
          <span className="text-gray-700">Learning Sessions</span>
        </div>

        {/* Page heading */}
        <div className="mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">

          <div>

            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Learning Sessions
            </h1>

            <p className="mt-2 text-sm text-gray-400">
              {manager
                ? "Manage trainer assignments, learning timelines and progress."
                : "Your assigned learning plans, notes and progress."}
            </p>
          </div>

          {manager && (
            <button
              onClick={openNew}
              className="flex items-center justify-center gap-2 rounded-md bg-gray-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-black"
            >
              <Plus size={16} />
              New session
            </button>
          )}
        </div>

        {/* Overview properties */}
        <div className="mb-8 flex flex-wrap gap-x-8 gap-y-3 border-y border-gray-100 py-4">
          <div className="flex items-center gap-2 text-sm text-gray-500">
            <BookOpen size={15} className="text-gray-400" />
            <span>Total</span>
            <span className="font-semibold text-gray-900">{total}</span>
          </div>

          <div className="flex items-center gap-2 text-sm text-gray-500">
            <Circle size={13} className="text-amber-500" />
            <span>Started</span>
            <span className="font-semibold text-gray-900">{startedCount}</span>
          </div>

          <div className="flex items-center gap-2 text-sm text-gray-500">
            <CheckCircle2 size={15} className="text-emerald-600" />
            <span>Completed</span>
            <span className="font-semibold text-gray-900">{completedCount}</span>
          </div>
        </div>

        {/* Database toolbar */}
        <div className="mb-3 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">

          <div className="flex items-center gap-1">
            <button
              onClick={() => setView("table")}
              className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm ${
                view === "table"
                  ? "bg-gray-100 font-medium text-gray-900"
                  : "text-gray-400 hover:bg-gray-50"
              }`}
            >
              <Table2 size={15} />
              Table
            </button>

            <button
              onClick={() => setView("board")}
              className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm ${
                view === "board"
                  ? "bg-gray-100 font-medium text-gray-900"
                  : "text-gray-400 hover:bg-gray-50"
              }`}
            >
              <LayoutGrid size={15} />
              Board
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">

            <div className="relative">
              <Search
                size={15}
                className="absolute left-3 top-2.5 text-gray-400"
              />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search..."
                className="w-36 rounded-md border border-gray-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-gray-400 sm:w-48"
              />
            </div>

            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-gray-200 px-3 py-2 text-sm text-gray-600 outline-none"
            >
              <option value="">All statuses</option>
              <option value="started">Started</option>
              <option value="completed">Completed</option>
            </select>

            {manager && (
              <>
                <select
                  value={trainerFilter}
                  onChange={(e) => {
                    setTrainerFilter(e.target.value);
                    setPage(1);
                  }}
                  className="max-w-36 rounded-md border border-gray-200 px-2 py-2 text-sm text-gray-600 outline-none"
                >
                  <option value="">All trainers</option>
                  {trainers.map((t) => (
                    <option key={t._id} value={t._id}>
                      {t.name}
                    </option>
                  ))}
                </select>

                <select
                  value={toolFilter}
                  onChange={(e) => {
                    setToolFilter(e.target.value);
                    setPage(1);
                  }}
                  className="max-w-36 rounded-md border border-gray-200 px-2 py-2 text-sm text-gray-600 outline-none"
                >
                  <option value="">All tools</option>
                  {tools.map((t) => (
                    <option key={t._id} value={t._id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </>
            )}

            <button
              onClick={() => setMenuOpen(menuOpen === "filters" ? null : "filters")}
              className="flex items-center gap-2 rounded-md border border-gray-200 px-3 py-2 text-sm text-gray-600 hover:bg-gray-50"
            >
              <Filter size={14} />
              Dates
              <ChevronDown size={13} />
            </button>
          </div>
        </div>

        {/* Date filters */}
        {menuOpen === "filters" && (
          <div className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 bg-gray-50 p-4">
            <div>
              <label className="mb-1 block text-xs text-gray-500">Start from</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPage(1);
                }}
                className="rounded-md border border-gray-200 bg-white px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-gray-500">Start to</label>
              <input
                type="date"
                min={startDate || undefined}
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPage(1);
                }}
                className="rounded-md border border-gray-200 bg-white px-3 py-2 text-sm"
              />
            </div>

            <button
              onClick={clearFilters}
              className="rounded-md px-3 py-2 text-sm text-gray-500 hover:bg-white"
            >
              Clear all
            </button>
          </div>
        )}

        {hasFilters && (
          <div className="mb-3 flex items-center gap-2 text-xs text-gray-400">
            Filters applied
            <button
              onClick={clearFilters}
              className="text-gray-700 underline"
            >
              Clear
            </button>
          </div>
        )}

        {/* Database table */}
        {loading ? (
          <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-gray-400">
            <Loader2 size={18} className="animate-spin" />
            Loading database...
          </div>
        ) : sessions.length === 0 ? (
          <div className="flex min-h-72 flex-col items-center justify-center border-y border-gray-100 text-center">
            <BookOpen size={30} className="mb-3 text-gray-300" />
            <h3 className="text-sm font-medium">No sessions found</h3>
            <p className="mt-1 text-sm text-gray-400">
              {hasFilters
                ? "Try clearing your filters."
                : "Learning sessions will appear here."}
            </p>

            {manager && (
              <button
                onClick={openNew}
                className="mt-4 flex items-center gap-2 text-sm text-gray-600 hover:text-black"
              >
                <Plus size={15} />
                Create your first session
              </button>
            )}
          </div>
        ) : view === "table" ? (
          <div className="overflow-x-auto border-y border-gray-100">
            <table className="w-full min-w-[850px] border-collapse text-left">
              <thead>
                <tr className="border-b border-gray-100 text-xs text-gray-400">
                  <th className="px-3 py-3 font-medium">Name</th>
                  {manager && (
                    <th className="px-3 py-3 font-medium">Trainer</th>
                  )}
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 font-medium">Start date</th>
                  <th className="px-3 py-3 font-medium">End date</th>
                  <th className="px-3 py-3 font-medium">Notes</th>
                  <th className="w-12 px-2 py-3"></th>
                </tr>
              </thead>

              <tbody>
                {sessions.map((item) => (
                  <tr
                    key={item._id}
                    onClick={() => openSession(item)}
                    className="group cursor-pointer border-b border-gray-50 transition hover:bg-gray-50"
                  >
                    <td className="px-3 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="rounded-md bg-gray-100 p-2 text-gray-500">
                          <BookOpen size={15} />
                        </div>
                        <div>
                          <p className="text-sm font-medium text-gray-800">
                            {item.toolName || "Untitled"}
                          </p>
                          <p className="mt-0.5 text-xs text-gray-400">
                            Learning session
                          </p>
                        </div>
                      </div>
                    </td>

                    {manager && (
                      <td className="px-3 py-3.5 text-sm text-gray-600">
                        {item.trainerName}
                      </td>
                    )}

                    <td className="px-3 py-3.5">
                      <Status status={item.status} />
                    </td>

                    <td className="px-3 py-3.5 text-sm text-gray-500">
                      {formatDate(item.startDate)}
                    </td>

                    <td className="px-3 py-3.5 text-sm text-gray-500">
                      {formatDate(item.endDate)}
                    </td>

                    <td className="max-w-48 px-3 py-3.5">
                      <p className="truncate text-sm text-gray-400">
                        {item.note || "—"}
                      </p>
                    </td>

                    <td className="relative px-2 py-3.5">
                      {manager && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setMenuOpen(menuOpen === item._id ? null : item._id);
                          }}
                          className="rounded-md p-2 text-gray-300 opacity-0 hover:bg-gray-200 hover:text-gray-700 group-hover:opacity-100"
                        >
                          <MoreHorizontal size={17} />
                        </button>
                      )}

                      {menuOpen === item._id && manager && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-5 top-10 z-20 w-40 rounded-lg border border-gray-200 bg-white p-1 shadow-xl"
                        >
                          <button
                            onClick={() => {
                              setMenuOpen(null);
                              openSession(item);
                            }}
                            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-gray-600 hover:bg-gray-50"
                          >
                            <Pencil size={14} />
                            Edit
                          </button>

                          <button
                            onClick={() => {
                              setMenuOpen(null);
                              setDeleteTarget(item);
                            }}
                            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-red-600 hover:bg-red-50"
                          >
                            <Trash2 size={14} />
                            Delete
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 border-y border-gray-100 bg-gray-50/50 p-4 md:grid-cols-2">
            {grouped.map((group) => (
              <div key={group.status}>
                <div className="mb-3 flex items-center gap-2">
                  <Status status={group.status} />
                  <span className="text-xs text-gray-400">
                    {group.items.length}
                  </span>
                </div>

                <div className="space-y-3">
                  {group.items.map((item) => (
                    <div
                      key={item._id}
                      onClick={() => openSession(item)}
                      className="cursor-pointer rounded-lg border border-gray-200 bg-white p-4 transition hover:border-gray-400"
                    >
                      <div className="flex items-center justify-between">
                        <BookOpen size={17} className="text-gray-400" />
                        <ArrowUpRight size={15} className="text-gray-300" />
                      </div>

                      <h3 className="mt-4 text-sm font-semibold">
                        {item.toolName}
                      </h3>

                      {manager && (
                        <p className="mt-1 text-xs text-gray-400">
                          {item.trainerName}
                        </p>
                      )}

                      <div className="mt-4 border-t border-gray-100 pt-3 text-xs text-gray-400">
                        {formatDate(item.startDate)} – {formatDate(item.endDate)}
                      </div>
                    </div>
                  ))}

                  {group.items.length === 0 && (
                    <div className="rounded-lg border border-dashed border-gray-200 p-8 text-center text-xs text-gray-400">
                      No sessions here
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {!loading && total > 0 && (
          <div className="flex items-center justify-between py-4 text-xs text-gray-400">
            <span>{total} records</span>
            <div className="flex items-center gap-3">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="disabled:opacity-30"
              >
                Previous
              </button>
              <span>{page} / {totalPages}</span>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="disabled:opacity-30"
              >
                Next
              </button>
            </div>
          </div>
        )}

        <div className="mt-8 flex items-center gap-2 text-xs text-gray-300">
          <BookOpen size={14} />
          Learning Sessions Database
          <span>·</span>
          Updated workspace
        </div>
      </div>

      {/* Notion-style editor */}
      {editorOpen && (
        <SessionEditor
          session={selected}
          trainers={trainers}
          tools={tools}
          manager={manager}
          saving={saving}
          onClose={() => {
            setEditorOpen(false);
            setSelected(null);
          }}
          onSave={saveSession}
          onComplete={completeSession}
        />
      )}

      {/* Delete confirmation */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-sm rounded-xl border border-gray-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold">Delete session?</h3>
            <p className="mt-2 text-sm leading-6 text-gray-500">
              This will permanently delete the {deleteTarget.toolName} learning session.
            </p>

            <div className="mt-6 flex justify-end gap-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className="rounded-md border border-gray-200 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                onClick={deleteSession}
                className="rounded-md bg-red-600 px-4 py-2 text-sm text-white hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
