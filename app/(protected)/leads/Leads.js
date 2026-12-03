'use client'
import React, { useState, useEffect, useRef } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { exportToExcel } from "@/lib/exportToExcel";
import {
  Search,
  Filter,
  Plus,
  Pencil,
  Sheet,
  ChevronDown,
  Table2,
  Users,
  Type,
  Phone,
  BookOpen,
  Globe,
  CircleDot,
  UserRound,
  CalendarDays,
  MessageSquare,
  MessageCircle,
  Tag,
  X,
  Loader2,
  Megaphone,
  AlertCircle,
  Check,
  ChevronLeft,
  Video,
  SendIcon,
  Target,
} from "lucide-react";
import toast from "react-hot-toast";
import DashboardStats from "@/component/DashboardStats";
import useDebounce from "@/lib/useDebounce";
import { apiRequest } from "@/lib/api";
import { fetchCounsellors, fetchCourse, handleDelete } from "@/lib/helper/helper";
import UnAuthorised from "@/component/Unauthorised";
import LeadDetails from "@/component/LeadDetails";
import LeadDelete from "@/component/DeleteLead";
import LeadAdd from "@/component/LeadAdd";
import MobileFilter from "@/component/MobileFilters";
import FolloUpModal from "@/component/FolloUpModal";
import OtherCourseModal from "@/component/OtherCourseModal";
import ChangeCounsellor from "@/component/ChangeCounsellorModal";
import TargetsSidebar from "@/component/TargetsSidebar";

// --- CONSTANTS ---
const PROFILES = ["student", "fresher", "professional", "business", "other"];

const STATUS_OPTIONS = [
  "New Lead",
  "Cold",
  "Warm",
  "Hot",
  "Registered",
  "Invalid",
  "Other Course",
  "Looking For a job",
];
const STATUS_TAGS = {
  "New Lead": [],
  Cold: [
    "Connected -Dropped Whatsapp",
    "Tried But Didn’t Connected",
    "Not Interested",
  ],
  Warm: [
    "Call after sometime",
    "Price Issue",
    "Timing Issues",
    "Counselled - Now Not Interested",
    "Follow Up",
  ],
  Hot: [
    "Interested",
    "Demo req",
    "Demo Done",
    "Walk in",
    "Next Batch",
    "Waiting for approval",
  ],
  Registered: ["Fees topups"],
  Invalid: ["Not relevant", "Invalid No"],
  "Other Course": [],
  "Looking For a job": [],
};
const FROM_TYPES = ["GRRAS", "ap2v"];
const SOURCE_TYPES = [
  "Direct",
  "Google",
  "Facebook",
  "Instagram",
  "LinkedIn",
  "Twitter",
  "Referral",
  "GS1",
];

const DEFAULT_LIMIT = 10;
const DEFAULT_SORT = "newest";
const WHATSAPP_TEMPLATE_STORAGE_KEY = "whatsapp-approved-templates-v1";

// --- NOTION STYLE TOKENS ---
const TAG_COLORS = [
  "bg-[#E3E2E0] text-[#32302C]",
  "bg-[#EEE0DA] text-[#442A1E]",
  "bg-[#FADEC9] text-[#49290E]",
  "bg-[#FDECC8] text-[#402C1B]",
  "bg-[#DBEDDB] text-[#1C3829]",
  "bg-[#D3E5EF] text-[#183347]",
  "bg-[#E8DEEE] text-[#412454]",
  "bg-[#F5E0E9] text-[#4C2337]",
  "bg-[#FFE2DD] text-[#5D1715]",
];

const tagColor = (key = "") => {
  let hash = 0;
  for (const ch of String(key)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return TAG_COLORS[hash % TAG_COLORS.length];
};

const STATUS_STYLES = {
  "New Lead": ["bg-[#D3E5EF] text-[#183347]", "bg-[#2383E2]"],
  Cold: ["bg-[#E3E2E0] text-[#32302C]", "bg-[#9B9A97]"],
  Warm: ["bg-[#FDECC8] text-[#402C1B]", "bg-[#CB912F]"],
  Hot: ["bg-[#DBEDDB] text-[#1C3829]", "bg-[#4DAB9A]"],
  Registered: ["bg-[#DBEDDB] text-[#1C3829]", "bg-[#0F7B6C]"],
  Invalid: ["bg-[#FFE2DD] text-[#5D1715]", "bg-[#E03E3E]"],
  "Other Course": ["bg-[#E8DEEE] text-[#412454]", "bg-[#9065B0]"],
  "Looking For a job": ["bg-[#D3E5EF] text-[#183347]", "bg-[#2383E2]"],
};

const getStatusStyle = (status) =>
  STATUS_STYLES[status] || ["bg-[#E3E2E0] text-[#32302C]", "bg-[#9B9A97]"];

const GRID =
  "grid grid-cols-[42px_minmax(140px,0.7fr)_minmax(110px,0.5fr)_140px_minmax(120px,0.7fr)_120px_190px_minmax(80px,0.6fr)_180px_150px_minmax(280px,1.0fr)]";
const hoverBg = "hover:bg-[rgba(55,53,47,0.06)]";

const menuShadow =
  "rgba(15,15,15,0.05) 0 0 0 1px, rgba(15,15,15,0.1) 0 3px 6px, rgba(15,15,15,0.2) 0 9px 24px";

function Tagged({ className = "", children }) {
  return (
    <span
      className={`inline-flex max-w-full shrink-0 items-center truncate rounded-[3px] px-1.5 py-0.5 text-sm leading-5 ${className}`}
    >
      {children}
    </span>
  );
}

function HeadCell({ icon: Icon, last, children }) {
  return (
    <div
      className={`flex h-[34px] items-center gap-1.5 overflow-hidden px-2 text-sm text-[#787774] ${
        last ? "" : "border-r border-[#E9E9E7]"
      }`}
    >
      {Icon && <Icon size={15} className="shrink-0 text-[#9B9A97]" />}
      <span className="truncate">{children}</span>
    </div>
  );
}

function Cell({ last, children, className = "" }) {
  return (
    <div
      className={`flex h-[37px] items-center gap-1 overflow-hidden px-2 text-sm ${
        last ? "" : "border-r border-[#E9E9E7]"
      } ${className}`}
    >
      {children}
    </div>
  );
}

function Empty() {
  return <span className="text-[#C7C6C3]">—</span>;
}

// --- MAIN APPLICATION COMPONENT ---
export default function App({ session }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Read the initial value of each filter from the URL (runs once per state)
  const fromUrl = (key, fallback) => searchParams.get(key) || fallback;
  const numFromUrl = (key, fallback) => {
    const n = Number(searchParams.get(key));
    return Number.isInteger(n) && n > 0 ? n : fallback;
  };

  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [unauthorized, setUnauthorized] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState(null);
  const [isWhatsAppModalOpen, setIsWhatsAppModalOpen] = useState(false);
  const [whatsappMessage, setWhatsappMessage] = useState("");
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [counsellors, setCounsellors] = useState([]);
  const [selectedCounsellor, setSelectedCounsellor] = useState(() => fromUrl("counsellorId", ""));
  const [stats, setStats] = useState(null);
  const [selectedLeadIds, setSelectedLeadIds] = useState([]);
  const [selectedLeadRecords, setSelectedLeadRecords] = useState({});
  const [isBulkWhatsAppOpen, setIsBulkWhatsAppOpen] = useState(false);
  const [waTemplates, setWaTemplates] = useState([]);
  const [waTemplateId, setWaTemplateId] = useState("");
  const [waCampaignName, setWaCampaignName] = useState("");
  const [waVariableMappings, setWaVariableMappings] = useState({});
  const [waSending, setWaSending] = useState(false);
  const [waPreviewLeadId, setWaPreviewLeadId] = useState("");
  const [waSendResults, setWaSendResults] = useState(null);
  const [waError, setWaError] = useState("");
  const [bulkAction, setBulkAction] = useState("");
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkCounsellor, setBulkCounsellor] = useState("");
  const [bulkCourse, setBulkCourse] = useState("");
  const [fromFilter, setFromFilter] = useState(() => fromUrl("from", "All"));
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef(null);

  // Targets sidebar
  const [isTargetsOpen, setIsTargetsOpen] = useState(false);
  const [achievementMonth, setAchievementMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const [achievementReport, setAchievementReport] = useState(null);
  const [achievementLoading, setAchievementLoading] = useState(false);
  const [expandedCounsellor, setExpandedCounsellor] = useState(null);

  // Modals & Drawers
  const [isAddLeadOpen, setIsAddLeadOpen] = useState(false);
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false);
  const [courseFilter, setCourseFilter] = useState(() => fromUrl("course", "All"));
  const [course, setCourse] = useState([]);
  // Filters & Pagination
  const [sort, setSort] = useState(() => fromUrl("sort", DEFAULT_SORT)); // newest | oldest | name
  const [fromDate, setFromDate] = useState(() => fromUrl("fromDate", ""));
  const [toDate, setToDate] = useState(() => fromUrl("toDate", ""));
  const [page, setPage] = useState(() => numFromUrl("page", 1));
  const [pages, setPages] = useState(0);
  const [search, setSearch] = useState(() => fromUrl("search", ""));
  const [followUpOpen, setFollowUpOpen] = useState(false);
  const [otherCourse, setOtherCourse] = useState(false);
  const [bulkError, setBulkError] = useState("");
  const [changeCounsellorModal, setChangeCounsellorModal] = useState(false);
  const debouncedSearch = useDebounce(search, 500);
  const [deleteModal, setDeleteModal] = useState({
    open: false,
    id: null,
  });
  const [statusFilter, setStatusFilter] = useState(() => fromUrl("status", "All"));
  const [tagFilter, setTagFilter] = useState(() => fromUrl("tag", "All"));
  const availableTags = statusFilter === "All"
    ? [...new Set(Object.values(STATUS_TAGS).flat())]
    : STATUS_TAGS[statusFilter] || [];
  const [sourceFilter, setSourceFilter] = useState(() => fromUrl("source", "All"));
  const [profileFilter, setProfileFilter] = useState(() => fromUrl("profile", "All"));
  const [dateFilter, setDateFilter] = useState(() => fromUrl("dateFilter", "All")); // All, Today, Last3, Last7, Last30
  const [limit, setLimit] = useState(() => numFromUrl("limit", DEFAULT_LIMIT));

  // Reset page to 1 only when a filter actually changes (not on first load,
  // so ?page=3 survives a refresh)
  const prevFilterSig = useRef(null);
  useEffect(() => {
    const sig = JSON.stringify([
      debouncedSearch, statusFilter, tagFilter, sourceFilter, profileFilter, dateFilter,
      fromFilter, courseFilter, selectedCounsellor, sort, fromDate, toDate, limit,
    ]);
    if (prevFilterSig.current !== null && prevFilterSig.current !== sig) {
      setPage(1);
    }
    prevFilterSig.current = sig;
  }, [debouncedSearch, statusFilter, tagFilter, sourceFilter, profileFilter, dateFilter, fromFilter, courseFilter, selectedCounsellor, sort, fromDate, toDate, limit]);

  // Keep the URL in sync with the filters
  useEffect(() => {
    const params = new URLSearchParams();
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (statusFilter !== "All") params.set("status", statusFilter);
    if (tagFilter !== "All") params.set("tag", tagFilter);
    if (sourceFilter !== "All") params.set("source", sourceFilter);
    if (profileFilter !== "All") params.set("profile", profileFilter);
    if (courseFilter !== "All") params.set("course", courseFilter);
    if (fromFilter !== "All") params.set("from", fromFilter);
    if (dateFilter !== "All") params.set("dateFilter", dateFilter);
    if (selectedCounsellor) params.set("counsellorId", selectedCounsellor);
    if (sort !== DEFAULT_SORT) params.set("sort", sort);
    if (fromDate) params.set("fromDate", fromDate);
    if (toDate) params.set("toDate", toDate);
    if (limit !== DEFAULT_LIMIT) params.set("limit", String(limit));
    if (page > 1) params.set("page", String(page));

    const qs = params.toString();
    const next = qs ? `${pathname}?${qs}` : pathname;
    const current = searchParams.toString()
      ? `${pathname}?${searchParams.toString()}`
      : pathname;

    if (next !== current) {
      router.replace(next, { scroll: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, statusFilter, tagFilter, sourceFilter, profileFilter, courseFilter, fromFilter, dateFilter, selectedCounsellor, sort, fromDate, toDate, limit, page, pathname]);

  useEffect(() => {
    fetchCounsellors(setCounsellors, setLoading);
    fetchCourse(setCourse, setLoading);
  }, []);

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  // Load approved WhatsApp templates saved by the existing WhatsApp template flow.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(WHATSAPP_TEMPLATE_STORAGE_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved);
      const templates = Array.isArray(parsed) ? parsed : parsed.templates || [];
      setWaTemplates(
        templates.filter((item) => String(item.status || "").toUpperCase() === "APPROVED")
      );
    } catch (error) {
      console.error("Unable to load WhatsApp templates:", error);
      setWaTemplates([]);
    }
  }, []);

  // --- API INTEGRATIONS ---

  // 1. Fetch Leads
  const fetchLeads = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page,
        limit,
        search: debouncedSearch,
        sort,
        fromDate,
        toDate,
        ...(statusFilter !== "All" && { status: statusFilter }),
        ...(tagFilter !== "All" && { tag: tagFilter }),
        ...(profileFilter !== "All" && { profile: profileFilter }),
        ...(courseFilter !== "All" && { course: courseFilter }),
        ...(dateFilter !== "All" && { dateFilter }),
        ...(sourceFilter !== "All" && { source: sourceFilter }),
        ...(fromFilter !== "All" && { from: fromFilter }),
        ...(selectedCounsellor && { counsellorId: selectedCounsellor }),
      });

      const res = await apiRequest(`/api/contact?${params.toString()}`);

      if (res.unauthorized) {
        setUnauthorized(true);
        return;
      }

      if (!res.error && res.data) {
        const payload = res.data;
        setLeads(payload.data || payload || []);
        setPages(payload.pages || 0);
        setStats(res.data.stats || null);
      }
    } catch (error) {
      console.error("Failed to fetch leads", error);
    } finally {
      setLoading(false);
    }
  };

  // Monthly target & achievement (admin only)
  const fetchAchievementReport = async () => {
    if (session?.user?.role !== "admin") return;

    setAchievementLoading(true);

    try {
      const response = await fetch(`/api/achievement?month=${achievementMonth}`);
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to fetch achievement");
      }

      setAchievementReport(result);
    } catch (error) {
      console.error("Achievement report error:", error);
      toast.error(error.message || "Failed to load achievement report");
    } finally {
      setAchievementLoading(false);
    }
  };

  // Only fetch when the sidebar is open (and re-fetch when the month changes)
  useEffect(() => {
    if (session?.user?.role === "admin" && isTargetsOpen) {
      fetchAchievementReport();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [achievementMonth, session?.user?.role, isTargetsOpen]);

  const formatINR = (amount = 0) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(amount);

  useEffect(() => {
    fetchLeads();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, debouncedSearch, statusFilter, tagFilter, sourceFilter, fromFilter, profileFilter, dateFilter, sort, fromDate, toDate, courseFilter, selectedCounsellor, limit]);

  // 2. Update Lead Status
  const updateLeadStatus = async (id, newStatus, tags) => {
    // Optimistic update keeps the drawer and lead list in sync.
    setLeads((previous) =>
      previous.map((lead) =>
        getLeadId(lead) === id
          ? {
              ...lead,
              status: newStatus,
              ...(Array.isArray(tags) ? { tags } : {}),
            }
          : lead
      )
    );

    const payload = { status: newStatus };
    if (Array.isArray(tags)) payload.tags = tags;

    const res = await apiRequest(`/api/contact/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });

    if (res.error) {
      alert("Failed to update lead. Please try again.");
      fetchLeads();
    }
  };

  // 3. Add Comment
  const addComment = async (id, text) => {
    if (!text.trim()) return;
    const newComment = { id: Date.now(), text, date: new Date().toISOString() };

    setLeads(leads.map(l => {
      if (getLeadId(l) === id) {
        return { ...l, comments: [...(l.comments || []), newComment] };
      }
      return l;
    }));

    const res = await apiRequest(`/api/contact/${id}/comment`, {
      method: 'POST',
      body: JSON.stringify({ text })
    });

    if (res.error) {
      alert("Failed to add comment.");
      fetchLeads();
    }
    fetchLeads();
  };

  useEffect(() => {
    const handleClickOutside = (event) => {
      // Use closest() to check if the click happened inside ANY status dropdown
      if (!event.target.closest('.status-filter-container')) {
        setIsStatusOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // 4. Add New Lead
  const handleAddLead = async (newLeadData) => {
    setLoading(true);
    const formattedData = {
      ...newLeadData,
      consent: newLeadData.consent === 'on'
    };

    const res = await apiRequest(`/api/contact/admin`, {
      method: 'POST',
      body: JSON.stringify({
        ...formattedData, id: session.user.id, counsellorName: session.user.name
      })
    });

    if (!res.error) {
      setIsAddLeadOpen(false);
      fetchLeads();
    } else {
      alert("Failed to create lead.");
      setLoading(false);
    }
  };

  // --- HELPERS ---
  const getLeadId = (lead) => typeof lead._id === 'object' && lead._id !== null ? lead._id.$oid : lead._id;

  const formatDate = (value) => {
    if (!value) return "";

    // Excel/Google Sheets serial date
    if (!isNaN(value) && Number(value) > 30000) {
      const excelEpoch = new Date(Date.UTC(1899, 11, 30));
      return new Date(
        excelEpoch.getTime() + Number(value) * 86400000
      ).toLocaleDateString("en-IN");
    }

    // ISO date or timestamp
    return new Date(value).toLocaleDateString("en-IN");
  };

  const toggleLeadSelection = (lead) => {
    const id = String(getLeadId(lead));
    setSelectedLeadIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    setSelectedLeadRecords((prev) => {
      const updated = { ...prev };
      if (updated[id]) delete updated[id];
      else updated[id] = lead;
      return updated;
    });
  };

  const toggleSelectAll = () => {
    const currentIds = leads.map((lead) => String(getLeadId(lead)));
    const allSelected = currentIds.length > 0 && currentIds.every((id) => selectedLeadIds.includes(id));
    if (allSelected) {
      setSelectedLeadIds((prev) => prev.filter((id) => !currentIds.includes(id)));
      setSelectedLeadRecords((prev) => {
        const updated = { ...prev };
        currentIds.forEach((id) => delete updated[id]);
        return updated;
      });
    } else {
      setSelectedLeadIds((prev) => [...new Set([...prev, ...currentIds])]);
      setSelectedLeadRecords((prev) => {
        const updated = { ...prev };
        leads.forEach((lead) => { updated[String(getLeadId(lead))] = lead; });
        return updated;
      });
    }
  };

  const clearSelection = () => {
    setSelectedLeadIds([]);
    setSelectedLeadRecords({});
    setBulkAction("");
    setBulkError("");
    setBulkCounsellor("");
    setBulkCourse("");
    setIsBulkWhatsAppOpen(false);
    setWaError("");
    setWaSendResults(null);
  };

  const selectedLeads = selectedLeadIds.map((id) => selectedLeadRecords[id]).filter(Boolean);
  const selectedTemplate = waTemplates.find((template) => String(template.id) === String(waTemplateId));

  const getTemplateBody = (template) =>
    template?.components?.find((component) => String(component.type).toUpperCase() === "BODY")?.text || "";

  const getTemplateVariables = (template) => {
    const matches = [...getTemplateBody(template).matchAll(/\{\{\s*(\d+)\s*\}\}/g)];
    return [...new Set(matches.map((match) => match[1]))].sort((a, b) => Number(a) - Number(b));
  };

  const getLeadFieldValue = (lead, field) => {
    const values = {
      name: lead?.name,
      course: lead?.course,
      phone: lead?.phone,
      status: lead?.status,
      source: lead?.source,
      email: lead?.email,
      counsellor: lead?.assignedTo?.name,
      tag: lead?.tags?.[0],
    };
    return String(values[field] ?? "");
  };

  const getRecipientVariables = (lead) => {
    const variables = {};
    Object.entries(waVariableMappings).forEach(([number, mapping]) => {
      variables[number] = mapping?.type === "fixed"
        ? (mapping.value || "")
        : getLeadFieldValue(lead, mapping?.value || "name");
    });
    return variables;
  };

  const getRenderedPreview = (lead) => {
    if (!selectedTemplate) return "";
    const variables = getRecipientVariables(lead);
    return getTemplateBody(selectedTemplate).replace(/\{\{\s*(\d+)\s*\}\}/g, (_, number) =>
      variables[number] || `{{${number}}}`
    );
  };

  const handleWaTemplateChange = (id) => {
    setWaTemplateId(id);
    setWaSendResults(null);
    setWaError("");
    const template = waTemplates.find((item) => String(item.id) === String(id));
    const mappings = {};
    getTemplateVariables(template).forEach((number) => {
      mappings[number] = { type: "field", value: "name" };
    });
    setWaVariableMappings(mappings);
    if (selectedLeads[0]) setWaPreviewLeadId(String(getLeadId(selectedLeads[0])));
  };

  const sendBulkWhatsApp = async () => {
    if (!selectedTemplate) return setWaError("Please select an approved template.");
    if (!selectedLeads.length) return setWaError("Please select at least one lead.");

    const recipients = selectedLeads.map((lead) => ({
      name: lead.name || "",
      mobile: lead.phone || "",
      variables: getRecipientVariables(lead),
    }));

    const invalid = recipients.filter((recipient) => {
      const phone = String(recipient.mobile).replace(/\D/g, "");
      return phone.length < 10;
    });
    if (invalid.length) {
      return setWaError(`${invalid.length} selected lead(s) have invalid phone numbers. Please correct or deselect them.`);
    }

    for (const number of getTemplateVariables(selectedTemplate)) {
      const mapping = waVariableMappings[number];
      if (!mapping || (mapping.type === "fixed" && !String(mapping.value || "").trim())) {
        return setWaError(`Please configure variable {{${number}}}.`);
      }
    }

    setWaSending(true);
    setWaError("");
    setWaSendResults(null);
    try {
      const header = selectedTemplate.components?.find(
        (component) => String(component.type).toUpperCase() === "HEADER"
      );
      const mediaUrl = header?.image_url || header?.example?.header_handle?.[0] || "";
      const response = await fetch("/api/whatsapp/bulk-broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: selectedTemplate.id,
          templateName: selectedTemplate.name,
          campName: waCampaignName || `CRM Bulk - ${selectedTemplate.name}`,
          recipients,
          mediaUrl,
          mediaType: header?.format?.toLowerCase() || "",
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Broadcast failed");
      setWaSendResults(data);
      if (data.successCount > 0) toast.success(`${data.successCount} WhatsApp message(s) accepted`);
      if (data.failedCount > 0) {
        setWaError(`${data.failedCount} message(s) failed. Review the results below.`);
      } else {
        setIsBulkWhatsAppOpen(false);
        setSelectedLeadIds([]);
        setSelectedLeadRecords({});
      }
    } catch (error) {
      setWaError(error.message || "Unable to send WhatsApp messages.");
    } finally {
      setWaSending(false);
    }
  };

  const handleBulkAction = async () => {
    if (!selectedLeadIds.length) return;

    const selectedCounsellorData = counsellors.find(
      (item) => item.id === bulkCounsellor
    );

    if (bulkAction === "counsellor" && !selectedCounsellorData) {
      setBulkError("Please select a valid counsellor.");
      return;
    }

    if (bulkAction === "course" && !bulkCourse) {
      setBulkError("Please select a course.");
      return;
    }

    setBulkLoading(true);
    setBulkError("");

    try {
      const results = await Promise.allSettled(
        selectedLeadIds.map(async (id) => {
          let url = `/api/contact/${id}`;
          let method = "DELETE";
          let body;

          if (bulkAction === "counsellor") {
            url += "/change-counsellor";
            method = "POST";

            body = {
              counsellorId: selectedCounsellorData.id,
              counsellorName: selectedCounsellorData.name,
            };
          }

          if (bulkAction === "course") {
            url += "/otherCourse";
            method = "POST";

            body = {
              otherCourse: bulkCourse,
            };
          }

          const response = await fetch(url, {
            method,
            ...(body && {
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify(body),
            }),
          });

          const data = await response.json().catch(() => ({}));

          if (!response.ok) {
            throw new Error(data.message || `Failed to update lead ${id}`);
          }

          return id;
        })
      );

      const failedIds = results
        .map((result, index) =>
          result.status === "rejected"
            ? selectedLeadIds[index]
            : null
        )
        .filter(Boolean);

      const successCount = results.length - failedIds.length;

      if (failedIds.length > 0) {
        setSelectedLeadIds(failedIds);
        setSelectedLeadRecords((prev) => {
          const updated = {};
          failedIds.forEach((id) => { if (prev[id]) updated[id] = prev[id]; });
          return updated;
        });

        setBulkError(
          `${successCount} leads updated successfully. ${failedIds.length} failed. You can retry the failed leads.`
        );

        return;
      }

      toast.success(
        `${successCount} leads ${
          bulkAction === "delete"
            ? "deleted"
            : "updated"
        } successfully`
      );

      setBulkAction("");
      setSelectedLeadIds([]);
      setSelectedLeadRecords({});

      setBulkCounsellor("");
      setBulkCourse("");

      fetchLeads();
    } catch (error) {
      setBulkError(error.message || "Bulk action failed.");
    } finally {
      setBulkLoading(false);
    }
  };

  // Reusable Filter Render Logic (used in both desktop bar and mobile bottom sheet)
  const renderFilters = (isMobile = false) => {
    const controlClasses = isMobile
      ? "h-9 w-full rounded-[4px] border border-[#E3E2E0] bg-white px-2.5 text-sm text-[#37352F] outline-none focus:border-[#2383E2] focus:ring-2 focus:ring-[#2383E2]/30 disabled:bg-[rgba(55,53,47,0.04)] disabled:text-[#9B9A97]"
      : "h-7 rounded-[4px] border border-[#E3E2E0] bg-white px-2 text-sm text-[#37352F] outline-none transition-colors hover:bg-[rgba(55,53,47,0.04)] focus:ring-2 focus:ring-[#2383E2]/40 disabled:bg-[rgba(55,53,47,0.04)] disabled:text-[#9B9A97]";
    const wrapperClasses = isMobile ? "flex flex-col gap-1.5 mt-3 first:mt-0" : "flex items-center gap-2";
    const labelClasses = "text-xs text-[#787774]";

    const MobileLabel = ({ text }) => (
      isMobile ? <label className={labelClasses}>{text}</label> : null
    );

    const menuItem = (active) =>
      `flex w-full items-center justify-between px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-[rgba(55,53,47,0.06)] ${
        active ? "bg-[rgba(55,53,47,0.05)] font-medium" : ""
      }`;

    return (
      <>
        {/* Quick Date */}
        <div className={wrapperClasses}>
          <MobileLabel text="Quick date" />
          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className={controlClasses}
          >
            <option value="All">All time</option>
            <option value="Today">Today</option>
            <option value="Last3">Last 3 days</option>
            <option value="Last7">Last 7 days</option>
            <option value="Last30">Last 30 days</option>
          </select>
        </div>

        {/* Custom Date Range */}
        <div className={wrapperClasses}>
          <MobileLabel text="Custom date range" />
          <div className="flex w-full items-center gap-1.5">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className={`flex-1 ${controlClasses}`}
            />
            <span className="text-sm text-[#9B9A97]">to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className={`flex-1 ${controlClasses}`}
            />
          </div>
        </div>

        {/* Sort By */}
        <div className={wrapperClasses}>
          <MobileLabel text="Sort by" />
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className={controlClasses}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="name">Name (A-Z)</option>
          </select>
        </div>

        {/* Status */}
        <div className={`${wrapperClasses} relative status-filter-container`}>
          <MobileLabel text="Status" />

          <div className="relative w-full">
            <button
              type="button"
              onClick={() => setIsStatusOpen(!isStatusOpen)}
              className={`${controlClasses} flex w-full items-center justify-between gap-2 text-left`}
            >
              <span className="truncate">
                {statusFilter === "All" ? "All statuses" : statusFilter}
              </span>
              <ChevronDown
                size={14}
                className={`shrink-0 text-[#9B9A97] transition-transform ${
                  isStatusOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {isStatusOpen && (
              <div
                className="absolute left-0 z-50 mt-1 w-full min-w-[220px] rounded-[6px] bg-white py-1"
                style={{ boxShadow: menuShadow }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter("All");
                    setTagFilter("All");
                    setIsStatusOpen(false);
                  }}
                  className={menuItem(statusFilter === "All")}
                >
                  All statuses
                </button>

                {STATUS_OPTIONS.map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => {
                      setStatusFilter(status);
                      setTagFilter("All");
                      setIsStatusOpen(false);
                    }}
                    className={menuItem(statusFilter === status)}
                  >
                    {status}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Tags - options depend on selected status */}
        <div className={wrapperClasses}>
          <MobileLabel text="Tags" />
          <select
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            disabled={availableTags.length === 0}
            className={controlClasses}
          >
            <option value="All">
              {availableTags.length === 0 ? "No tags for this status" : "All tags"}
            </option>
            {availableTags.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </select>
        </div>

        {/* Course */}
        <div className={wrapperClasses}>
          <MobileLabel text="Course" />
          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className={controlClasses}
          >
            <option value="All">All courses</option>
            {course.map((item) => (
              <option key={item._id} value={item.name}>
                {item.name}
              </option>
            ))}
          </select>
        </div>

        {/* Source */}
        <div className={wrapperClasses}>
          <MobileLabel text="Source" />
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className={controlClasses}
          >
            <option value="All">All sources</option>
            {SOURCE_TYPES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>

        {/* Counsellor */}
        {session?.user?.role !== "counsellor" && (
          <div className={wrapperClasses}>
            <MobileLabel text="Counsellor" />
            <select
              value={selectedCounsellor}
              onChange={(e) => setSelectedCounsellor(e.target.value)}
              disabled={loading}
              className={controlClasses}
            >
              <option value="">
                {loading ? "Loading..." : "Select counsellor"}
              </option>

              {counsellors.map((counsellor) => (
                <option key={counsellor.id} value={counsellor.id}>
                  {counsellor.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Profile */}
        <div className={wrapperClasses}>
          <MobileLabel text="Profile" />
          <select
            value={profileFilter}
            onChange={(e) => setProfileFilter(e.target.value)}
            className={controlClasses}
          >
            <option value="All">All profiles</option>
            {PROFILES.map(p => (
              <option key={p} value={p}>
                {p.charAt(0).toUpperCase() + p.slice(1)}
              </option>
            ))}
          </select>
        </div>

        {/* From */}
        <div className={wrapperClasses}>
          <MobileLabel text="Website" />
          <select
            value={fromFilter}
            onChange={(e) => setFromFilter(e.target.value)}
            className={controlClasses}
          >
            <option value="All">All websites</option>
            {FROM_TYPES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
      </>
    );
  };

  const selectedLead = leads.find(l => getLeadId(l) === selectedLeadId);

  if (unauthorized) {
    return (
      <UnAuthorised />
    );
  }

  const iconBtn =
    "inline-flex h-7 w-7 items-center justify-center rounded-[4px] text-[#787774] transition-colors hover:bg-[rgba(55,53,47,0.08)]";

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#37352F]">
      <div className="px-4 py-0 sm:px-8 lg:px-[12px]">
        {/* Title */}
        <div className="flex items-center gap-3">
          <h1 className="text-[24px] font-bold leading-tight tracking-[-0.01em] sm:text-[24px]">
            Leads Management
          </h1>
        </div>
        <p className="mt-1 text-xs text-[#787774]">
          Manage and track your platform inquiries.
        </p>

        {stats && (
          <div className="mt-4">
            <DashboardStats stats={stats} />
          </div>
        )}

        {/* Status tabs + toolbar */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 max-w-full items-center gap-1 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => {
                setStatusFilter("All");
                setTagFilter("All");
              }}
              className={`inline-flex h-8 shrink-0 items-center gap-2 rounded-[8px] px-3 text-sm transition-colors ${
                statusFilter === "All"
                  ? "bg-[#F1F1EF] font-medium text-[#37352F]"
                  : "text-[#787774] hover:bg-[rgba(55,53,47,0.06)]"
              }`}
            >
              <Table2 size={15} className="shrink-0" />
              All leads
            </button>

            {STATUS_OPTIONS.map((status) => {
              const [statusPill, statusDot] = getStatusStyle(status);
              const active = statusFilter === status;

              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => {
                    setStatusFilter(status);
                    setTagFilter("All");
                  }}
                  aria-pressed={active}
                  className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[8px] px-2.5 text-sm transition-colors ${
                    active
                      ? `${statusPill} font-medium ring-1 ring-inset ring-black/10`
                      : "text-[#787774] hover:bg-[rgba(55,53,47,0.06)]"
                  }`}
                >
                  <span className={`h-2 w-2 shrink-0 rounded-full ${statusDot}`} />
                  {status}
                </button>
              );
            })}

            {(statusFilter !== "All" || tagFilter !== "All") && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter("All");
                  setTagFilter("All");
                }}
                className="ml-1 inline-flex h-8 shrink-0 items-center gap-1 rounded-[6px] px-2 text-xs font-medium text-[#D04437] transition-colors hover:bg-[#FFE2DD]"
                title="Clear status and tag filters"
              >
                <X size={13} />
                Clear
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {searchOpen || search ? (
              <div className="relative">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[#9B9A97]"
                />
                <input
                  ref={searchRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onBlur={() => {
                    if (!search) setSearchOpen(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setSearch("");
                      setSearchOpen(false);
                    }
                  }}
                  placeholder="Search name, email, phone..."
                  className="h-7 w-60 rounded-[4px] bg-white pl-7 pr-2 text-sm outline-none ring-1 ring-[#E3E2E0] placeholder:text-[#9B9A97] focus:ring-2 focus:ring-[#2383E2]/50"
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Search leads"
                className={iconBtn}
              >
                <Search size={16} />
              </button>
            )}

            <button
              onClick={() => setIsMobileFiltersOpen(true)}
              aria-label="Open filters"
              className={`${iconBtn} md:hidden`}
            >
              <Filter size={16} />
            </button>

            <select
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
              className="h-7 cursor-pointer rounded-[4px] bg-transparent px-1.5 text-sm text-[#787774] outline-none hover:bg-[rgba(55,53,47,0.08)]"
            >
              <option value={10}>10 per page</option>
              <option value={20}>20 per page</option>
              <option value={50}>50 per page</option>
              <option value={100}>100 per page</option>
              <option value={200}>200 per page</option>
              <option value={500}>500 per page</option>
            </select>

            {session?.user?.role === "admin" && (
              <button
                type="button"
                onClick={() => setIsTargetsOpen(true)}
                className="inline-flex h-7 items-center gap-1.5 rounded-[4px] px-2 text-sm text-[#787774] transition-colors hover:bg-[rgba(55,53,47,0.08)]"
              >
                <Target size={15} />
                Targets
              </button>
            )}

            {session?.user?.role === 'admin' && (
              <button
                onClick={() => exportToExcel(leads)}
                className="inline-flex h-7 items-center gap-1.5 rounded-[4px] px-2 text-sm text-[#787774] transition-colors hover:bg-[rgba(55,53,47,0.08)]"
              >
                <Sheet size={15} />
                Export
              </button>
            )}

            <button
              onClick={() => setIsAddLeadOpen(true)}
              className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-[6px] bg-[#2383E2] px-3 text-sm font-medium text-white transition-colors hover:bg-[#0077D4]"
            >
              <Plus size={15} />
              New
            </button>
          </div>
        </div>

        {/* Filter bar (desktop) */}
        <div className="mt-3 hidden flex-wrap items-center gap-2 border-t border-[#E9E9E7] pt-3 md:flex">
          <span className="mr-1 inline-flex items-center gap-1.5 text-sm text-[#787774]">
            <Filter size={14} className="text-[#9B9A97]" />
            Filters
          </span>
          {renderFilters(false)}
        </div>

        {selectedLeadIds.length > 0 && (
          <div className="sticky top-2 z-30 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E3E2E0] bg-white p-3 shadow-sm">
            <div className="flex items-center gap-2">
              <span className="flex h-7 min-w-7 items-center justify-center rounded-md bg-[#E3EFFF] px-2 text-sm font-semibold text-[#2383E2]">
                {selectedLeadIds.length}
              </span>

              <span className="text-sm font-medium text-[#37352F]">
                Leads selected
              </span>

              <button
                type="button"
                onClick={clearSelection}
                className="ml-1 text-xs text-[#787774] hover:text-red-500"
              >
                Clear selection
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setBulkAction("delete")}
                className="flex h-8 items-center gap-1.5 rounded-md border border-red-200 px-3 text-sm font-medium text-red-600 hover:bg-red-50"
              >
                <X size={14} />
                Delete
              </button>

              <button
                type="button"
                onClick={() => setBulkAction("counsellor")}
                className="flex h-8 items-center gap-1.5 rounded-md border border-[#E3E2E0] px-3 text-sm hover:bg-[#F7F7F5]"
              >
                <Users size={14} />
                Change Counsellor
              </button>

              <button
                type="button"
                onClick={() => setBulkAction("course")}
                className="flex h-8 items-center gap-1.5 rounded-md border border-[#E3E2E0] px-3 text-sm hover:bg-[#F7F7F5]"
              >
                <BookOpen size={14} />
                Change Course
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsBulkWhatsAppOpen(true);
                  setWaError("");
                  setWaSendResults(null);
                  if (selectedLeads[0]) setWaPreviewLeadId(String(getLeadId(selectedLeads[0])));
                }}
                className="flex h-8 items-center gap-1.5 rounded-md border border-green-200 px-3 text-sm font-medium text-green-700 hover:bg-green-50"
              >
                <MessageCircle size={14} />
                Bulk WhatsApp
              </button>
            </div>
          </div>
        )}

        {/* Table */}
        <div className="mt-3 overflow-x-auto">
          <div className="min-w-[1820px]">
            <div className={`${GRID} border-y border-[#E9E9E7]`}>
              <div className="flex h-[34px] items-center justify-center border-r border-[#E9E9E7]">
                <input
                  type="checkbox"
                  checked={
                    leads.length > 0 &&
                    leads.every((lead) =>
                      selectedLeadIds.includes(String(getLeadId(lead)))
                    )
                  }
                  onChange={toggleSelectAll}
                  className="h-4 w-4 cursor-pointer accent-[#2383E2]"
                  aria-label="Select all leads"
                />
              </div>
              <HeadCell icon={Type}>Name</HeadCell>
              <HeadCell icon={Phone}>Phone</HeadCell>
              <HeadCell icon={BookOpen}>Course</HeadCell>
              <HeadCell icon={Globe}>Source</HeadCell>
              <HeadCell icon={CircleDot}>Status</HeadCell>
              <HeadCell icon={Tag}>Tag</HeadCell>
              <HeadCell icon={UserRound}>Assigned to</HeadCell>
              <HeadCell icon={CalendarDays}>Created</HeadCell>
              <HeadCell icon={CalendarDays}>Last Worked</HeadCell>
              <HeadCell icon={MessageSquare} last>Last comment</HeadCell>
            </div>

            {loading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className={`${GRID} animate-pulse border-b border-[#E9E9E7]`}
                >
                  {Array.from({ length: 10 }).map((__, j) => (
                    <div
                      key={j}
                      className={`flex h-[37px] items-center px-2 ${
                        j === 8 ? "" : "border-r border-[#E9E9E7]"
                      }`}
                    >
                      <div className="h-3.5 w-3/4 rounded-[3px] bg-[rgba(55,53,47,0.08)]" />
                    </div>
                  ))}
                </div>
              ))
            ) : leads.length === 0 ? (
              <div className="border-b border-[#E9E9E7] py-16 text-center">
                <p className="text-sm font-medium">No leads found</p>
                <p className="mt-1 text-sm text-[#787774]">
                  Try adjusting your filters or search query.
                </p>
              </div>
            ) : (
              leads.map((lead) => {
                const leadId = getLeadId(lead);
                const parsedDate =
                  typeof lead.createdAt === "object" && lead.createdAt !== null
                    ? new Date(lead.createdAt.$date)
                    : new Date(lead.createdAt);

                const validDate = !Number.isNaN(parsedDate.getTime());

                const [statusPill, statusDot] = getStatusStyle(lead.status || "New Lead");
                const lastComment = lead.comments?.length
                  ? lead.comments[lead.comments.length - 1]
                  : null;
                const sourceLabel = lead.source
                  ? lead.source.charAt(0).toUpperCase() + lead.source.slice(1)
                  : 'Direct';

                return (
                  <div
                    key={leadId}
                    onClick={() => session?.user?.role !== 'manager' && setSelectedLeadId(leadId)}
                    className={`group ${GRID} border-b border-[#E9E9E7] transition-colors hover:bg-[rgba(55,53,47,0.03)] ${
                      session?.user?.role !== 'manager' ? "cursor-pointer" : ""
                    }`}
                  >
                    <Cell>
                      <input
                        type="checkbox"
                        checked={selectedLeadIds.includes(String(leadId))}
                        onChange={() => toggleLeadSelection(lead)}
                        onClick={(e) => e.stopPropagation()}
                        className="h-4 w-4 cursor-pointer accent-[#2383E2]"
                        aria-label={`Select ${lead.name}`}
                      />
                    </Cell>
                    <Cell>
                      <span className="truncate font-medium">{lead.name}</span>
                      {lead.from && (
                        <Tagged className="bg-[#FFE2DD] text-[#5D1715]">
                          {lead.from}
                        </Tagged>
                      )}
                    </Cell>

                    <Cell>
                      {lead.phone ? (
                        <span className="truncate tabular-nums text-[#787774]">
                          {lead.phone}
                        </span>
                      ) : (
                        <Empty />
                      )}
                    </Cell>

                    <Cell>
                      {lead.course ? (
                        <Tagged className="capitalize">
                          {lead.course}
                        </Tagged>
                      ) : (
                        <span className="text-[#C7C6C3]">N/A</span>
                      )}
                    </Cell>

                    <Cell>
                      <Tagged className="">{sourceLabel}</Tagged>
                    </Cell>

                    <Cell>
                      <span
                        className={`inline-flex max-w-full items-center gap-1.5 truncate rounded-full px-2 py-0.5 text-sm leading-5 ${statusPill}`}
                      >
                        <span className={`h-2 w-2 shrink-0 rounded-full ${statusDot}`} />
                        <span className="truncate">{lead.status || "New Lead"}</span>
                      </span>
                    </Cell>

                    <Cell>
                      <span
                        className={`inline-flex max-w-full items-center gap-1.5 truncate rounded-full px-2 py-0.5 text-sm leading-5 ${statusPill}`}
                      >
                        <span className={`h-2 w-2 shrink-0 rounded-full ${statusDot}`} />
                        <span className="truncate">{lead.tags?.[0] || lead.status}</span>
                      </span>
                    </Cell>

                    <Cell>
                      <span
                        className={`truncate ${
                          lead.assignedTo?.name ? "" : "text-[#C7C6C3]"
                        }`}
                      >
                        {lead.assignedTo?.name ? lead.assignedTo.name : "No counsellor"}
                      </span>
                      {session?.user?.role !== 'manager' && (
                        <button
                          type="button"
                          title="Change counsellor"
                          aria-label="Change counsellor"
                          onClick={(e) => {
                            e.stopPropagation();
                            setChangeCounsellorModal(true);
                            setSelectedLeadId(leadId);
                          }}
                          className={`ml-auto shrink-0 rounded-[4px] p-1 text-[#787774] opacity-0 transition-opacity focus:opacity-100 group-hover:opacity-100 ${hoverBg}`}
                        >
                          <Pencil size={13} />
                        </button>
                      )}
                    </Cell>

                    <Cell>
                      {validDate ? (
                        <span className="truncate text-[#787774]">
                          {parsedDate.toLocaleDateString("en-GB")}{" "}
                          <span className="text-[#9B9A97]">
                            {parsedDate.toLocaleTimeString("en-GB", {
                              hour: "2-digit",
                              minute: "2-digit",
                              hour12: true,
                            })}
                          </span>
                        </span>
                      ) : (
                        <Empty />
                      )}
                    </Cell>

                    <Cell>
                      {lead.updatedAt ? (
                        <span className="truncate text-[#787774]">
                          {new Date(lead.updatedAt).toLocaleDateString("en-IN")}
                          <span className="ml-1 text-[#9B9A97]">
                            {new Date(lead.updatedAt).toLocaleTimeString("en-IN", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </span>
                      ) : (
                        <Empty />
                      )}
                    </Cell>

                    <Cell last>
                      {lastComment ? (
                        <span
                          className="truncate"
                          title={`${lastComment.text}\n${new Date(
                            lastComment.createdAt
                          ).toLocaleString("en-IN", {
                            timeZone: "Asia/Kolkata",
                            day: "2-digit",
                            month: "2-digit",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit",
                            hour12: true,
                          })}${
                            lastComment.createdBy?.name
                              ? ` - ${lastComment.createdBy.name}`
                              : ""
                          }`}
                        >
                          {lastComment.text}
                        </span>
                      ) : (
                        <span className="text-[#C7C6C3]">No comments</span>
                      )}
                    </Cell>
                  </div>
                );
              })
            )}

            {!loading && (
              <div className="flex items-center gap-x-6 px-2 py-2 text-[13px] text-[#9B9A97]">
                <span>
                  <span className="uppercase tracking-wide">Count</span>
                  <span className="ml-1.5 text-[#37352F]">{leads.length}</span>
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Pagination Controls */}
        {!loading && pages > 1 && (
          <div className="mt-4 flex items-center justify-between">
            <p className="text-[13px] text-[#9B9A97]">
              Page {page} of {pages}
            </p>
            <div className="flex gap-1">
              <button
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
                className="h-7 rounded-[4px] border border-[#E3E2E0] bg-white px-3 text-sm transition-colors hover:bg-[rgba(55,53,47,0.06)] disabled:opacity-40"
              >
                Previous
              </button>
              <button
                disabled={page === pages}
                onClick={() => setPage((p) => p + 1)}
                className="h-7 rounded-[4px] border border-[#E3E2E0] bg-white px-3 text-sm transition-colors hover:bg-[rgba(55,53,47,0.06)] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* --- TARGETS SIDEBAR (admin only) --- */}
    
        <TargetsSidebar
          open={isTargetsOpen}
          onClose={() => setIsTargetsOpen(false)}
          month={achievementMonth}
          setMonth={setAchievementMonth}
          report={achievementReport}
          loading={achievementLoading}
          onRefresh={fetchAchievementReport}
          expandedCounsellor={expandedCounsellor}
          setExpandedCounsellor={setExpandedCounsellor}
          formatINR={formatINR}
        />
      {/* --- SIDEBAR (Lead Details) --- */}
      {selectedLead && (
        <LeadDetails
          selectedLead={selectedLead}
          setSelectedLeadId={setSelectedLeadId}
          setDeleteModal={setDeleteModal}
          getLeadId={getLeadId}
          updateLeadStatus={updateLeadStatus}
          addComment={addComment}
          setIsWhatsAppModalOpen={setIsWhatsAppModalOpen}
          formatDate={formatDate}
          setFollowUpOpen={setFollowUpOpen}
          setOtherCourse={setOtherCourse}
          course={course}
          STATUSES={STATUS_OPTIONS} />
      )}
      {deleteModal.open && (
        <LeadDelete
          deleteModal={deleteModal}
          setDeleteModal={setDeleteModal}
          handleDelete={handleDelete}
          setSelectedLeadId={setSelectedLeadId}
          setLeads={setLeads}
          toast={toast}
          getLeadId={getLeadId}
        />
      )}
      {/* --- ADD LEAD MODAL --- */}
      {isAddLeadOpen && (
        <LeadAdd
          setIsAddLeadOpen={setIsAddLeadOpen}
          handleAddLead={handleAddLead}
          counsellors={counsellors}
          PROFILES={PROFILES}
          course={course}
        />
      )}

      {followUpOpen && <FolloUpModal selectedLead={selectedLeadId} setFollowUpOpen={setFollowUpOpen} fetchLeads={fetchLeads} />}
      {otherCourse && <OtherCourseModal selectedLead={selectedLeadId} setOtherCourse={setOtherCourse} course={course} />}
      {changeCounsellorModal && <ChangeCounsellor selectedLead={selectedLeadId} counsellor={counsellors} setChangeCounsellorModal={setChangeCounsellorModal} />}

      {/* --- BULK ACTION MODAL --- */}
      {bulkAction && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !bulkLoading) {
              setBulkAction("");
              setBulkError("");
            }
          }}
        >
          <div className="w-full max-w-[440px] rounded-lg bg-white p-6 shadow-xl">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xl font-semibold text-[#37352F]">
                {bulkAction === "delete"
                  ? "Delete selected leads"
                  : bulkAction === "counsellor"
                  ? "Change counsellor"
                  : "Change course"}
              </h2>

              <button
                type="button"
                disabled={bulkLoading}
                onClick={() => {
                  setBulkAction("");
                  setBulkError("");
                }}
                className="rounded p-1 hover:bg-gray-100 disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            <p className="mb-4 text-sm text-[#787774]">
              This action will apply to {selectedLeadIds.length} selected leads.
            </p>

            {bulkAction === "delete" && (
              <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">
                Are you sure you want to permanently delete these leads?
                This action cannot be undone.
              </div>
            )}

            {bulkAction === "counsellor" && (
              <select
                value={bulkCounsellor}
                onChange={(e) => setBulkCounsellor(e.target.value)}
                className="w-full rounded-md border border-[#E3E2E0] bg-white px-3 py-2 text-sm outline-none focus:border-[#2383E2]"
              >
                <option value="">Select counsellor</option>

                {counsellors.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            )}

            {bulkAction === "course" && (
              <select
                value={bulkCourse}
                onChange={(e) => setBulkCourse(e.target.value)}
                className="w-full rounded-md border border-[#E3E2E0] bg-white px-3 py-2 text-sm outline-none focus:border-[#2383E2]"
              >
                <option value="">Select course</option>

                {course.map((item) => (
                  <option key={item._id} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </select>
            )}

            {bulkError && (
              <div className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
                {bulkError}
              </div>
            )}

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={bulkLoading}
                onClick={() => {
                  setBulkAction("");
                  setBulkError("");
                }}
                className="rounded-md border border-[#E3E2E0] px-4 py-2 text-sm hover:bg-gray-50"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={
                  bulkLoading ||
                  (bulkAction === "counsellor" && !bulkCounsellor) ||
                  (bulkAction === "course" && !bulkCourse)
                }
                onClick={handleBulkAction}
                className={`flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-50 ${
                  bulkAction === "delete"
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-[#2383E2] hover:bg-[#0077D4]"
                }`}
              >
                {bulkLoading && (
                  <Loader2 size={15} className="animate-spin" />
                )}

                {bulkLoading
                  ? "Processing..."
                  : bulkAction === "delete"
                  ? "Delete Leads"
                  : "Apply Changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- BULK WHATSAPP MODAL --- */}
      {isBulkWhatsAppOpen && (
        <div className="fixed inset-0 z-[130] flex items-end justify-center bg-[#37352F]/40 sm:items-center sm:p-4">
          <div className="flex max-h-[94vh] w-full max-w-[980px] flex-col overflow-hidden rounded-t-2xl bg-white text-[#37352F] shadow-[0_0_0_1px_rgba(55,53,47,.09),0_16px_48px_rgba(15,15,15,.2)] sm:rounded-xl">
            {/* ---------- Header ---------- */}
            <div className="flex items-start justify-between gap-4 border-b border-[rgba(55,53,47,.09)] px-5 py-4 sm:px-6">
              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#F7F6F3]">
                  <Megaphone size={16} />
                </span>
                <div className="min-w-0">
                  <h2 className="text-[17px] font-semibold leading-6">Bulk WhatsApp broadcast</h2>
                  <p className="text-[13px] text-[#787774]">Send an approved template, personalised for each lead.</p>
                </div>
              </div>
              <button type="button" disabled={waSending} onClick={() => setIsBulkWhatsAppOpen(false)} aria-label="Close" className="rounded p-1.5 text-[#787774] hover:bg-[#F7F6F3] disabled:opacity-40">
                <X size={18} />
              </button>
            </div>

            {/* ---------- Body ---------- */}
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="grid lg:grid-cols-[minmax(0,1fr)_360px]">
                {/* ===== Left: setup ===== */}
                <div className="space-y-7 px-5 py-6 sm:px-6">
                  {/* Properties */}
                  <section>
                    <h3 className="mb-2 text-xs font-medium text-[#787774]">Setup</h3>
                    <div className="divide-y divide-[rgba(55,53,47,.09)] rounded-lg border border-[rgba(55,53,47,.09)]">
                      <div className="grid items-center gap-1 px-3 py-2.5 sm:grid-cols-[130px_1fr] sm:gap-3">
                        <span className="flex items-center gap-2 text-[13px] text-[#787774]"><Users size={14} /> Recipients</span>
                        <span className="text-sm">
                          <span className="rounded bg-[#F7F6F3] px-2 py-0.5 font-medium">{selectedLeads.length} leads</span>
                          <span className="ml-2 text-xs text-[#787774]">each gets their own message</span>
                        </span>
                      </div>

                      <label className="grid items-center gap-1 px-3 py-2.5 sm:grid-cols-[130px_1fr] sm:gap-3">
                        <span className="text-[13px] text-[#787774]">Campaign name</span>
                        <input
                          value={waCampaignName}
                          onChange={(e) => setWaCampaignName(e.target.value)}
                          placeholder="e.g. November course follow-up"
                          className="w-full rounded bg-transparent px-2 py-1 text-sm outline-none placeholder:text-[#B4B2AD] hover:bg-[#F7F6F3] focus:bg-white focus:ring-2 focus:ring-[#2383E2]/40"
                        />
                      </label>

                      <label className="grid items-center gap-1 px-3 py-2.5 sm:grid-cols-[130px_1fr] sm:gap-3">
                        <span className="text-[13px] text-[#787774]">Template</span>
                        <select
                          value={waTemplateId}
                          onChange={(e) => handleWaTemplateChange(e.target.value)}
                          className="w-full rounded bg-transparent px-2 py-1.5 text-sm outline-none hover:bg-[#F7F6F3] focus:bg-white focus:ring-2 focus:ring-[#2383E2]/40"
                        >
                          <option value="">Choose an approved template</option>
                          {waTemplates.map((template) => (
                            <option key={template.id} value={template.id}>
                              {template.name} ({template.category || "UTILITY"})
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    {!waTemplates.length && (
                      <p className="mt-2 flex items-start gap-1.5 text-xs text-[#E03E3E]">
                        <AlertCircle size={13} className="mt-0.5 shrink-0" />
                        No approved templates found in localStorage key: {WHATSAPP_TEMPLATE_STORAGE_KEY}
                      </p>
                    )}
                  </section>

                  {/* Variables */}
                  {selectedTemplate && (
                    <section>
                      <h3 className="mb-2 text-xs font-medium text-[#787774]">Variables</h3>
                      {getTemplateVariables(selectedTemplate).length === 0 ? (
                        <div className="rounded-lg bg-[#F7F6F3] px-3 py-3 text-[13px] text-[#787774]">
                          This template has no body variables. Nothing to map.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {getTemplateVariables(selectedTemplate).map((number) => {
                            const mapping = waVariableMappings[number] || { type: "field", value: "name" };
                            const seg = (active) =>
                              `rounded px-2.5 py-1 text-xs transition ${active ? "bg-white font-medium shadow-sm" : "text-[#787774] hover:text-[#37352F]"}`;
                            return (
                              <div key={number} className="rounded-lg border border-[rgba(55,53,47,.09)] p-3">
                                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                                  <code className="rounded bg-[#F7F6F3] px-1.5 py-0.5 text-[13px] text-[#EB5757]">{`{{${number}}}`}</code>
                                  <div className="flex rounded-md bg-[#F1F0EE] p-0.5">
                                    <button type="button" onClick={() => setWaVariableMappings((prev) => ({ ...prev, [number]: { type: "field", value: "name" } }))} className={seg(mapping.type === "field")}>Lead field</button>
                                    <button type="button" onClick={() => setWaVariableMappings((prev) => ({ ...prev, [number]: { type: "fixed", value: "" } }))} className={seg(mapping.type === "fixed")}>Fixed value</button>
                                  </div>
                                </div>
                                {mapping.type === "field" ? (
                                  <select
                                    value={mapping.value}
                                    onChange={(e) => setWaVariableMappings((prev) => ({ ...prev, [number]: { type: "field", value: e.target.value } }))}
                                    className="w-full rounded-md border border-[rgba(55,53,47,.16)] bg-white px-2.5 py-2 text-sm outline-none focus:ring-2 focus:ring-[#2383E2]/40"
                                  >
                                    <option value="name">Lead Name</option><option value="course">Course</option><option value="phone">Phone</option><option value="status">Status</option><option value="source">Source</option><option value="email">Email</option><option value="counsellor">Counsellor</option><option value="tag">Tag</option>
                                  </select>
                                ) : (
                                  <input
                                    value={mapping.value}
                                    onChange={(e) => setWaVariableMappings((prev) => ({ ...prev, [number]: { type: "fixed", value: e.target.value } }))}
                                    placeholder="Enter a fixed value"
                                    className="w-full rounded-md border border-[rgba(55,53,47,.16)] bg-white px-2.5 py-2 text-sm outline-none placeholder:text-[#B4B2AD] focus:ring-2 focus:ring-[#2383E2]/40"
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  )}

                  {/* Error */}
                  {waError && (
                    <div className="flex items-start gap-2 rounded-lg bg-[#FDEBEC] px-3 py-2.5 text-[13px] text-[#9F2F2D]">
                      <AlertCircle size={15} className="mt-0.5 shrink-0" />
                      {waError}
                    </div>
                  )}

                  {/* Results */}
                  {waSendResults && (
                    <section>
                      <div className="mb-2 flex items-center justify-between">
                        <h3 className="text-xs font-medium text-[#787774]">Results</h3>
                        <div className="flex gap-2 text-xs">
                          <span className="rounded bg-[#EDF3EC] px-2 py-0.5 text-[#1C3829]">{waSendResults.successCount} accepted</span>
                          <span className="rounded bg-[#FDEBEC] px-2 py-0.5 text-[#5D1715]">{waSendResults.failedCount} failed</span>
                        </div>
                      </div>
                      <div className="max-h-44 divide-y divide-[rgba(55,53,47,.09)] overflow-y-auto rounded-lg border border-[rgba(55,53,47,.09)]">
                        {waSendResults.results?.map((item, index) => (
                          <div key={`${item.mobile}-${index}`} className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
                            <span className="min-w-0 truncate">
                              {item.name} <span className="text-[#787774]">{item.mobile}</span>
                            </span>
                            <span className={`flex shrink-0 items-center gap-1 text-xs ${item.success ? "text-[#448361]" : "text-[#E03E3E]"}`}>
                              {item.success && <Check size={12} />}
                              {item.success ? "Accepted" : item.message}
                            </span>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>

                {/* ===== Right: mobile preview ===== */}
                <aside className="border-t border-[rgba(55,53,47,.09)] bg-[#F7F6F3] px-5 py-6 lg:border-l lg:border-t-0">
                  <div className="lg:sticky lg:top-6">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <h3 className="text-xs font-medium text-[#787774]">Preview</h3>
                    </div>

                    {/* Phone frame */}
                    <div className="mx-auto w-full max-w-[280px] rounded-[34px] bg-[#1F1F1F] p-2 shadow-[0_12px_32px_rgba(15,15,15,.18)]">
                      <div className="flex h-[510px] flex-col overflow-hidden rounded-[27px] bg-[#EFEAE2]">
                        {/* status + chat header */}
                        <div className="bg-[#F0F2F5]">
                          <div className="flex items-center justify-between px-5 pt-2.5 text-[10px] font-semibold">
                            <span>9:41</span>
                            <span className="h-4 w-16 rounded-full bg-[#1F1F1F]" aria-hidden="true" />
                            <span>100%</span>
                          </div>
                          <div className="flex items-center gap-2 px-2.5 pb-2.5 pt-2">
                            <ChevronLeft size={18} className="text-[#54656F]" />
                            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#DFE5E7] text-[11px] font-semibold text-[#54656F]">
                              {(() => {
                                const l = selectedLeads.find((x) => String(getLeadId(x)) === waPreviewLeadId) || selectedLeads[0];
                                return String(l?.name || l?.phone || "?").trim().charAt(0).toUpperCase();
                              })()}
                            </span>
                            <div className="min-w-0 flex-1 leading-tight">
                              <p className="truncate text-xs font-semibold">
                                {(selectedLeads.find((x) => String(getLeadId(x)) === waPreviewLeadId) || selectedLeads[0])?.name || "Lead"}
                              </p>
                              <p className="text-[10px] text-[#667781]">online</p>
                            </div>
                            <Video size={15} className="text-[#54656F]" />
                            <Phone size={14} className="text-[#54656F]" />
                          </div>
                        </div>

                        {/* messages */}
                        <div className="flex-1 overflow-y-auto px-3 py-3">
                          {selectedTemplate ? (
                            (() => {
                              const previewLead = selectedLeads.find((lead) => String(getLeadId(lead)) === waPreviewLeadId) || selectedLeads[0];
                              const header = selectedTemplate.components?.find((c) => String(c.type).toUpperCase() === "HEADER");
                              const footer = selectedTemplate.components?.find((c) => String(c.type).toUpperCase() === "FOOTER");
                              const buttons = selectedTemplate.components?.find((c) => String(c.type).toUpperCase() === "BUTTONS");
                              return (
                                <div className="max-w-[92%]">
                                  <div className="rounded-lg rounded-tl-none bg-white px-2.5 py-2 text-[12.5px] leading-[1.45] shadow-[0_1px_0.5px_rgba(11,20,26,.13)]">
                                    {header?.format && String(header.format).toUpperCase() === "TEXT" && (
                                      <p className="mb-1 font-semibold">{header.text}</p>
                                    )}
                                    <p className="whitespace-pre-wrap text-[#111B21]">{getRenderedPreview(previewLead)}</p>
                                    {footer?.text && <p className="mt-1.5 text-[11px] text-[#667781]">{footer.text}</p>}
                                    <p className="mt-1 text-right text-[10px] text-[#667781]">9:41</p>
                                  </div>
                                  {buttons?.buttons?.map((button, i) => (
                                    <div key={i} className="mt-1 rounded-lg bg-white py-2 text-center text-[12px] font-medium text-[#027EB5] shadow-[0_1px_0.5px_rgba(11,20,26,.13)]">
                                      {button.text}
                                    </div>
                                  ))}
                                </div>
                              );
                            })()
                          ) : (
                            <div className="flex h-full items-center justify-center px-6 text-center text-xs text-[#667781]">
                              Choose a template to see how it looks on your lead's phone.
                            </div>
                          )}
                        </div>

                        {/* fake input bar */}
                        <div className="flex items-center gap-2 bg-[#F0F2F5] px-3 py-2">
                          <div className="h-7 flex-1 rounded-full bg-white" />
                          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#00A884]">
                            <SendIcon className="h-3 w-3 text-white" />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </aside>
              </div>
            </div>

            {/* ---------- Footer ---------- */}
            <div className="flex items-center justify-between gap-3 border-t border-[rgba(55,53,47,.09)] bg-white px-5 py-3 sm:px-6">
              <p className="hidden text-xs text-[#787774] sm:block">
                {selectedLeads.length} {selectedLeads.length === 1 ? "lead" : "leads"} selected
              </p>
              <div className="flex w-full justify-end gap-2 sm:w-auto">
                <button type="button" disabled={waSending} onClick={() => setIsBulkWhatsAppOpen(false)} className="rounded-md px-3.5 py-2 text-sm text-[#37352F] hover:bg-[#F7F6F3] disabled:opacity-40">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={waSending || !selectedTemplate || !selectedLeads.length}
                  onClick={sendBulkWhatsApp}
                  className="flex flex-1 items-center justify-center gap-2 rounded-md bg-[#37352F] px-4 py-2 text-sm font-medium text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none"
                >
                  {waSending && <Loader2 size={15} className="animate-spin" />}
                  {waSending ? "Sending..." : `Send to ${selectedLeads.length} leads`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <MobileFilter
        isMobileFiltersOpen={isMobileFiltersOpen}
        setIsMobileFiltersOpen={setIsMobileFiltersOpen}
        renderFilters={renderFilters}
      />
    </div>
  );
}