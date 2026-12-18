'use client'
import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Search, Filter, X, RefreshCw, AlertCircle, ChevronLeft, ChevronRight,
  TrendingUp, TrendingDown, Minus, Activity, Clock,
  PhoneIncoming, PhoneOutgoing, PhoneMissed, UserMinus,
  User, Calendar, Phone, BookOpen,
  Smartphone,
  Headphones,
  PhoneOffIcon,
} from "lucide-react";
import BackButton from "@/lib/BackButton";
import { fetchCounsellors, fetchCourse } from "@/lib/helper/helper";
import BulkWhatsAppModal from "@/component/BulkWhatsAppModal";
import LeadAdd from "@/component/LeadAdd";

const PROFILES = ["student", "fresher", "professional", "business", "other"];

/* ---------- Notion-style tokens ---------- */
const FONT =
  'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, "Apple Color Emoji", Arial, sans-serif';
const BORDER = "border-[rgba(55,53,47,0.09)]";
const BORDER_STRONG = "border-[rgba(55,53,47,0.16)]";
const MUTED = "text-[rgba(55,53,47,0.65)]";
const FAINT = "text-[rgba(55,53,47,0.5)]";
const HOVER = "hover:bg-[rgba(55,53,47,0.06)]";

const TAG = {
  gray: "bg-[#e3e2e0] text-[#32302c]",
  green: "bg-[#dbeddb] text-[#1c3829]",
  blue: "bg-[#d3e5ef] text-[#183347]",
  red: "bg-[#ffe2dd] text-[#5d1715]",
  orange: "bg-[#fadec9] text-[#49290e]",
  purple: "bg-[#e8deee] text-[#412454]",
};

const CALL_TYPES = ["Inbound", "Outbound", "Missed"];
const CALL_TYPE_TAG = {
  INCOMING: { label: "Inbound", color: "green" },
  OUTGOING: { label: "Outbound", color: "blue" },
  MISSED: { label: "Missed", color: "red" },
};

/* ---------- Hooks / helpers ---------- */
function useDebounce(value, delay) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

// Returns { data, error } on a response, { unauthorized } on 401/403
const apiRequest = async (url, options = {}) => {
  try {
    const res = await fetch(url, {
      ...options,
      headers: { "Content-Type": "application/json", ...options.headers },
    });
    if (res.status === 401 || res.status === 403) return { unauthorized: true };
    const data = await res.json();
    return { data, error: !res.ok };
  } catch (err) {
    if (err.name === "AbortError") return { aborted: true, error: true };
    console.error("API Error:", err);
    return { error: true, message: err.message };
  }
};

// Last 10 digits of a phone number, used to match numbers across formats
const last10 = (p) => String(p || "").replace(/\D/g, "").slice(-10);

const formatDuration = (seconds) => {
  if (!seconds && seconds !== 0) return "N/A";
  return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
};

const formatTime2 = (seconds = 0) => {
  const totalSeconds = Math.floor(Number(seconds) || 0);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
};

const formatTime = (totalSeconds) => {
  if (!totalSeconds) return "0m 0s";
  return `${Math.floor(totalSeconds / 60)}m ${Math.round(totalSeconds % 60)}s`;
};

const getDaysAgoSkippingSunday = (start, days) => {
  const d = new Date(start);
  let count = 0;
  while (count < days) {
    d.setDate(d.getDate() - 1);
    if (d.getDay() !== 0) count++;
  }
  return d;
};

const trendWindowLabel = (fromDate, toDate) => {
  const opts = { month: "short", day: "numeric" };
  if (fromDate || toDate) {
    const f = fromDate ? new Date(fromDate).toLocaleDateString("en-US", opts) : "Start";
    const t = toDate ? new Date(toDate).toLocaleDateString("en-US", opts) : "Today";
    return `Selected: ${f} – ${t}`;
  }
  const now = new Date();
  const start = getDaysAgoSkippingSunday(now, 4);
  return `${start.toLocaleDateString("en-US", opts)} – ${now.toLocaleDateString("en-US", opts)}`;
};

/* ---------- Small components (defined outside so they don't remount) ---------- */
const Tag = ({ color = "gray", children }) => (
  <span
    className={`inline-flex items-center rounded px-1.5 text-[13px] leading-[20px] whitespace-nowrap ${TAG[color]}`}
  >
    {children}
  </span>
);

const TrendLine = ({ trend, label }) => {
  if (trend === undefined || trend === null) return null;
  const up = trend > 0;
  const down = trend < 0;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-xs">
      <span
        className={`inline-flex items-center gap-0.5 font-medium ${
          up ? "text-[#0f7b6c]" : down ? "text-[#e03e3e]" : FAINT
        }`}
      >
        {up ? <TrendingUp size={12} /> : down ? <TrendingDown size={12} /> : <Minus size={12} />}
        {Math.abs(trend)}%
      </span>
      <span className={FAINT}>{label}</span>
    </div>
  );
};

const STAT_CARDS = [
  { key: "totalCalls", label: "Total calls", icon: Activity },
  { key: "averageCallTime", label: "Avg. call time", icon: Clock, format: formatTime },
  { key: "totalCallTime", label: "Total Call Timing", icon: Activity, format: formatTime2 },
  { key: "incomingCalls", label: "Incoming", icon: PhoneIncoming },
  { key: "outgoingCalls", label: "Outgoing", icon: PhoneOutgoing },
  { key: "missedCalls", label: "Missed", icon: PhoneMissed },
  { key: "rejectedCalls", label: "Rejected", icon: PhoneOffIcon },
  { key: "otherCalls", label: "Call Drop", icon: Phone },
  { key: "unregisteredCalls", label: "Unregistered", icon: UserMinus },
];

const Th = ({ icon: Icon, children }) => (
  <th className={`px-2 py-1.5 text-[13px] font-normal whitespace-nowrap ${FAINT}`}>
    <span className="inline-flex items-center gap-1.5">
      <Icon size={14} />
      {children}
    </span>
  </th>
);

/* ---------- Page ---------- */
export default function CallLogsPage({ id, session }) {
  const today = new Date().toLocaleDateString("en-CA");

  // rawLogs = exactly what the API returned. `logs` (below) adds leads created this session.
  const [rawLogs, setLogs] = useState([]);
  const [createdLeads, setCreatedLeads] = useState({}); // keyed by last 10 digits of phone

  const [loading, setLoading] = useState(true); // logs request only
  const [error, setError] = useState(false);
  const [unauthorized, setUnauthorized] = useState(false);
  const [counsellors, setCounsellors] = useState([]);
  const [courses, setCourses] = useState([]);
  const [stats, setStats] = useState(null);
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false);
  const [selectedLogIds, setSelectedLogIds] = useState([]);
  const [isBulkWhatsAppOpen, setIsBulkWhatsAppOpen] = useState(false);
  const [isAddLeadOpen, setIsAddLeadOpen] = useState(false);
  const [newLeadMobile, setNewLeadMobile] = useState("");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 500);

  const [courseFilter, setCourseFilter] = useState("");
  const [callTypeFilter, setCallTypeFilter] = useState("");
  const [selectedCounsellor, setSelectedCounsellor] = useState("");
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);

  const pageSize = 20;

  // Fill in lead details for calls whose lead was just created, so the row
  // stops showing "Unknown / Not registered" even if the API can't match it yet.
  const logs = useMemo(
    () =>
      rawLogs.map((log) => {
        if (log.lead?.name) return log;
        const key = last10(log.phone || log.lead?.phone || log.lead?.mobile);
        const created = key ? createdLeads[key] : null;
        return created ? { ...log, lead: { ...(log.lead || {}), ...created } } : log;
      }),
    [rawLogs, createdLeads]
  );

  // Used to ignore responses from older requests
  const reqRef = useRef(0);
  const abortRef = useRef(null);

  useEffect(() => {
    if (!id) fetchCounsellors(setCounsellors, () => {});
  }, [id]);

  useEffect(() => {
    fetchCourse(setCourses, () => {});
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  const fetchLogs = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const reqId = ++reqRef.current;

    setLoading(true);
    setError(false);

    try {
      const params = new URLSearchParams({
        page,
        pageSize,
        search: debouncedSearch,
        ...(fromDate && { from: fromDate }),
        ...(toDate && { to: toDate }),
        ...(courseFilter && { course: courseFilter }),
        ...(callTypeFilter && { callType: callTypeFilter }),
        ...(selectedCounsellor && { counsellor: selectedCounsellor }),
      });

      const url = id
        ? `/api/call-logs/${id}?${params.toString()}`
        : `/api/call-logs?${params.toString()}`;

      const res = await apiRequest(url, { signal: controller.signal });
      if (reqId !== reqRef.current) return; // a newer request took over

      if (res.unauthorized) {
        setUnauthorized(true);
        return;
      }

      if (!res.error && res.data?.success) {
        setLogs(res.data.data || []);
        setPages(res.data.totalPages || 0);
        setStats(res.data.stats || null);
      } else {
        setLogs([]);
        setError(true);
      }
    } catch (err) {
      if (reqId === reqRef.current) {
        console.error("Failed to fetch logs", err);
        setLogs([]);
        setError(true);
      }
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    setSelectedLogIds([]);
  }, [page, debouncedSearch, callTypeFilter, courseFilter, selectedCounsellor, fromDate, toDate]);

  useEffect(() => {
    fetchLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, debouncedSearch, callTypeFilter, courseFilter, selectedCounsellor, fromDate, toDate]);

  // Reset page in the same event that changes a filter -> only one request fires
  const onFilter = (setter) => (e) => {
    setter(e.target.value);
    setPage(1);
  };

  const hasFilters = Boolean(
    search || courseFilter || callTypeFilter || selectedCounsellor || fromDate || toDate
  );

  const clearFilters = () => {
    setSearch("");
    setCourseFilter("");
    setCallTypeFilter("");
    setSelectedCounsellor("");
    setFromDate(today);
    setToDate(today);
    setPage(1);
  };

  const windowLabel = trendWindowLabel(fromDate, toDate);

  // Bulk selection applies to the currently visible page of call logs.
  const getLogId = (log) => String(log?._id || log?.id || "");
  const selectableLogIds = logs.map(getLogId).filter(Boolean);

  const allVisibleSelected =
    selectableLogIds.length > 0 &&
    selectableLogIds.every((logId) => selectedLogIds.includes(logId));

  const toggleLogSelection = (logId) => {
    const key = String(logId);
    if (!key) return;

    setSelectedLogIds((current) =>
      current.includes(key)
        ? current.filter((item) => item !== key)
        : [...current, key]
    );
  };

  const toggleSelectVisible = () => {
    setSelectedLogIds((current) =>
      allVisibleSelected
        ? current.filter((item) => !selectableLogIds.includes(item))
        : [...new Set([...current, ...selectableLogIds])]
    );
  };

  /* ---------- Add lead ---------- */
  const handleAddLead = async (newLeadData) => {
    try {
      // API does new ObjectId(counsellor), so it needs the counsellor's _id.
      // When opened from a counsellor's own page (id set), fall back to the logged-in user.
      const rawCounsellor =
        newLeadData.counsellor || (id ? session?.user?.id || session?.user?._id : "");

      if (!newLeadData.name || !newLeadData.phone || !rawCounsellor) {
        alert("Please fill all required fields.");
        return;
      }

      // If LeadAdd sent a name instead of an id, convert it using the counsellors list
      const value = String(rawCounsellor);
      const found = counsellors.find(
        (c) => String(c.id || c._id) === value || c.name === value
      );
      const counsellorId = found ? String(found.id || found._id) : value;

      const phoneToSave = String(newLeadData.phone || newLeadMobile).trim();

      setLoading(true);

      const formattedData = {
        ...newLeadData,
        phone: phoneToSave,
        counsellor: counsellorId,
        consent: newLeadData.consent === true || newLeadData.consent === "on",
      };

      const res = await apiRequest("/api/contact/admin", {
        method: "POST",
        body: JSON.stringify(formattedData),
      });

      if (res.unauthorized) {
        throw new Error("You don't have permission to add leads.");
      }

      // apiRequest returns { data, error }, so success lives at res.data.success
      if (res.error || !res.data?.success) {
        const apiMessage =
          res.data?.message ||
          (typeof res.data?.error === "string" ? res.data.error : "") ||
          res.message;
        throw new Error(apiMessage || "Failed to create lead.");
      }

      // Show the new lead on every matching call row right away
      setCreatedLeads((prev) => ({
        ...prev,
        [last10(phoneToSave)]: {
          name: formattedData.name,
          email: formattedData.email || "",
          course: formattedData.course || "",
          phone: phoneToSave,
          status: "New Lead",
        },
      }));

      setIsAddLeadOpen(false);
      setNewLeadMobile("");
      await fetchLogs();
    } catch (err) {
      console.error("Add lead error:", err);
      alert(err.message || "Failed to create lead.");
    } finally {
      setLoading(false);
    }
  };

  // Send one message per unique phone number, even if multiple calls exist.
  const selectedRecipients = (() => {
    const selected = logs.filter((log) =>
      selectedLogIds.includes(String(log._id))
    );
    const unique = new Map();

    selected.forEach((log) => {
      const lead = log.lead || {};
      const phone = String(log.phone || lead.phone || lead.mobile || "").trim();
      const normalizedPhone = phone.replace(/\D/g, "");
      if (!normalizedPhone) return;

      unique.set(normalizedPhone, {
        id: String(log._id),
        name: lead.name || log.name || "",
        phone,
        email: lead.email || "",
        course: lead.course || "",
        status: lead.status || "",
        counsellor: log.counsellorName || "",
      });
    });

    return [...unique.values()];
  })();

  const closeBulkWhatsApp = () => setIsBulkWhatsAppOpen(false);

  const handleBulkWhatsAppDone = () => {
    setSelectedLogIds([]);
    setIsBulkWhatsAppOpen(false);
  };

  /* ---------- Filters ---------- */
  const fieldClasses = `h-8 rounded-md border ${BORDER_STRONG} bg-white px-2 text-[13px] text-[#37352f] outline-none transition-colors ${HOVER} focus:ring-2 focus:ring-[#2383e2]/40`;

  const renderFilters = (isMobile = false) => {
    const wrap = isMobile ? "flex flex-col gap-1.5" : "flex items-center";
    const Label = ({ text }) =>
      isMobile ? <label className={`text-xs ${FAINT}`}>{text}</label> : null;

    return (
      <>
        <div className={wrap}>
          <Label text="Date range" />
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              aria-label="From date"
              value={fromDate}
              onChange={onFilter(setFromDate)}
              className={`${fieldClasses} ${isMobile ? "flex-1" : ""}`}
            />
            <span className={`text-[13px] ${FAINT}`}>to</span>
            <input
              type="date"
              aria-label="To date"
              value={toDate}
              onChange={onFilter(setToDate)}
              className={`${fieldClasses} ${isMobile ? "flex-1" : ""}`}
            />
          </div>
        </div>

        <div className={wrap}>
          <Label text="Call type" />
          <select value={callTypeFilter} onChange={onFilter(setCallTypeFilter)} className={fieldClasses}>
            <option value="">All call types</option>
            {CALL_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>

        <div className={wrap}>
          <Label text="Course" />
          <select value={courseFilter} onChange={onFilter(setCourseFilter)} className={fieldClasses}>
            <option value="">All courses</option>
            {courses.map((item) => (
              <option key={item._id} value={item.name}>
                {item.name}
              </option>
            ))}
          </select>
        </div>

        {!id && (
          <div className={wrap}>
            <Label text="Counsellor" />
            <select value={selectedCounsellor} onChange={onFilter(setSelectedCounsellor)} className={fieldClasses}>
              <option value="">All counsellors</option>
              {counsellors.map((c) => (
                <option key={c.id || c.name} value={c.name}>{c.name}</option>
              ))}
            </select>
          </div>
        )}
      </>
    );
  };

  /* ---------- Unauthorized ---------- */
  if (unauthorized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white" style={{ fontFamily: FONT }}>
        <div className="text-center">
          <AlertCircle className="mx-auto mb-3 h-10 w-10 text-[#e03e3e]" />
          <h1 className="text-xl font-semibold text-[#37352f]">Access denied</h1>
          <p className={`mt-1 text-sm ${MUTED}`}>You don&apos;t have permission to view this page.</p>
        </div>
      </div>
    );
  }

  /* ---------- Render ---------- */
  return (
    <div className="min-h-screen bg-white text-[#37352f]">
      <div className="mx-auto w-full px-4 pb-20 pt-4 sm:px-10 lg:px-8">
        {/* Top bar */}
        <div className="flex items-center gap-2">
          <BackButton />
          <button
            onClick={fetchLogs}
            disabled={loading}
            className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[13px] ${MUTED} transition-colors ${HOVER} disabled:opacity-50`}
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>
        <h1 className="mt-3 text-[28px] font-bold leading-[1.2] tracking-[-0.01em]">Call logs</h1>
        <p className={`mt-1 text-[15px] ${MUTED}`}>View and monitor all calling activity.</p>

        {/* Stats strip */}
        <div className={`mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-md border ${BORDER} bg-[rgba(55,53,47,0.09)] md:grid-cols-3 xl:grid-cols-5`}>
          {STAT_CARDS.map(({ key, label, icon: Icon, format }) => {
            const s = stats?.[key];
            return (
              <div key={key} className="bg-white px-4 py-3.5">
                <div className={`flex items-center gap-1.5 text-[12px] ${MUTED}`}>
                  <Icon size={14} />
                  {label}
                </div>
                {stats ? (
                  <>
                    <div className="mt-1.5 text-[24px] font-semibold leading-8 tracking-tight">
                      {format ? format(s?.count || 0) : s?.count || 0}
                    </div>
                    <TrendLine trend={s?.trend} label={windowLabel} />
                  </>
                ) : (
                  <div className="mt-2 animate-pulse space-y-2">
                    <div className="h-7 w-16 rounded bg-[rgba(55,53,47,0.08)]" />
                    <div className="h-3 w-24 rounded bg-[rgba(55,53,47,0.06)]" />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Toolbar */}
        <div className={`mt-8 flex flex-wrap items-center gap-2 border-b ${BORDER} pb-2`}>
          <div className="hidden flex-wrap items-center gap-2 md:flex">
            {renderFilters(false)}
            {hasFilters && (
              <button
                onClick={clearFilters}
                className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-[13px] text-[#e03e3e] transition-colors hover:bg-[#ffe2dd]/60"
              >
                <X size={14} />
                Clear
              </button>
            )}
          </div>

          <div className="flex w-full items-center gap-2 md:ml-auto md:w-auto">
            <div className="relative w-full md:w-64">
              <Search size={15} className={`absolute left-2.5 top-1/2 -translate-y-1/2 ${FAINT}`} />
              <input
                type="text"
                placeholder="Search phone, name, email…"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className={`h-8 w-full rounded-md border ${BORDER_STRONG} bg-[rgba(55,53,47,0.03)] pl-8 pr-2 text-[13px] outline-none transition-colors placeholder:text-[rgba(55,53,47,0.4)] focus:bg-white focus:ring-2 focus:ring-[#2383e2]/40`}
              />
            </div>
            <button
              onClick={() => setIsMobileFiltersOpen(true)}
              aria-label="Open filters"
              className={`relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border ${BORDER_STRONG} ${MUTED} transition-colors ${HOVER} md:hidden`}
            >
              <Filter size={15} />
              {hasFilters && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#2383e2]" />}
            </button>
          </div>
        </div>

        {/* Bulk selection actions */}
        {selectedLogIds.length > 0 && (
          <div className="my-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#128C7E]/20 bg-[#128C7E]/5 px-4 py-3">
            <div className="text-sm font-medium text-[#128C7E]">
              {selectedLogIds.length} call logs selected
              <span className="ml-2 text-xs font-normal text-gray-500">
                ({selectedRecipients.length} unique recipients)
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedLogIds([])}
                className="rounded-md border border-gray-200 bg-white px-3 py-2 text-sm hover:bg-gray-50"
              >
                Clear selection
              </button>
              <button
                type="button"
                onClick={() => setIsBulkWhatsAppOpen(true)}
                disabled={selectedRecipients.length === 0}
                className="rounded-md bg-[#128C7E] px-4 py-2 text-sm font-medium text-white hover:bg-[#0e7166] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Send Bulk WhatsApp
              </button>
            </div>
          </div>
        )}

        {/* Table */}
        <div className={`mt-3 overflow-hidden rounded-lg border ${BORDER}`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] table-fixed text-left text-sm">
              <colgroup>
                <col style={{ width: "44px" }} />
                <col style={{ width: "220px" }} />
                <col style={{ width: "150px" }} />
                <col style={{ width: "165px" }} />
                <col style={{ width: "150px" }} />
                <col style={{ width: "170px" }} />
                <col style={{ width: "170px" }} />
              </colgroup>

              <thead className="bg-[#fafafa]">
                <tr className={`border-b ${BORDER}`}>
                  <th className="px-3 py-3">
                    <input
                      type="checkbox"
                      aria-label="Select all call logs on this page"
                      checked={allVisibleSelected}
                      onChange={toggleSelectVisible}
                      disabled={!logs.length || loading}
                      className="h-4 w-4 cursor-pointer accent-[#128C7E] disabled:cursor-not-allowed"
                    />
                  </th>
                  <Th icon={User}>Lead</Th>
                  <Th icon={Smartphone}>Mobile</Th>
                  <Th icon={Calendar}>Call time</Th>
                  <Th icon={Phone}>Type &amp; duration</Th>
                  <Th icon={BookOpen}>Course</Th>
                  <Th icon={Headphones}>Counsellor</Th>
                </tr>
              </thead>

              <tbody>
                {loading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <tr key={i} className={`animate-pulse border-b ${BORDER}`}>
                      {Array.from({ length: 7 }).map((__, j) => (
                        <td key={j} className="px-3 py-4">
                          <div className="h-4 w-24 rounded bg-[rgba(55,53,47,0.08)]" />
                          <div className="mt-2 h-3 w-16 rounded bg-[rgba(55,53,47,0.06)]" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : error ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-16 text-center">
                      <AlertCircle className="mx-auto mb-2 h-6 w-6 text-[#e03e3e]" />
                      <p className="text-[15px] font-medium">Couldn&apos;t load call logs</p>
                      <p className={`mt-1 text-[13px] ${MUTED}`}>
                        Check your connection and try again.
                      </p>
                      <button
                        type="button"
                        onClick={fetchLogs}
                        className={`mt-3 inline-flex h-8 items-center gap-1.5 rounded-md border ${BORDER_STRONG} px-3 text-[13px] transition-colors ${HOVER}`}
                      >
                        <RefreshCw size={13} />
                        Try again
                      </button>
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-16 text-center">
                      <p className="text-[15px] font-medium">No call logs found</p>
                      <p className={`mt-1 text-[13px] ${MUTED}`}>
                        {hasFilters
                          ? "Try changing or clearing your filters."
                          : "New calls will appear here."}
                      </p>
                      {hasFilters && (
                        <button
                          type="button"
                          onClick={clearFilters}
                          className={`mt-3 inline-flex h-8 items-center rounded-md border ${BORDER_STRONG} px-3 text-[13px] transition-colors ${HOVER}`}
                        >
                          Clear filters
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => {
                    const logId = getLogId(log);
                    const lead = log.lead || {};
                    const date = log.call_time ? new Date(log.call_time) : null;
                    const validDate = date && !Number.isNaN(date.getTime());
                    const type = CALL_TYPE_TAG[log.call_type];
                    const agent = id
                      ? session?.user?.name || "Unknown"
                      : log.counsellorName || "Unknown";
                    const phone =
                      log.phone || lead.phone || lead.mobile || "N/A";
                    const selected = selectedLogIds.includes(logId);

                    return (
                      <tr
                        key={logId || `${phone}-${log.call_time}`}
                        className={`border-b ${BORDER} transition-colors ${
                          selected
                            ? "bg-[#eaf5f3]"
                            : "hover:bg-[rgba(55,53,47,0.03)]"
                        }`}
                      >
                        {/* Row checkbox */}
                        <td className="px-3 py-3 align-top">
                          <input
                            type="checkbox"
                            aria-label={`Select ${lead.name || phone || "call log"}`}
                            checked={selected}
                            onChange={() => toggleLogSelection(logId)}
                            disabled={!logId}
                            className="h-4 w-4 cursor-pointer accent-[#128C7E] disabled:cursor-not-allowed"
                          />
                        </td>

                        {/* Lead */}
                        <td className="px-3 py-3 align-top">
                          <div
                            className="truncate text-sm font-medium"
                            title={lead.name || log.name || ""}
                          >
                            {lead.name || log.name || "Unknown"}
                          </div>

                          <div
                            className={`mt-1 truncate text-xs ${MUTED}`}
                            title={lead.email || ""}
                          >
                            {lead.email || "No email"}
                          </div>

                          {!lead.name && (
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <Tag color="orange">Not registered</Tag>

                              <button
                                type="button"
                                onClick={() => {
                                  // keep the phone exactly as it appears in the call log
                                  setNewLeadMobile(
                                    String(log.phone || lead.phone || lead.mobile || "").trim()
                                  );
                                  setIsAddLeadOpen(true);
                                }}
                                className="text-xs font-medium text-[#2383E2] hover:underline"
                              >
                                + Add New Lead
                              </button>
                            </div>
                          )}
                        </td>

                        {/* Mobile */}
                        <td className="px-3 py-3 align-top">
                          <div className="flex items-center gap-2 whitespace-nowrap text-sm">
                            <Smartphone size={14} className={FAINT} />
                            {phone}
                          </div>
                        </td>

                        {/* Call time */}
                        <td className="px-3 py-3 align-top">
                          {validDate ? (
                            <>
                              <div className="text-sm">
                                {date.toLocaleDateString("en-US", {
                                  month: "short",
                                  day: "numeric",
                                  year: "numeric",
                                })}
                              </div>
                              <div className={`mt-1 text-xs ${MUTED}`}>
                                {date.toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </div>
                            </>
                          ) : (
                            <span className={FAINT}>—</span>
                          )}
                        </td>

                        {/* Call type and duration */}
                        <td className="px-3 py-3 align-top">
                          <Tag color={type?.color || "gray"}>
                            {type?.label || log.call_type || "Unknown"}
                          </Tag>
                          <div className={`mt-2 flex items-center gap-1 whitespace-nowrap text-xs ${MUTED}`}>
                            <Clock size={12} />
                            {formatDuration(log.duration_seconds)}
                          </div>
                        </td>

                        {/* Course */}
                        <td className="px-3 py-3 align-top">
                          {lead.course ? (
                            <div className="truncate" title={lead.course}>
                              <Tag color="purple">{lead.course}</Tag>
                            </div>
                          ) : (
                            <span className={FAINT}>—</span>
                          )}
                        </td>

                        {/* Counsellor */}
                        <td className="px-3 py-3 align-top">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#e3e2e0] text-xs font-medium text-[#32302c]">
                              {agent.charAt(0).toUpperCase()}
                            </span>
                            <span className="truncate text-sm" title={agent}>
                              {agent}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Pagination */}
        {!loading && !error && pages > 1 && (
          <div className="mt-4 flex items-center justify-between">
            <p className={`text-[13px] ${MUTED}`}>
              Page {page} of {pages}
            </p>
            <div className="flex gap-1.5">
              <button
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
                className={`inline-flex h-8 items-center gap-1 rounded-md border ${BORDER_STRONG} px-2.5 text-[13px] transition-colors ${HOVER} disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent`}
              >
                <ChevronLeft size={14} />
                Previous
              </button>
              <button
                disabled={page === pages}
                onClick={() => setPage((p) => p + 1)}
                className={`inline-flex h-8 items-center gap-1 rounded-md border ${BORDER_STRONG} px-2.5 text-[13px] transition-colors ${HOVER} disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent`}
              >
                Next
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Mobile filters sheet */}
      <div
        className={`fixed inset-0 z-[70] md:hidden transition-opacity duration-200 ${
          isMobileFiltersOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <div className="absolute inset-0 bg-black/30" onClick={() => setIsMobileFiltersOpen(false)} />
        <div
          className={`absolute inset-x-0 bottom-0 rounded-t-xl bg-white p-4 pb-6 shadow-[0_-8px_30px_rgba(15,15,15,0.15)] transition-transform duration-200 ${
            isMobileFiltersOpen ? "translate-y-0" : "translate-y-full"
          }`}
        >
          <div className={`mb-4 flex items-center justify-between border-b ${BORDER} pb-3`}>
            <h2 className="text-[15px] font-semibold">Filters</h2>
            <button
              onClick={() => setIsMobileFiltersOpen(false)}
              aria-label="Close filters"
              className={`rounded-md p-1.5 ${MUTED} ${HOVER}`}
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto">{renderFilters(true)}</div>

          <div className="mt-5 flex gap-2">
            {hasFilters && (
              <button
                onClick={clearFilters}
                className={`h-9 flex-1 rounded-md border ${BORDER_STRONG} text-[14px] ${HOVER}`}
              >
                Clear
              </button>
            )}
            <button
              onClick={() => setIsMobileFiltersOpen(false)}
              className="h-9 flex-1 rounded-md bg-[#2383e2] text-[14px] font-medium text-white transition-colors hover:bg-[#0b6fd1]"
            >
              Done
            </button>
          </div>
        </div>
      </div>

      {isBulkWhatsAppOpen && (
        <BulkWhatsAppModal
          recipients={selectedRecipients}
          onClose={closeBulkWhatsApp}
          onDone={handleBulkWhatsAppDone}
        />
      )}

      {/* Add new lead modal */}
      {isAddLeadOpen && (
        <LeadAdd
          setIsAddLeadOpen={setIsAddLeadOpen}
          handleAddLead={handleAddLead}
          counsellors={counsellors}
          PROFILES={PROFILES}
          course={courses}
          initialMobile={newLeadMobile}
        />
      )}
    </div>
  );
}