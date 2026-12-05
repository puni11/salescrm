"use client";

import { useState, useEffect, useRef, useCallback } from "react";

import {
  Search,
  RefreshCw,
  Inbox,
  Check,
  CheckCheck,
  Loader2,
  X,
  CalendarDays,
  Image as ImageIcon,
  Video,
  FileText,
  Mic,
  UserRound,
  MessageCircle,
} from "lucide-react";
import { fetchCounsellors } from "@/lib/helper/helper";

const PER_PAGE = 50;

// ----------------------------------
// Helpers (outside component: no re-creation on render)
// ----------------------------------

const toISODate = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return toISODate(d);
};

const PRESETS = [
  { label: "Today", range: () => [daysAgo(0), daysAgo(0)] },
  { label: "Yesterday", range: () => [daysAgo(1), daysAgo(1)] },
  { label: "Last 7 days", range: () => [daysAgo(6), daysAgo(0)] },
  { label: "Last 30 days", range: () => [daysAgo(29), daysAgo(0)] },
];

const formatShortDate = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
  });

// Soft background + readable text colour pairs for avatars
const AVATAR_COLORS = [
  { bg: "#D9E8F5", fg: "#1F4E79" },
  { bg: "#DCF1E1", fg: "#1E5B32" },
  { bg: "#F8E4CC", fg: "#7A4A12" },
  { bg: "#E9DDF5", fg: "#53317E" },
  { bg: "#F9DCE1", fg: "#8A2A3C" },
  { bg: "#D5F0EA", fg: "#12594C" },
  { bg: "#EEE9D2", fg: "#5E5420" },
];

const getAvatarColor = (name = "") => {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) % 997;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
};

const getInitials = (name = "U") =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase() || "U";

// WhatsApp style: time today, "Yesterday", weekday this week, else dd/mm/yyyy
const getListTime = (contact) => {
  const timestamp =
    Number(contact.lastChatTime) || Number(contact.messageTime);

  let date = null;

  if (timestamp) {
    date = new Date(timestamp * 1000);
  } else if (contact.createdAt) {
    date = new Date(contact.createdAt.replace(" ", "T"));
  }

  if (!date || Number.isNaN(date.getTime())) return "";

  const startOf = (d) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

  const diffDays = Math.round(
    (startOf(new Date()) - startOf(date)) / 86400000
  );

  if (diffDays <= 0) {
    return date.toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  if (diffDays === 1) return "Yesterday";

  if (diffDays < 7) {
    return date.toLocaleDateString("en-IN", { weekday: "long" });
  }

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
};

const getStatusIcon = (contact) => {
  const status = String(contact.messageStatus || "").toLowerCase();

  if (status === "read") {
    return <CheckCheck size={15} className="shrink-0 text-[#53BDEB]" />;
  }

  if (status === "delivered") {
    return <CheckCheck size={15} className="shrink-0 text-[#8696A0]" />;
  }

  if (status === "sent") {
    return <Check size={15} className="shrink-0 text-[#8696A0]" />;
  }

  return null;
};

const MEDIA_LABELS = {
  image: { label: "Photo", Icon: ImageIcon },
  video: { label: "Video", Icon: Video },
  document: { label: "Document", Icon: FileText },
  audio: { label: "Audio", Icon: Mic },
};

const renderPreview = (contact) => {
  if (contact.message) return contact.message;

  const media = MEDIA_LABELS[String(contact.messageType || "").toLowerCase()];

  if (media) {
    return (
      <span className="inline-flex items-center gap-1">
        <media.Icon size={13} className="shrink-0" />
        {media.label}
      </span>
    );
  }

  return contact.mobile || "No messages yet";
};

// ----------------------------------
// Component
// ----------------------------------

export default function WhatsAppSidebar({ selectedContact, onSelectContact }) {
  const [contacts, setContacts] = useState([]);

  // Filters
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [showDateFilter, setShowDateFilter] = useState(false);
  const [filter, setFilter] = useState("all"); // all | unread (client-side)
  const [counsellorFilter, setCounsellorFilter] = useState("all"); // all | unassigned | counsellor name (client-side)
  const [showCounsellorFilter, setShowCounsellorFilter] = useState(false);
  const [counsellors, setCounsellors] = useState([]);
  const [, setCounsellorsLoading] = useState(false);

  // Pagination
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);

  // Status
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(false);
  const [error, setError] = useState("");

  const [isVisible, setIsVisible] = useState(false);
  const [enabled, setEnabled] = useState(false); // becomes true on first visibility
  const [hasFetched, setHasFetched] = useState(false);

  const sidebarRef = useRef(null);
  const listRef = useRef(null);
  const observerRef = useRef(null);

  // Guards (refs don't cause re-renders or change callback identity)
  const isFetchingRef = useRef(false);
  const abortRef = useRef(null);
  const requestIdRef = useRef(0);
  const requestedPagesRef = useRef(new Set());
  const lastPageRef = useRef(1);
  const filtersKeyRef = useRef("");
  const filtersRef = useRef({ search: "", from: "", to: "" });

  // Always hold the latest filters for the stable fetch function
  filtersRef.current = {
    search: debouncedSearch,
    from: fromDate,
    to: toDate,
  };

  const hasActiveFilters = Boolean(debouncedSearch || fromDate || toDate);

  // ----------------------------------
  // 1. Detect sidebar visibility
  // ----------------------------------

  useEffect(() => {
    const element = sidebarRef.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      ([entry]) => setIsVisible(entry.isIntersecting),
      { threshold: 0.05 }
    );

    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (isVisible) setEnabled(true);
  }, [isVisible]);

  // ----------------------------------
  // 2. Debounce search input
  // ----------------------------------

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 400);

    return () => clearTimeout(timer);
  }, [search]);

  // ----------------------------------
  // 3. Fetch contacts (stable identity)
  //    Hits /api/whatsapp/panelHistory, which forwards to
  //    inbox-fast when search / from_date / to_date are present.
  // ----------------------------------

  const fetchContacts = useCallback(async (pageNumber = 1, reset = false) => {
    const { search: q, from, to } = filtersRef.current;
    const filtersKey = `${q}|${from}|${to}`;

    // A reset (search/date change) replaces any request already in progress.
    if (reset) {
      abortRef.current?.abort();
      requestIdRef.current += 1; // invalidate the previous request immediately
      isFetchingRef.current = false;
      requestedPagesRef.current.clear();
      filtersKeyRef.current = filtersKey;
      lastPageRef.current = 1;
      setPage(1);
      setLastPage(1);
      setHasFetched(false);
      setContacts([]);
    } else {
      // Never fetch while another page is loading, beyond the final page,
      // or more than once for the same page.
      if (isFetchingRef.current) return;
      if (pageNumber > lastPageRef.current) return;
      if (requestedPagesRef.current.has(pageNumber)) return;
      if (filtersKeyRef.current !== filtersKey) return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    const requestId = ++requestIdRef.current;

    requestedPagesRef.current.add(pageNumber);
    isFetchingRef.current = true;
    setLoading(true);
    setError("");

    if (pageNumber === 1) setInitialLoading(true);

    try {
      const params = new URLSearchParams({
        page: String(pageNumber),
        per_page: String(PER_PAGE),
      });

      if (q) params.set("search", q);
      if (from) params.set("from_date", from);
      if (to) params.set("to_date", to);

      const response = await fetch(
        `/api/whatsapp/panelHistory?${params.toString()}`,
        {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        }
      );

      const result = await response.json();

      // Ignore stale responses after a filter change or newer request.
      if (requestId !== requestIdRef.current) return;

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to load contacts");
      }

      const users = Array.isArray(result.users) ? result.users : [];
      const currentPage = Math.max(
        1,
        Number(result.pagination?.currentPage || pageNumber)
      );
      const totalPages = Math.max(
        1,
        Number(result.pagination?.lastPage || 1)
      );

      // Update the ref synchronously so the observer cannot request beyond it.
      lastPageRef.current = totalPages;

      setContacts((previous) => {
        if (pageNumber === 1) return users;

        const existingIds = new Set(previous.map((item) => String(item.id)));
        const newUsers = users.filter(
          (item) => !existingIds.has(String(item.id))
        );

        return [...previous, ...newUsers];
      });

      setPage(currentPage);
      setLastPage(totalPages);
      setHasFetched(true);
    } catch (err) {
      if (err.name === "AbortError" || requestId !== requestIdRef.current) {
        return;
      }

      // Let the user retry this page after a genuine failure.
      requestedPagesRef.current.delete(pageNumber);
      console.error(err);
      setError(err.message || "Something went wrong");
    } finally {
      if (requestId === requestIdRef.current) {
        isFetchingRef.current = false;
        setLoading(false);
        setInitialLoading(false);
      }
    }
  }, []);

  // ----------------------------------
  // 4. Fetch on first visibility and whenever search / dates change.
  //    Failures do NOT retry automatically (deps don't change).
  // ----------------------------------

  useEffect(() => {
    if (!enabled) return;
    fetchContacts(1, true);
  }, [enabled, debouncedSearch, fromDate, toDate, fetchContacts]);

  // Cancel any in-flight request on unmount
  useEffect(() => () => {
    requestIdRef.current += 1;
    abortRef.current?.abort();
    isFetchingRef.current = false;
  }, []);

  // ----------------------------------
  // 5. Load more (infinite scroll)
  // ----------------------------------

  const loadMore = useCallback(() => {
    if (isFetchingRef.current || !hasFetched || error) return;
    if (page >= lastPageRef.current) return;

    const nextPage = page + 1;
    if (requestedPagesRef.current.has(nextPage)) return;

    fetchContacts(nextPage);
  }, [hasFetched, error, page, fetchContacts]);

  useEffect(() => {
    const root = listRef.current;
    const target = observerRef.current;

    if (!root || !target || !isVisible) return;
    if (!hasFetched || loading || initialLoading || error) return;
    if (page >= lastPage) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) loadMore();
      },
      { root, rootMargin: "100px", threshold: 0 }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [
    isVisible,
    hasFetched,
    loading,
    initialLoading,
    error,
    page,
    lastPage,
    loadMore,
    contacts.length,
  ]);

  // ----------------------------------
  // 6. Unread filter (client-side only; search and dates are server-side)
  // ----------------------------------

  // Counsellor list for the filter (same helper the Leads page uses)
  useEffect(() => {
    try {
      fetchCounsellors(setCounsellors, setCounsellorsLoading);
    } catch (err) {
      console.error("Unable to load counsellors:", err);
    }
  }, []);

  // Fetched counsellors plus any names already seen in the loaded chats
  const counsellorOptions = [
    ...new Set(
      [
        ...counsellors.map((item) => item?.name),
        ...contacts.map((item) => item.counsellorName),
      ]
        .map((name) => String(name || "").trim())
        .filter(Boolean)
    ),
  ].sort((a, b) => a.localeCompare(b));

  const hasCounsellorFilter = counsellorFilter !== "all";

  const matchesCounsellor = (contact) => {
    if (counsellorFilter === "all") return true;
    const name = String(contact.counsellorName || "").trim();
    if (counsellorFilter === "unassigned") return !name;
    return name.toLowerCase() === counsellorFilter.toLowerCase();
  };

  const counsellorFiltered = contacts.filter(matchesCounsellor);

  const unreadChats = counsellorFiltered.filter(
    (contact) => contact.unreadCount > 0
  );

  const visibleContacts =
    filter === "unread" ? unreadChats : counsellorFiltered;

  const counsellorLabel =
    counsellorFilter === "all"
      ? "Counsellor"
      : counsellorFilter === "unassigned"
      ? "Not assigned"
      : counsellorFilter;

  // ----------------------------------
  // 7. Actions
  // ----------------------------------

  const retry = () => {
    fetchContacts(1, true);
  };

  const applyPreset = (preset) => {
    const [from, to] = preset.range();
    setFromDate(from);
    setToDate(to);
  };

  const clearDates = () => {
    setFromDate("");
    setToDate("");
  };

  const clearAllFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    clearDates();
    setCounsellorFilter("all");
    setShowDateFilter(false);
    setShowCounsellorFilter(false);
  };

  const dateLabel = (() => {
    if (fromDate && toDate) {
      return fromDate === toDate
        ? formatShortDate(fromDate)
        : `${formatShortDate(fromDate)} - ${formatShortDate(toDate)}`;
    }
    if (fromDate) return `From ${formatShortDate(fromDate)}`;
    if (toDate) return `Until ${formatShortDate(toDate)}`;
    return "Date";
  })();

  const hasDates = Boolean(fromDate || toDate);

  // ----------------------------------
  // 8. UI
  // ----------------------------------

  return (
    <div
      ref={sidebarRef}
      className="flex h-full min-h-0 w-full flex-col bg-white"
    >
      {/* ===== Header ===== */}
      <div className=" px-4 pb-3 pt-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center p-2 justify-center rounded-full bg-[#25D366] text-white shadow-[0_2px_6px_rgba(37,211,102,.35)]">
           
<svg width="800px" height="800px" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
<path d="M16.3157 15.5611L16.9496 14.2002C17.0736 13.934 16.9617 13.6209 16.6928 13.4815L15.7537 12.9948C15.5214 12.8744 14.6252 12.4743 14.3833 12.5746L13.0091 13.3349L12.7334 13.1722C12.1405 12.8169 11.3796 12.3564 10.8319 11.8472C10.608 11.639 10.5787 11.3162 10.7188 11.0497L11.1768 10.1784C11.2588 9.99259 10.8198 9.04045 10.5134 8.44999C10.3648 8.16364 10.0593 8 9.72355 8L9.00396 8C8.34678 8 7.72187 8.28317 7.28471 8.77386C7.18886 8.88144 7.10635 8.97356 7.05707 9.02757C7.02839 9.059 7.00426 9.09411 6.98632 9.13269V9.13269C6.67141 9.80981 6.56917 10.5852 6.86243 11.2719C7.98128 13.8921 10.671 15.7533 13.8212 16.6786C14.5199 16.8838 16.0195 16.197 16.3157 15.5611Z" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M3 12C3 7.02944 7.02944 3 12 3C16.9706 3 21 7.02944 21 12C21 16.9706 16.9706 21 12 21C10.5124 21 9.10904 20.6391 7.8728 20C7.10187 19.6015 4.12089 21.5948 3.5 21C2.88698 20.4128 4.6319 17.2397 4.20404 16.5C3.43827 15.1762 3 13.6393 3 12Z" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
            </span>
            <div className="leading-tight">
              <h2 className="text-[19px] font-bold tracking-tight text-[#111B21]">
                Grras Chats
              </h2>
              <p className="text-[11px] text-[#667781]">
                {initialLoading
                  ? "Loading conversations…"
                  : unreadChats.length > 0
                  ? `${unreadChats.length} unread`
                  : "All caught up"}
              </p>
            </div>
          </div>

          <button
            onClick={retry}
            disabled={loading}
            aria-label="Refresh chats"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#54656F] transition hover:bg-white hover:shadow-sm disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          </button>
        </div>

        {/* Search */}
        <div className="mt-3.5 flex h-10 items-center gap-2.5 rounded-xl bg-white px-3 shadow-[0_0_0_1px_#E4E8EA] transition focus-within:shadow-[0_0_0_2px_#25D366]">
          {loading && hasActiveFilters ? (
            <Loader2
              size={16}
              className="shrink-0 animate-spin text-[#25D366]"
            />
          ) : (
            <Search size={16} className="shrink-0 text-[#8696A0]" />
          )}

          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            maxLength={100}
            placeholder="Search name or number"
            className="w-full bg-transparent text-[14px] text-[#111B21] outline-none placeholder:text-[#8696A0]"
          />

          {search && (
            <button
              onClick={() => setSearch("")}
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E9EDEF] text-[#54656F] hover:bg-[#DDE2E5]"
              aria-label="Clear search"
            >
              <X size={12} />
            </button>
          )}
        </div>

        {/* Segmented filter + date chip */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="flex rounded-full bg-[#EEF1F2] p-0.5">
            <button
              onClick={() => setFilter("all")}
              className={`rounded-full px-3.5 py-1 text-[13px] transition ${
                filter === "all"
                  ? "bg-white font-semibold text-[#111B21] shadow-sm"
                  : "text-[#667781] hover:text-[#111B21]"
              }`}
            >
              All
            </button>

            <button
              onClick={() => setFilter("unread")}
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[13px] transition ${
                filter === "unread"
                  ? "bg-white font-semibold text-[#111B21] shadow-sm"
                  : "text-[#667781] hover:text-[#111B21]"
              }`}
            >
              Unread
              {unreadChats.length > 0 && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[#25D366] px-1 text-[10px] font-semibold text-white">
                  {unreadChats.length > 99 ? "99+" : unreadChats.length}
                </span>
              )}
            </button>
          </div>

          <button
            onClick={() => {
              setShowDateFilter((prev) => !prev);
              setShowCounsellorFilter(false);
            }}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] transition ${
              hasDates || showDateFilter
                ? "bg-[#DDF7E3] font-medium text-[#0B5D3B]"
                : "bg-[#EEF1F2] text-[#54656F] hover:bg-[#E4E8EA]"
            }`}
          >
            <CalendarDays size={14} />
            {dateLabel}
          </button>

          {hasDates && (
            <button
              onClick={clearDates}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[#54656F] hover:bg-[#EEF1F2]"
              aria-label="Clear dates"
            >
              <X size={15} />
            </button>
          )}

          <button
            onClick={() => {
              setShowCounsellorFilter((prev) => !prev);
              setShowDateFilter(false);
            }}
            className={`flex max-w-[170px] items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] transition ${
              hasCounsellorFilter || showCounsellorFilter
                ? "bg-[#DDF7E3] font-medium text-[#0B5D3B]"
                : "bg-[#EEF1F2] text-[#54656F] hover:bg-[#E4E8EA]"
            }`}
          >
            <UserRound size={14} className="shrink-0" />
            <span className="truncate">{counsellorLabel}</span>
          </button>

          {hasCounsellorFilter && (
            <button
              onClick={() => setCounsellorFilter("all")}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[#54656F] hover:bg-[#EEF1F2]"
              aria-label="Clear counsellor filter"
            >
              <X size={15} />
            </button>
          )}
        </div>

        {/* Counsellor filter panel */}
        {showCounsellorFilter && (
          <div className="mt-3 rounded-2xl border border-[#E4E8EA] bg-white p-2 shadow-[0_8px_24px_rgba(17,27,33,.08)]">
            <div className="max-h-56 overflow-y-auto">
              {[
                { value: "all", label: "All counsellors" },
                { value: "unassigned", label: "Not assigned" },
                ...counsellorOptions.map((name) => ({ value: name, label: name })),
              ].map((option) => {
                const active = counsellorFilter === option.value;

                return (
                  <button
                    key={option.value}
                    onClick={() => {
                      setCounsellorFilter(option.value);
                      setShowCounsellorFilter(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[13px] transition ${
                      active
                        ? "bg-[#E7F7EE] font-medium text-[#0B5D3B]"
                        : "text-[#111B21] hover:bg-[#F5F7F7]"
                    }`}
                  >
                    <span className="truncate">{option.label}</span>
                    {active && <Check size={14} className="shrink-0 text-[#25D366]" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Date filter panel */}
        {showDateFilter && (
          <div className="mt-3 rounded-2xl border border-[#E4E8EA] bg-white p-3.5 shadow-[0_8px_24px_rgba(17,27,33,.08)]">
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((preset) => {
                const [from, to] = preset.range();
                const isActive = fromDate === from && toDate === to;

                return (
                  <button
                    key={preset.label}
                    onClick={() => applyPreset(preset)}
                    className={`rounded-full px-3 py-1 text-[12px] transition ${
                      isActive
                        ? "bg-[#25D366] font-medium text-white"
                        : "bg-[#EEF1F2] text-[#54656F] hover:bg-[#E4E8EA]"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-[12px] text-[#667781]">
                  From
                </span>
                <input
                  type="date"
                  value={fromDate}
                  max={toDate || undefined}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="h-9 w-full rounded-lg bg-[#F5F6F6] px-2 text-[13px] text-[#111B21] outline-none focus:bg-white focus:ring-2 focus:ring-[#25D366]/50"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[12px] text-[#667781]">
                  To
                </span>
                <input
                  type="date"
                  value={toDate}
                  min={fromDate || undefined}
                  onChange={(e) => setToDate(e.target.value)}
                  className="h-9 w-full rounded-lg bg-[#F5F6F6] px-2 text-[13px] text-[#111B21] outline-none focus:bg-white focus:ring-2 focus:ring-[#25D366]/50"
                />
              </label>
            </div>

            <div className="mt-3 flex justify-end gap-2">
              {hasDates && (
                <button
                  onClick={clearDates}
                  className="rounded-full px-3 py-1.5 text-[13px] text-[#54656F] hover:bg-[#EEF1F2]"
                >
                  Clear
                </button>
              )}

              <button
                onClick={() => setShowDateFilter(false)}
                className="rounded-full bg-[#111B21] px-4 py-1.5 text-[13px] font-medium text-white hover:bg-black"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Active filter summary */}
      {(hasActiveFilters || hasCounsellorFilter) && !initialLoading && !error && (
        <div className="mx-4 mb-2 flex items-center justify-between rounded-lg bg-[#F3FBF7] px-3 py-1.5 text-[12px] text-[#3B6B55]">
          <span className="truncate">
            {debouncedSearch ? `Results for "${debouncedSearch}"` : "Filtered"}
            {hasDates ? ` (${dateLabel})` : ""}
            {hasCounsellorFilter ? ` · ${counsellorLabel}` : ""}
          </span>

          <button
            onClick={clearAllFilters}
            className="ml-2 shrink-0 font-semibold text-[#008069] hover:underline"
          >
            Clear all
          </button>
        </div>
      )}

      {/* ===== Contact List ===== */}
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {/* Loading skeleton */}
        {initialLoading && (
          <div>
            {[1, 2, 3, 4, 5, 6, 7].map((item) => (
              <div
                key={item}
                className="flex animate-pulse items-center gap-3 rounded-xl px-3 py-3"
              >
                <div className="h-11 w-11 shrink-0 rounded-full bg-[#EEF1F2]" />

                <div className="flex-1 space-y-2.5">
                  <div className="flex justify-between">
                    <div className="h-3 w-1/2 rounded bg-[#EEF1F2]" />
                    <div className="h-2.5 w-10 rounded bg-[#F3F5F6]" />
                  </div>
                  <div className="h-4 w-24 rounded-full bg-[#F3F5F6]" />
                  <div className="h-2.5 w-3/4 rounded bg-[#F3F5F6]" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Error */}
        {!initialLoading && error && (
          <div className="flex flex-col items-center px-6 py-12 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#FDECEC] text-[#D9534F]">
              <X size={22} />
            </span>

            <p className="mt-3 text-[14px] font-semibold text-[#111B21]">
              Unable to load chats
            </p>

            <p className="mt-1 text-[12px] text-[#667781]">{error}</p>

            <button
              onClick={retry}
              className="mt-4 flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1FBE5C]"
            >
              <RefreshCw size={14} />
              Try again
            </button>
          </div>
        )}

        {/* Empty */}
        {!initialLoading &&
          !error &&
          hasFetched &&
          visibleContacts.length === 0 &&
          page >= lastPage && (
            <div className="flex flex-col items-center px-6 py-16 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#EEF1F2] text-[#8696A0]">
                <Inbox size={26} />
              </span>

              <p className="mt-3 text-[14px] font-semibold text-[#111B21]">
                No chats found
              </p>

              <p className="mt-1 text-[12px] text-[#667781]">
                {hasActiveFilters || hasCounsellorFilter
                  ? "Try a different name, number, date range or counsellor."
                  : filter === "unread"
                  ? "You have no unread chats."
                  : "New conversations will show up here."}
              </p>

              {(hasActiveFilters || hasCounsellorFilter) && (
                <button
                  onClick={clearAllFilters}
                  className="mt-4 rounded-full bg-[#EEF1F2] px-4 py-2 text-[13px] text-[#54656F] hover:bg-[#E4E8EA]"
                >
                  Clear filters
                </button>
              )}
            </div>
          )}

        {/* Contacts */}
        {!initialLoading && !error && (
          <div className="space-y-0.5">
            {visibleContacts.map((contact) => {
              const isSelected = selectedContact?.id === contact.id;
              const hasUnread = contact.unreadCount > 0;
              const avatar = getAvatarColor(contact.name);

              return (
                <button
                  key={contact.id}
                  onClick={() => onSelectContact?.(contact)}
                  className={`relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                    isSelected
                      ? "bg-[#E7F7EE]"
                      : "hover:bg-[#F5F7F7]"
                  }`}
                >
                  {/* Selected accent */}
                  {isSelected && (
                    <span className="absolute left-0 top-2.5 h-[calc(100%-20px)] w-[3px] rounded-r-full bg-[#25D366]" />
                  )}

                  {/* Avatar */}
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[14px] font-semibold"
                    style={{ backgroundColor: avatar.bg, color: avatar.fg }}
                  >
                    {getInitials(contact.name)}
                  </div>

                  {/* Details */}
                  <div className="min-w-0 flex-1">
                    {/* Name + time */}
                    <div className="flex items-center justify-between gap-2">
                      <p
                        className={`min-w-0 truncate text-[14px] text-[#111B21] ${
                          hasUnread ? "font-bold" : "font-semibold"
                        }`}
                      >
                        {contact.name}
                      </p>

                      <span
                        className={`shrink-0 text-[11px] ${
                          hasUnread
                            ? "font-semibold text-[#1FA855]"
                            : "text-[#8696A0]"
                        }`}
                      >
                        {getListTime(contact)}
                      </span>
                    </div>

                    {/* Message preview + unread */}
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1">
                        {getStatusIcon(contact)}

                        <p
                          className={`truncate text-[13px] ${
                            hasUnread
                              ? "font-medium text-[#111B21]"
                              : "text-[#667781]"
                          }`}
                        >
                          {renderPreview(contact)}
                        </p>
                      </div>

                      {hasUnread && (
                        <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#25D366] px-1.5 text-[11px] font-semibold text-white">
                          {contact.unreadCount > 99 ? "99+" : contact.unreadCount}
                        </span>
                      )}
                    </div>

                    {/* Counsellor */}
                    <div className="mt-1.5 flex min-w-0">
                      <span
                        className={`inline-flex max-w-full items-center gap-1 truncate rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                          contact.counsellorName
                            ? "bg-[#EEF1F2] text-[#54656F]"
                            : "bg-[#FFF3E0] text-[#9A5B00]"
                        }`}
                      >
                        <UserRound size={10} className="shrink-0" />
                        <span className="truncate">
                          {contact.counsellorName || "Not assigned"}
                        </span>
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Pagination sentinel */}
        {hasFetched && !initialLoading && page < lastPage && !error && (
          <div ref={observerRef} className="flex justify-center py-4">
            {loading && (
              <Loader2 size={18} className="animate-spin text-[#25D366]" />
            )}
          </div>
        )}

        {/* End */}
        {hasFetched &&
          !initialLoading &&
          page >= lastPage &&
          visibleContacts.length > 0 && (
            <p className="py-4 text-center text-[11px] text-[#8696A0]">
              You've reached the end
            </p>
          )}
      </div>
    </div>
  );
}