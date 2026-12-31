"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  Award,
  CalendarCheck,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  IndianRupee,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
  Wallet,
  Wrench,
  X,
  BookOpen,
  FileText,
} from "lucide-react";
import BulkWhatsAppModal from "../BulkWhatsAppModal";
import { BadDebtList, BadDebtSection } from "../batches/BadDepts";
import Link from "next/link";

const TABS = ["Overview", "Students", "Tools Planing", "Trainers"];

/* ---------- Notion palette ---------- */
const ink = "text-[#37352f]";
const muted = "text-[#787774]";
const line = "border-[#e9e9e7]";
const hoverBg = "hover:bg-[#f7f6f3]";

const TAGS = {
  gray: "bg-[#e3e2e0] text-[#32302c]",
  green: "bg-[#dbeddb] text-[#1c3829]",
  yellow: "bg-[#fdecc8] text-[#402c1b]",
  red: "bg-[#ffe2dd] text-[#5d1715]",
  blue: "bg-[#d3e5ef] text-[#183347]",
  purple: "bg-[#e8deee] text-[#412454]",
};

const STATUS_COLOR = {
  active: "green",
  upcoming: "blue",
  inactive: "gray",
  completed: "purple",
  paid: "green",
  partial: "yellow",
  due: "red",
  pending: "yellow",
  baddebt: "red",
};

const inputClass =
  "w-full rounded-md border border-[#e0dfdc] bg-white px-2.5 py-1.5 text-sm text-[#37352f] outline-none transition focus:border-[#2383e2] focus:ring-2 focus:ring-[#2383e2]/20";

const CERT_API = "/api/student-certifications";
const ACTIVE_CERTS_API = "/api/certifications/active";

/* ---------- Formatters ---------- */
const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);

const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const formatTime = (value) => {
  if (!value) return "—";
  const [hours, minutes] = value.split(":");
  const date = new Date();
  date.setHours(Number(hours), Number(minutes), 0, 0);
  return date.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
};

// Fee split for one student: certification part, course part, paid, balance
const feeBreakdown = (student, cert) => {
  const totalFee = Number(student?.totalFee) || 0;
  const paidFee = Number(student?.paidFee) || 0;
  const certAmount = Number(cert?.landingPrice) || 0;
  return {
    totalFee,
    paidFee,
    certAmount,
    courseFee: Math.max(totalFee - certAmount, 0),
    balance: Math.max(Number(student?.balanceDue ?? totalFee - paidFee) || 0, 0),
  };
};

async function request(url, method, payload) {
  const response = await fetch(url, {
    method,
    cache: "no-store",
    credentials: "include",
    headers: payload ? { "Content-Type": "application/json" } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const result = await response.json();
  if (!response.ok || !result.success) {
    throw new Error(result.message || "Request failed");
  }
  return result;
}

/* ---------- Small building blocks ---------- */
function Tag({ color = "gray", children }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium capitalize ${TAGS[color]}`}
    >
      {children}
    </span>
  );
}

function Status({ value }) {
  const label = value || "unknown";
  return (
    <Tag color={STATUS_COLOR[String(label).toLowerCase()] || "gray"}>
      {label}
    </Tag>
  );
}

function Btn({ children, variant = "ghost", className = "", ...props }) {
  const styles = {
    ghost: `${hoverBg} ${muted} hover:text-[#37352f]`,
    outline: `border ${line} ${ink} ${hoverBg}`,
    primary: "bg-[#2383e2] text-white hover:bg-[#0b6ec5] disabled:opacity-50",
    danger: "bg-[#eb5757] text-white hover:bg-[#d64545] disabled:opacity-50",
  };
  return (
    <button
      {...props}
      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm transition ${styles[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

function IconBtn({ danger, className = "", ...props }) {
  return (
    <button
      {...props}
      className={`rounded p-1.5 text-[#9b9a97] transition ${
        danger
          ? "hover:bg-[#ffe2dd] hover:text-[#eb5757]"
          : "hover:bg-[#efeeec] hover:text-[#37352f]"
      } ${className}`}
    />
  );
}

function Modal({ title, onClose, children, width = "max-w-lg" }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className={`max-h-[90vh] w-full ${width} overflow-y-auto rounded-lg bg-white shadow-[0_0_0_1px_rgba(15,15,15,0.05),0_16px_40px_rgba(15,15,15,0.2)]`}
      >
        <div className="flex items-center justify-between px-5 pt-4">
          <h2 className={`text-base font-semibold ${ink}`}>{title}</h2>
          <IconBtn onClick={onClose} aria-label="Close">
            <X size={16} />
          </IconBtn>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block space-y-1">
      <span className={`text-xs ${muted}`}>{label}</span>
      {children}
    </label>
  );
}

function Prop({ icon: Icon, label, children }) {
  return (
    <div className="flex flex-row sm:block min-h-8 items-center gap-2 py-0.5 text-sm">
      <div className={`flex w-36 shrink-0 items-center gap-2 ${muted}`}>
        <Icon size={14} />
        {label}
      </div>
      <div className={ink}>{children || "—"}</div>
    </div>
  );
}

function Callout({ icon: Icon, label, value, sub }) {
  return (
    <div className={`r border-b ${line} px-3.5 py-3`}>
      <div className={`flex items-center gap-1.5 text-xs ${muted}`}>
        <Icon size={13} />
        {label}
      </div>
      <p className={`mt-1.5 text-xl font-semibold ${ink}`}>{value}</p>
      {sub && <p className={`mt-0.5 text-xs ${muted}`}>{sub}</p>}
    </div>
  );
}

function Empty({ text }) {
  return <div className={`px-3 py-8 text-center text-sm ${muted}`}>{text}</div>;
}

function SelectionBar({ count, onClear, onWhatsApp }) {
  if (!count) return null;
  return (
    <div className="sticky top-2 z-30 mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E3E2E0] bg-white p-3 shadow-sm">
      <div className="flex items-center gap-2">
        <span className="flex h-7 min-w-7 items-center justify-center rounded-md bg-[#E3EFFF] px-2 text-sm font-semibold text-[#2383E2]">
          {count}
        </span>
        <span className="text-sm font-medium">selected</span>
        <button type="button" onClick={onClear} className="ml-1 text-xs text-[#787774] hover:text-red-500">
          Clear selection
        </button>
      </div>
      <button
        type="button"
        onClick={onWhatsApp}
        className="flex h-8 items-center gap-1.5 rounded-md border border-green-200 px-3 text-sm font-medium text-green-700 hover:bg-green-50"
      >
        <MessageCircle size={14} />
        Bulk WhatsApp
      </button>
    </div>
  );
}

function SectionTitle({ title, hint, action }) {
  return (
    <div className="mb-2 flex items-end justify-between gap-3">
      <div>
        <h2 className={`text-lg font-semibold ${ink}`}>{title}</h2>
        {hint && <p className={`text-sm ${muted}`}>{hint}</p>}
      </div>
      {action}
    </div>
  );
}

/* ---------- "Are you sure?" popup ---------- */
function ConfirmDialog({ confirm, busy, onCancel, onConfirm }) {
  return (
    <Modal title={confirm.title} onClose={onCancel} width="max-w-md">
      <p className={`text-sm leading-relaxed ${ink}`}>{confirm.message}</p>
      <div className="mt-5 flex justify-end gap-2">
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn
          variant={confirm.danger ? "danger" : "primary"}
          disabled={busy}
          onClick={onConfirm}
        >
          {busy ? "Saving..." : confirm.confirmLabel || "Confirm"}
        </Btn>
      </div>
    </Modal>
  );
}

/* ---------- Main page ---------- */
const EMPTY_SESSION = {
  date: "",
  endDate: "",
  toolId: "",
  notes: "",
  status: "upcoming",
};

export default function BatchDetails({ batchId, onBack, session }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Tab and open student are kept in the URL (?tab=Students&student=ID)
  const tab = searchParams.get("tab") || "Overview";
  const openStudentId = searchParams.get("student") || "";

  const setParams = useCallback(
    (updates) => {
      const params = new URLSearchParams(searchParams.toString());
      Object.entries(updates).forEach(([key, value]) =>
        value ? params.set(key, value) : params.delete(key)
      );
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname, searchParams]
  );

  const setTab = (next) => setParams({ tab: next === "Overview" ? null : next });
  const openStudent = (student) => setParams({ student: String(student.studentId) });
  const closeStudent = () => setParams({ student: null });

  const [data, setData] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [batchCourses, setBatchCourses] = useState([]);
  const [batchToolCatalogue, setBatchToolCatalogue] = useState([]);
  const [batchTrainerCatalogue, setBatchTrainerCatalogue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Certifications sold in this batch
  const [certRecords, setCertRecords] = useState([]);
  const [certOptions, setCertOptions] = useState(null); // active certifications, loaded on demand
  const [certOptionsError, setCertOptionsError] = useState("");
  const [certStudent, setCertStudent] = useState(null);

  // Tool-wise daily attendance
  const [attendanceSessionId, setAttendanceSessionId] = useState("");
  const [attendanceDate, setAttendanceDate] = useState("");
  const [attendanceRows, setAttendanceRows] = useState([]);
  const [attendanceStats, setAttendanceStats] = useState(null);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceSaving, setAttendanceSaving] = useState(false);
  const [attendanceError, setAttendanceError] = useState("");

  const [editBatch, setEditBatch] = useState(false);
  const [editStudent, setEditStudent] = useState(null);
  const [notesStudent, setNotesStudent] = useState(null);
  const [studentNotes, setStudentNotes] = useState("");
  const [notesSaving, setNotesSaving] = useState(false);
  const [sessionModal, setSessionModal] = useState(null); // null | {id?}
  const [batchForm, setBatchForm] = useState({});
  const [studentForm, setStudentForm] = useState({});
  const [sessionForm, setSessionForm] = useState(EMPTY_SESSION);
  const [confirm, setConfirm] = useState(null);

  // Multi-select + bulk WhatsApp (students and demo requests)
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [selectedDemoIds, setSelectedDemoIds] = useState([]);
  const [waTarget, setWaTarget] = useState(null); // null | "students" | "demos"

  // Demo request notes
  const [notesDemo, setNotesDemo] = useState(null);
  const [demoNotes, setDemoNotes] = useState("");
  const [demoNotesSaving, setDemoNotesSaving] = useState(false);

  // Assign student modal
  const [assignModal, setAssignModal] = useState(false);

  // Add fee payment modal
  const [feePaymentStudent, setFeePaymentStudent] = useState(null);
  const [feePaymentAmount, setFeePaymentAmount] = useState("");
  const [feePaymentDate, setFeePaymentDate] = useState(() => {
    const date = new Date();
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 10);
  });
  const [feePaymentNote, setFeePaymentNote] = useState("");
  const [feePaymentSaving, setFeePaymentSaving] = useState(false);

  const endpoint = `/api/batches/${batchId}`;
  const sessionsEndpoint = `${endpoint}/sessions`;
  const attendanceEndpoint = `${endpoint}/attendance`;

  const userRole = session?.user?.role;
  const showsCertifications = Boolean(userRole) && !["trainer", "trainerManager"].includes(userRole);

  const loadBatch = useCallback(async () => {
    if (!batchId) return;
    setLoading(true);
    setError("");
    try {
      const canLoadEditorCatalogues = !["trainer", "placemenCell"].includes(userRole);
      const [batchResult, sessionResult, certResult, courseResult, toolResult, trainerResult] = await Promise.all([
        request(endpoint, "GET"),
        request(sessionsEndpoint, "GET"),
        // Certifications and editor catalogues are extra info; failures must not break the page.
        showsCertifications
          ? request(`${CERT_API}?batchId=${batchId}`, "GET").catch(() => null)
          : null,
        canLoadEditorCatalogues ? request("/api/course/details", "GET").catch(() => null) : null,
        canLoadEditorCatalogues ? request("/api/tools", "GET").catch(() => null) : null,
        canLoadEditorCatalogues ? request("/api/trainers", "GET").catch(() => null) : null,
      ]);
      setData(batchResult.data);
      setSessions(sessionResult.data || []);
      setCertRecords(certResult?.data || []);
      if (courseResult?.data) setBatchCourses(courseResult.data);
      if (toolResult?.data) setBatchToolCatalogue(toolResult.data);
      if (trainerResult?.data) setBatchTrainerCatalogue(trainerResult.data);
    } catch (err) {
      setError(err.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  }, [batchId, endpoint, sessionsEndpoint, showsCertifications, userRole]);

  useEffect(() => {
    loadBatch();
  }, [loadBatch]);

  // Select an ongoing session for attendance.
  // Trainers are limited to their assigned tools; trainer managers can
  // access every ongoing tool session in this batch.
  useEffect(() => {
    const role = session?.user?.role;
    if (!data || !["trainer", "trainerManager"].includes(role)) return;

    const today = (() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    })();

    const trainerId = String(session?.user?.id || "");
    const assignedIds = new Set(
      (data.toolTrainerAssignments || [])
        .filter((item) => String(item.trainerId) === trainerId)
        .map((item) => String(item.toolId))
    );

    const eligible = sessions.filter((item) =>
      item.status === "ongoing" &&
      item.toolId &&
      item.date &&
      item.endDate &&
      today >= item.date &&
      today <= item.endDate &&
      (role === "trainerManager" || assignedIds.has(String(item.toolId)))
    );

    if (eligible.length) {
      setAttendanceSessionId((current) =>
        eligible.some((item) => String(item.id) === current)
          ? current
          : String(eligible[0].id)
      );
      setAttendanceDate((current) =>
        current && current >= eligible[0].date && current <= eligible[0].endDate
          ? current
          : today
      );
    } else {
      setAttendanceSessionId("");
      setAttendanceRows([]);
      setAttendanceStats(null);
      if (searchParams.get("tab") === "Attendance") setParams({ tab: null });
    }
  }, [data, sessions, session?.user?.role, session?.user?.id, searchParams, setParams]);

  // Fetch saved attendance and the students assigned to the selected tool.
  useEffect(() => {
    if (
      !attendanceSessionId ||
      !attendanceDate ||
      !["trainer", "trainerManager"].includes(session?.user?.role)
    ) {
      setAttendanceRows([]);
      setAttendanceStats(null);
      return;
    }

    const selected = sessions.find(
      (item) => String(item.id) === String(attendanceSessionId)
    );
    if (!selected?.toolId) return;

    let cancelled = false;
    (async () => {
      setAttendanceLoading(true);
      setAttendanceError("");
      try {
        const params = new URLSearchParams({
          toolId: String(selected.toolId),
          date: attendanceDate,
          fromDate: selected.date,
          toDate: selected.endDate,
        });
        const result = await request(`${attendanceEndpoint}?${params}`, "GET");
        if (!cancelled) {
          setAttendanceRows(result.data.students || []);
          setAttendanceStats(result.data.stats || null);
        }
      } catch (err) {
        if (!cancelled) {
          setAttendanceRows([]);
          setAttendanceStats(null);
          setAttendanceError(err.message || "Unable to load attendance");
        }
      } finally {
        if (!cancelled) setAttendanceLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [attendanceEndpoint, attendanceSessionId, attendanceDate, sessions, session?.user?.role, session?.user?.id]);

  // One helper for every write: runs it, shows a notice, reloads the page data.
  const run = async (fn) => {
    setSaving(true);
    setNotice("");
    try {
      const result = await fn();
      setNotice(result?.message || "Changes saved");
      setEditBatch(false);
      setEditStudent(null);
      setSessionModal(null);
      setAssignModal(false);
      setCertStudent(null);
      await loadBatch();
      return true;
    } catch (err) {
      window.alert(err.message || "Unable to save changes");
      return false;
    } finally {
      setSaving(false);
      setConfirm(null);
    }
  };

  const saveAction = (payload) => run(() => request(endpoint, "PATCH", payload));

  const ask = (options) => setConfirm(options);

  const getBatchId = (value) => {
    if (value == null) return "";
    if (typeof value === "object") return String(value._id || value.id || value.$oid || "");
    return String(value);
  };

  const openBatchEditor = () => {
    if (!canManage) return;

    // Keep the batch's currently saved tools selected. The full catalogue is
    // shown below so an admin can add a tool that was missed earlier.
    const savedToolIds = [...new Set(
      (data.tools || data.toolIds || []).map(getBatchId).filter(Boolean)
    )];
    const assignments = (data.toolTrainerAssignments || []).reduce((result, item) => {
      const toolId = getBatchId(item?.toolId);
      const trainerId = getBatchId(item?.trainerId);
      if (toolId && trainerId && savedToolIds.includes(toolId)) result[toolId] = trainerId;
      return result;
    }, {});

    setBatchForm({
      name: data.name || "",
      courseId: getBatchId(data.courseId),
      startingDate: data.startingDate || "",
      startingTime: data.startingTime || "",
      endingTime: data.endingTime || "",
      status: data.status || "upcoming",
      fee: data.fee ?? 0,
      batchType: data.batchType || "regular",
      isWeekEndBatch: data.isWeekEndBatch === true,
      notes: data.notes || "",
      tools: savedToolIds,
      toolTrainerAssignments: assignments,
    });
    setEditBatch(true);
  };

  const toggleBatchTool = (toolId) => {
    setBatchForm((current) => {
      const tools = current.tools.includes(String(toolId))
        ? current.tools.filter((id) => id !== String(toolId))
        : [...current.tools, String(toolId)];
      const toolTrainerAssignments = { ...current.toolTrainerAssignments };
      if (!tools.includes(String(toolId))) delete toolTrainerAssignments[String(toolId)];
      return { ...current, tools, toolTrainerAssignments };
    });
  };

  const assignBatchTrainerToTool = (toolId, trainerId) => {
    const selectedTrainer = batchTrainerCatalogue.find(
      (trainer) => getBatchId(trainer) === String(trainerId)
    );
    if (trainerId && (!selectedTrainer || selectedTrainer.status !== "active")) {
      window.alert("Only active trainers can be assigned.");
      return;
    }
    if (trainerId && !(selectedTrainer.tools || []).some((id) => getBatchId(id) === String(toolId))) {
      window.alert("This trainer does not teach this tool.");
      return;
    }

    setBatchForm((current) => ({
      ...current,
      toolTrainerAssignments: {
        ...current.toolTrainerAssignments,
        [toolId]: trainerId || "",
      },
    }));
  };

  const openStudentEditor = (student) => {
    if (!canManage) return;

    setStudentForm({
      mode: student.mode || "full_course",
      totalFee: student.totalFee ?? 0,
      toolIds: student.toolIds || [],
      isOldStudent: student.isOldStudent ?? false,
      jobGuarantee: student.jobGuarantee ?? false,
    });
    setEditStudent(student);
  };

  const openStudentNotes = (student) => {
    if (!canManage) return;
    setNotesStudent(student);
    setStudentNotes(student.notes || "");
  };

  const closeStudentNotes = () => {
    if (notesSaving) return;
    setNotesStudent(null);
    setStudentNotes("");
  };

  const submitStudentNotes = async (e) => {
    e.preventDefault();
    if (!notesStudent?.studentId || !canManage) return;

    if (studentNotes.length > 2000) {
      window.alert("Notes cannot exceed 2000 characters.");
      return;
    }

    setNotesSaving(true);
    setNotice("");
    try {
      const result = await request(endpoint, "PATCH", {
        action: "update_student",
        studentId: notesStudent.studentId,
        notes: studentNotes.trim(),
      });

      setNotice(result.message || "Student notes saved successfully");
      setNotesStudent(null);
      setStudentNotes("");
      await loadBatch();
    } catch (err) {
      window.alert(err.message || "Could not save student notes");
    } finally {
      setNotesSaving(false);
    }
  };

  /* ----- Certifications ----- */
  const openCertification = async (student) => {
    if (!canManage) return;
    setCertStudent(student);

    if (certOptions) return; // already loaded
    setCertOptionsError("");
    try {
      const result = await request(ACTIVE_CERTS_API, "GET");
      setCertOptions(result.data || []);
    } catch (err) {
      setCertOptions([]);
      setCertOptionsError(err.message || "Couldn't load certifications");
    }
  };

  const submitCertification = (certificationId) =>
    run(() =>
      request(CERT_API, "PUT", {
        studentId: String(certStudent.studentId),
        batchId: String(batchId),
        certificationId,
      })
    );

  const removeCertification = (student, cert) =>
    ask({
      title: "Remove certification?",
      message: `Remove ${cert.certificationName} (${money(cert.landingPrice)}) from ${student.name}? The course fee and payments are not changed.`,
      confirmLabel: "Remove",
      danger: true,
      onConfirm: () =>
        run(() =>
          request(
            `${CERT_API}?studentId=${student.studentId}&batchId=${batchId}`,
            "DELETE"
          )
        ),
    });

  const openSessionEditor = (session) => {
    // Trainers can edit existing sessions, but cannot create new ones.
    if (isTrainer && !session) return;
    if (role === "placemenCell") return;

    setSessionForm(
      session
        ? {
            date: session.date || "",
            endDate: session.endDate || session.date || "",
            toolId: session.toolId || "",
            notes: session.notes || "",
            status: session.status || "pending",
          }
        : { ...EMPTY_SESSION }
    );

    setSessionModal(session || {});
  };

  const openAssignModal = () => setAssignModal(true);

  const toggleId = (setter) => (id) =>
    setter((prev) =>
      prev.includes(String(id))
        ? prev.filter((item) => item !== String(id))
        : [...prev, String(id)]
    );
  const toggleStudent = toggleId(setSelectedStudentIds);
  const toggleDemo = toggleId(setSelectedDemoIds);

  const toggleAll = (setter, ids) =>
    setter((prev) => {
      const all = ids.length > 0 && ids.every((id) => prev.includes(id));
      return all
        ? prev.filter((id) => !ids.includes(id))
        : [...new Set([...prev, ...ids])];
    });

  const openDemoNotes = (demo) => {
    if (!canManage) return;
    setNotesDemo(demo);
    setDemoNotes(demo.notes || "");
  };

  const closeDemoNotes = () => {
    if (demoNotesSaving) return;
    setNotesDemo(null);
    setDemoNotes("");
  };

  const submitDemoNotes = async (e) => {
    e.preventDefault();
    if (!notesDemo?.id || !canManage) return;

    if (demoNotes.length > 2000) {
      window.alert("Notes cannot exceed 2000 characters.");
      return;
    }

    setDemoNotesSaving(true);
    setNotice("");
    try {
      const result = await request(endpoint, "PATCH", {
        action: "update_demo_notes",
        demoId: notesDemo.id,
        notes: demoNotes.trim(),
      });
      setNotice(result.message || "Demo notes saved successfully");
      setNotesDemo(null);
      setDemoNotes("");
      await loadBatch();
    } catch (err) {
      window.alert(err.message || "Could not save demo notes");
    } finally {
      setDemoNotesSaving(false);
    }
  };

  // The batch is selected automatically: it is part of the URL
  const submitAssign = (payload) =>
    run(() => request(`${endpoint}/students`, "POST", payload));

  const localDateValue = () => {
    const date = new Date();
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 10);
  };

  const openFeePayment = (student) => {
    if (!canViewFinancials) return;

    setFeePaymentStudent(student);
    setFeePaymentAmount("");
    setFeePaymentDate(localDateValue());
    setFeePaymentNote("");
  };

  const closeFeePayment = () => {
    if (feePaymentSaving) return;
    setFeePaymentStudent(null);
    setFeePaymentAmount("");
    setFeePaymentNote("");
  };

  const submitFeePayment = async (e) => {
    e.preventDefault();
    if (!feePaymentStudent || !canViewFinancials) return;

    const amount = Number(feePaymentAmount);
    const totalFee = Number(feePaymentStudent.totalFee) || 0;
    const paidFee = Number(feePaymentStudent.paidFee) || 0;
    const remaining = Math.max(
      Number(feePaymentStudent.balanceDue ?? totalFee - paidFee) || 0,
      0
    );

    if (!Number.isFinite(amount) || amount <= 0) {
      window.alert("Enter a valid payment amount.");
      return;
    }

    if (amount > remaining) {
      window.alert(
        `Payment cannot exceed the remaining balance of ${money(remaining)}.`
      );
      return;
    }

    if (!feePaymentDate) {
      window.alert("Please select a payment date.");
      return;
    }

    try {
      setFeePaymentSaving(true);

      const result = await request("/api/student-fee-payments", "POST", {
        studentId: feePaymentStudent.studentId,
        batchId: String(batchId),
        amount,
        paidAt: feePaymentDate,
        note: feePaymentNote,
      });

      setFeePaymentStudent(null);
      setFeePaymentAmount("");
      setFeePaymentNote("");
      setNotice(result.message || "Fee payment added successfully");
      await loadBatch();
    } catch (err) {
      window.alert(err.message || "Could not save payment");
    } finally {
      setFeePaymentSaving(false);
    }
  };

  const submitBatch = (e) => {
    e.preventDefault();
    if (!batchForm.name?.trim()) return window.alert("Enter a batch name.");
    if (!batchForm.courseId) return window.alert("Select a course.");
    if (!batchForm.startingDate) return window.alert("Select a starting date.");
    if (!batchForm.tools?.length) return window.alert("Select at least one tool.");

    const assignments = batchForm.tools.map((toolId) => ({
      toolId,
      trainerId: batchForm.toolTrainerAssignments?.[toolId] || "",
    }));
    const invalidAssignment = assignments.some(({ toolId, trainerId }) => {
      if (!trainerId) return false;
      const trainer = batchTrainerCatalogue.find((item) => getBatchId(item) === String(trainerId));
      return !trainer || trainer.status !== "active" ||
        !(trainer.tools || []).some((id) => getBatchId(id) === String(toolId));
    });
    if (invalidAssignment) {
      return window.alert("Each trainer must be active and teach their assigned tool.");
    }

    const trainers = [...new Set(assignments.map((item) => item.trainerId).filter(Boolean))];
    run(() => request(`/api/batches?id=${batchId}`, "PATCH", {
      name: batchForm.name.trim(),
      courseId: batchForm.courseId,
      tools: batchForm.tools,
      trainers,
      toolTrainerAssignments: assignments,
      startingDate: batchForm.startingDate,
      startingTime: batchForm.startingTime,
      endingTime: batchForm.endingTime,
      fee: Number(batchForm.fee) || 0,
      status: batchForm.status,
      batchType: batchForm.batchType || "regular",
      isWeekEndBatch: Boolean(batchForm.isWeekEndBatch),
      notes: (batchForm.notes || "").trim(),
    }));
  };

  // Send only the fields that actually changed, so toggling
  // Old student / Job guarantee never triggers fee or tool validation.
  const submitStudent = (e) => {
    e.preventDefault();

    const payload = {
      action: "update_student",
      studentId: editStudent.studentId,
    };

    if (studentForm.isOldStudent !== Boolean(editStudent.isOldStudent)) {
      payload.isOldStudent = studentForm.isOldStudent;
    }

    if (studentForm.jobGuarantee !== Boolean(editStudent.jobGuarantee)) {
      payload.jobGuarantee = studentForm.jobGuarantee;
    }

    if (studentForm.mode !== (editStudent.mode || "full_course")) {
      payload.mode = studentForm.mode;
    }

    if (
      canViewFinancials &&
      Number(studentForm.totalFee) !== Number(editStudent.totalFee || 0)
    ) {
      payload.totalFee = studentForm.totalFee;
    }

    const originalTools = editStudent.toolIds || [];
    const sameTools =
      studentForm.toolIds.length === originalTools.length &&
      studentForm.toolIds.every((id) => originalTools.includes(id));

    if (!sameTools) {
      payload.toolIds = studentForm.toolIds;
    }

    // Nothing changed: just close the modal.
    if (Object.keys(payload).length === 2) {
      setEditStudent(null);
      return;
    }

    saveAction(payload);
  };

  const submitSession = (e) => {
    e.preventDefault();

    if (!sessionForm.date || !sessionForm.endDate) {
      window.alert("Please fill in starting date and ending date.");
      return;
    }

    if (sessionForm.endDate < sessionForm.date) {
      window.alert("Ending date cannot be before starting date.");
      return;
    }

    if (sessionForm.status === "completed" && !sessionForm.toolId) {
      window.alert("Select a tool before marking this planning entry completed.");
      return;
    }

    const editing = Boolean(sessionModal?.id);

    // A trainer can only update an existing planning entry.
    if (isTrainer && !editing) {
      window.alert("You can edit existing tool planning only.");
      return;
    }

    const payload = {
      date: sessionForm.date,
      endDate: sessionForm.endDate,
      toolId: sessionForm.toolId,
      notes: sessionForm.notes,
      status: sessionForm.status,
    };

    run(async () => {
      const result = await request(
        sessionsEndpoint,
        editing ? "PATCH" : "POST",
        editing ? { sessionId: sessionModal.id, ...payload } : payload
      );

      // Keep batch tool completion synchronized with planning status.
      if (sessionForm.toolId && sessionForm.status === "completed") {
        await request(endpoint, "PATCH", {
          action: "complete_batch_tool",
          toolId: sessionForm.toolId,
        });
      } else if (sessionForm.toolId && sessionForm.status === "ongoing") {
        await request(endpoint, "PATCH", {
          action: "reopen_batch_tool",
          toolId: sessionForm.toolId,
        });
      }

      return result;
    });
  };

  const toggleSession = (session) => {
    if (role === "placemenCell") return;

    const nextStatus = session.status === "completed" ? "ongoing" : "completed";

    run(async () => {
      const result = await request(sessionsEndpoint, "PATCH", {
        sessionId: session.id,
        status: nextStatus,
      });

      if (session.toolId) {
        await request(endpoint, "PATCH", {
          action: nextStatus === "completed"
            ? "complete_batch_tool"
            : "reopen_batch_tool",
          toolId: session.toolId,
        });
      }

      return result;
    });
  };

  const updateAttendanceStatus = (studentId, status) => {
    setAttendanceRows((current) =>
      current.map((student) =>
        String(student.studentId) === String(studentId)
          ? { ...student, attendanceStatus: status }
          : student
      )
    );
  };

  const saveAttendance = async () => {
    if (!selectedAttendanceSession?.toolId || !attendanceDate) return;

    const unmarked = attendanceRows.filter(
      (student) => !["present", "absent"].includes(student.attendanceStatus)
    );

    if (unmarked.length) {
      window.alert(`Please mark attendance for all students. ${unmarked.length} student(s) are still unmarked.`);
      return;
    }

    setAttendanceSaving(true);
    setAttendanceError("");
    try {
      const result = await request(attendanceEndpoint, "POST", {
        toolId: String(selectedAttendanceSession.toolId),
        date: attendanceDate,
        trainerId: String(session?.user?.id || ""),
        records: attendanceRows.map((student) => ({
          studentId: String(student.studentId),
          status: student.attendanceStatus,
        })),
      });
      setNotice(result.message || "Attendance saved successfully");
      // Reload from the database so the UI reflects persisted values.
      const params = new URLSearchParams({
        toolId: String(selectedAttendanceSession.toolId),
        date: attendanceDate,
        fromDate: selectedAttendanceSession.date,
        toDate: selectedAttendanceSession.endDate,
      });
      const refreshed = await request(`${attendanceEndpoint}?${params}`, "GET");
      setAttendanceRows(refreshed.data.students || []);
      setAttendanceStats(refreshed.data.stats || null);
    } catch (err) {
      setAttendanceError(err.message || "Unable to save attendance");
    } finally {
      setAttendanceSaving(false);
    }
  };

  const dailyAttendanceStats = {
    total: attendanceRows.length,
    present: attendanceRows.filter((student) => student.attendanceStatus === "present").length,
    absent: attendanceRows.filter((student) => student.attendanceStatus === "absent").length,
    unmarked: attendanceRows.filter((student) => !["present", "absent"].includes(student.attendanceStatus)).length,
  };
  dailyAttendanceStats.percentage = dailyAttendanceStats.total
    ? Math.round((dailyAttendanceStats.present / dailyAttendanceStats.total) * 100)
    : 0;

  // Removing a student also clears their certification for this batch.
  const removeStudent = (student) =>
    ask({
      title: "Remove student?",
      message: `Remove ${student.name} from this batch? Their assignment, payment and certification record will be deleted.`,
      confirmLabel: "Remove",
      danger: true,
      onConfirm: () =>
        run(async () => {
          const result = await request(endpoint, "PATCH", {
            action: "remove_student",
            studentId: student.studentId,
          });
          if (certByStudent[String(student.studentId)]) {
            await request(
              `${CERT_API}?studentId=${student.studentId}&batchId=${batchId}`,
              "DELETE"
            ).catch(() => null);
          }
          if (String(student.studentId) === openStudentId) closeStudent();
          return result;
        }),
    });

  // Mark a batch tool completed once. It applies to every student enrolled in it.

    const markBadDebt = (student) =>
    ask({
      title: "Mark as bad debt?",
      message: `${money(student.balanceDue)} remaining for ${student.name} will move to bad debts. You can revert this later.`,
      confirmLabel: `Mark ${money(student.balanceDue)}`,
      danger: true,
      onConfirm: () => saveAction({ action: "mark_bad_debt", studentId: student.studentId }),
    });

  const revertBadDebt = (student) =>
    ask({
      title: "Revert bad debt?",
      message: `${money(student.badDebt)} will return to the remaining balance of ${student.name}.`,
      confirmLabel: "Revert",
      onConfirm: () => saveAction({ action: "revert_bad_debt", studentId: student.studentId }),
    });
  const completeBatchTool = (tool) => {
    const enrolled = students.filter((s) => (s.toolIds || []).includes(tool.id));
    const finishing = enrolled.filter(
      (s) => (s.progress?.done || 0) + 1 === s.progress?.total
    ).length;

    ask({
      title: "Mark tool as completed?",
      message: `Are you sure ${tool.name} is completed? It will be marked completed for ${enrolled.length} student(s) enrolled in it.${
        finishing ? ` ${finishing} of them will have their batch marked complete.` : ""
      }`,
      confirmLabel: "Yes, mark completed",
      onConfirm: () => saveAction({ action: "complete_batch_tool", toolId: tool.id }),
    });
  };

  const reopenBatchTool = (tool) =>
    ask({
      title: "Reopen tool?",
      message: `${tool.name} will be marked as not completed for all its students, and any batch completion that depended on it is cleared.`,
      confirmLabel: "Reopen",
      onConfirm: () => saveAction({ action: "reopen_batch_tool", toolId: tool.id }),
    });

  if (loading && !data) {
    return (
      <div className={`flex min-h-80 items-center justify-center text-sm ${muted}`}>
        <RefreshCw className="mr-2 animate-spin" size={16} />
        Loading batch...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="mx-auto mt-10 max-w-md rounded-md bg-[#ffe2dd] p-5">
        <p className="text-sm text-[#5d1715]">{error}</p>
        <Btn variant="outline" className="mt-3 bg-white" onClick={loadBatch}>
          Try again
        </Btn>
      </div>
    );
  }

  if (!data) return null;

  const students = data.students || [];
  const demoRequests = data.demoRequests || [];

  const pendingDemos = demoRequests.filter(
    (item) => item.status?.toLowerCase() === "pending"
  ).length;

  const completedDemos = demoRequests.filter(
    (item) => item.status?.toLowerCase() === "completed"
  ).length;
  const role = session?.user?.role;
  const isTrainer = role === "trainer";
  const isTrainerManager = role === "trainerManager";
  const canViewFinancials = !["trainer", "trainerManager"].includes(role);
  const canAccessAttendance = ["trainer", "trainerManager"].includes(role);
  const trainerId = String(session?.user?.id || "");

  const allTools = data.tools || [];
  const trainers = data.trainers || [];
  const financials = data.financials || {};

  // Certifications: only count records for students still in this batch
  const studentIdSet = new Set(students.map((s) => String(s.studentId)));
  const batchCerts = certRecords.filter((r) => studentIdSet.has(String(r.studentId)));
  const certByStudent = Object.fromEntries(batchCerts.map((r) => [String(r.studentId), r]));
  const certTotal = batchCerts.reduce((sum, r) => sum + (Number(r.landingPrice) || 0), 0);
  const certGroups = Object.values(
    batchCerts.reduce((acc, r) => {
      const key = String(r.certificationId);
      acc[key] ||= { id: key, name: r.certificationName, count: 0, amount: 0 };
      acc[key].count += 1;
      acc[key].amount += Number(r.landingPrice) || 0;
      return acc;
    }, {})
  ).sort((a, b) => b.amount - a.amount);

  const assignedToolIds = new Set(
    (data.toolTrainerAssignments || [])
      .filter((item) => String(item.trainerId) === trainerId)
      .map((item) => String(item.toolId))
  );

  // Trainers only see tools assigned to their own trainer account.
  const tools = isTrainer
    ? allTools.filter((tool) => assignedToolIds.has(String(tool.id)))
    : allTools;

  // Keep the schedule scoped to the trainer's assigned tools.
  const visibleSessions = isTrainer
    ? sessions.filter((item) => assignedToolIds.has(String(item.toolId)))
    : sessions;

  const todayForAttendance = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  })();

  // Trainer managers see every ongoing tool session; trainers only see
  // sessions for tools assigned to their trainer account.
  const eligibleAttendanceSessions = canAccessAttendance
    ? sessions.filter((item) =>
        item.status === "ongoing" &&
        item.toolId &&
        item.date &&
        item.endDate &&
        todayForAttendance >= item.date &&
        todayForAttendance <= item.endDate &&
        (isTrainerManager || assignedToolIds.has(String(item.toolId)))
      )
    : [];

  const selectedAttendanceSession = eligibleAttendanceSessions.find(
    (item) => String(item.id) === String(attendanceSessionId)
  ) || eligibleAttendanceSessions[0] || null;

  const sessionsDone = visibleSessions.filter((s) => s.status === "completed").length;
  const toolName = (id) => tools.find((t) => String(t.id) === String(id))?.name;

  // Trainers may edit existing tool-planning entries, but cannot add/delete
  // batches, students, tools, or sessions.
  const canManage = !isTrainer && role !== "placemenCell";
  const canEdit = role !== "placemenCell";
  const canAddSession = canManage;

  // Tabs visible to this role; an unknown ?tab= falls back to Overview
  const visibleTabs = [
    ...TABS.filter((item) => !(isTrainer && item === "Trainers")),
    ...(isTrainerManager || (isTrainer && eligibleAttendanceSessions.length)
      ? ["Attendance"]
      : []),
  ];
  const activeTab = visibleTabs.includes(tab) ? tab : "Overview";

  const detailStudent = openStudentId
    ? students.find((s) => String(s.studentId) === openStudentId)
    : null;

  // Recipients for bulk WhatsApp, built from whatever is still selected.
  const selectedStudents = students.filter((s) =>
    selectedStudentIds.includes(String(s.studentId))
  );
  const selectedDemos = demoRequests.filter((d) =>
    selectedDemoIds.includes(String(d.id))
  );

  const waRecipients =
    waTarget === "students"
      ? selectedStudents.map((s) => ({
          id: s.studentId,
          name: s.name,
          phone: s.phone,
          email: s.email,
          course: data.courseName,
          status: s.paymentStatus,
          counsellor: "",
        }))
      : waTarget === "demos"
      ? selectedDemos.map((d) => ({
          id: d.id,
          name: d.leadName,
          phone: d.leadPhone,
          email: d.leadEmail,
          course: d.course,
          status: d.status,
          counsellor: d.assignedTo?.name || "",
        }))
      : [];

  const closeWhatsApp = () => setWaTarget(null);
  const finishWhatsApp = () => {
    if (waTarget === "students") setSelectedStudentIds([]);
    if (waTarget === "demos") setSelectedDemoIds([]);
    setNotice("WhatsApp messages sent successfully");
    setWaTarget(null);
  };

  const studentTableProps = {
    onEdit: openStudentEditor,
    onRemove: removeStudent,
    onOpen: openStudent,
     onOpenNotes: openStudentNotes,
    onAddPayment: openFeePayment,
    readOnly: !canManage,
    hideFinancials: !canViewFinancials,
    allowFeeActions: canViewFinancials,
    certByStudent,
  };

  return (
    <div className={`min-h-screen bg-white ${ink}`}>
      {/* Top bar */}
      <div className={`flex items-center justify-between border-b ${line} px-4 py-2`}>
        <div className={`flex items-center gap-1.5 text-sm ${muted}`}>
          {onBack && (
            <IconBtn onClick={onBack} title="Go back">
              <ArrowLeft size={16} />
            </IconBtn>
          )}
          <span>Batches</span>
          <span>/</span>
          <span className={ink}>{data.name}</span>
        </div>
        <div className="flex gap-1">
          {canManage && (
            <Btn onClick={openBatchEditor}>
              <Pencil size={14} /> Edit
            </Btn>
          )}
          <Btn onClick={loadBatch}>
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
          </Btn>
        </div>
      </div>

      <div className="px-6 pb-20">
        {/* Page header */}
        <div className="flex flex-col sm:flex-row justify-between items-center">
          <div className="pt-4">
            <h1 className="mt-4 text-3xl font-bold tracking-tight">{data.name}</h1>
            <div className="flex flex-col gap-2 sm:flex-row sm:gap-4 mt-5">
              <Prop icon={BookOpen} label="Course">{data.courseName}</Prop>
              <Prop icon={Activity} label="Status"><Status value={data.status} /></Prop>
              <Prop icon={CalendarDays} label="Starts">{formatDate(data.startingDate)}</Prop>
              <Prop icon={Clock3} label="Time">{formatTime(data.startingTime)}</Prop>
            </div>
          </div>
          <div className="w-full rounded-xl border border-gray-200 bg-gray-50 p-4">
            <div className="mb-2 flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-amber-100 text-amber-700">
                <FileText size={14} />
              </div>
              <span className="text-sm font-semibold text-gray-700">Notes</span>
            </div>
            <p className="whitespace-pre-wrap break-words text-sm leading-6 text-gray-600">
              {data.notes || "No notes added."}
            </p>
          </div>
        </div>

        {/* Tabs */}
        <div className={`mt-8 flex gap-1 overflow-x-auto border-b ${line}`}>
          {visibleTabs.map((item) => {
            const count =
              item === "Students" ? students.length
              : item === "Tools Planing" ? visibleSessions.length
              : item === "Trainers" ? trainers.length
              : null;
            return (
              <button
                key={item}
                onClick={() => setTab(item)}
                className={`-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 py-2 text-sm transition ${
                  activeTab === item
                    ? "border-[#37352f] font-medium text-[#37352f]"
                    : `border-transparent ${muted} hover:text-[#37352f]`
                }`}
              >
                {item}
                {count !== null && (
                  <span className="rounded bg-[#efeeec] px-1.5 text-xs text-[#787774]">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <main className="space-y-8 pt-6">
          {notice && (
            <div className="flex items-center gap-2 rounded-md bg-[#dbeddb] px-3 py-2 text-sm text-[#1c3829]">
              <Check size={15} />
              {notice}
              <button onClick={() => setNotice("")} className="ml-auto">
                <X size={14} />
              </button>
            </div>
          )}

          {/* ---------- Overview ---------- */}
          {activeTab === "Overview" && (
            <>
              <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Callout icon={Users} label="Students" value={students.length} />
                {canViewFinancials && (
                  <>
                    <Callout icon={IndianRupee} label="Total fees" value={money(financials.totalFees)} />
                    <Callout icon={Wallet} label="Collected" value={money(financials.totalPaid)} />
                    <Callout icon={IndianRupee} label="Balance due" value={money(financials.totalBalance)} />
                    <Callout icon={IndianRupee} label="Bad debt" value={money(financials.totalBadDebt)} />
                    <Callout
                      icon={Award}
                      label="Certifications sold"
                      value={batchCerts.length}
                      sub={`${students.length ? Math.round((batchCerts.length / students.length) * 100) : 0}% of students`}
                    />
                    <Callout icon={IndianRupee} label="Certification amount" value={money(certTotal)} />
                    <Callout
                      icon={IndianRupee}
                      label="Course fees (excl. certification)"
                      value={money(Math.max((Number(financials.totalFees) || 0) - certTotal, 0))}
                    />
                  </>
                )}
                <Callout icon={CalendarCheck} label="Sessions done" value={`${sessionsDone} / ${visibleSessions.length}`} />
              </section>
{role === "admin" && (
  <BadDebtList students={students} onRevert={revertBadDebt} onOpen={openStudent} />
)}
              {canViewFinancials && certGroups.length > 0 && (
                <section>
                  <SectionTitle
                    title="Certifications sold"
                    hint={`${batchCerts.length} sold · ${money(certTotal)}`}
                  />
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[480px] text-left text-sm">
                      <thead className={`border-y ${line} text-xs ${muted}`}>
                        <tr>
                          <th className="px-3 py-2 font-normal">Certification</th>
                          <th className="px-3 py-2 text-right font-normal">Students</th>
                          <th className="px-3 py-2 text-right font-normal">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {certGroups.map((group) => (
                          <tr key={group.id} className={`border-b ${line} ${hoverBg}`}>
                            <td className="px-3 py-2.5">
                              <span className="flex items-center gap-2 font-medium">
                                <Award size={14} className={muted} /> {group.name}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums">{group.count}</td>
                            <td className="px-3 py-2.5 text-right font-medium tabular-nums">{money(group.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              <section className="grid gap-8 lg:grid-cols-2">
                <div>
                  <SectionTitle title="Tools" />
                  {tools.length ? tools.map((tool) => (
                    <div key={tool.id} className={`flex items-center justify-between rounded px-2 py-2 text-sm ${hoverBg}`}>
                      <span className="flex items-center gap-2 font-medium">
                        <Wrench size={14} className={muted} /> {tool.name}
                      </span>
                      <span className={`text-xs ${muted}`}>
                        {tool.trainers?.map((t) => t.trainerName).join(", ") || "No trainer"}
                      </span>
                    </div>
                  )) : <Empty text="No tools assigned" />}
                </div>

                {!isTrainer && (
                  <div>
                    <SectionTitle title="Trainers" />
                    {trainers.length ? trainers.map((trainer) => (
                      <div key={trainer.id} className={`flex items-center gap-2.5 rounded px-2 py-2 text-sm ${hoverBg}`}>
                        <span className="flex h-6 w-6 items-center justify-center rounded bg-[#efeeec] text-xs font-semibold">
                          {trainer.name?.charAt(0)?.toUpperCase() || "T"}
                        </span>
                        {trainer.name}
                      </div>
                    )) : <Empty text="No trainers assigned" />}
                  </div>
                )}
              </section>

              <section>
                <SectionTitle
                  title="Recently assigned students"
                  action={<Btn onClick={() => setTab("Students")}>View all</Btn>}
                />
                <StudentTable students={students.slice(0, 5)} {...studentTableProps} />
              </section>
            </>
          )}

          {/* ---------- Students ---------- */}
          {activeTab === "Students" && (
            <section className="space-y-10">
              {/* Students */}
              <section>
                <SectionTitle
                  title="Students"
                  hint={canViewFinancials
                    ? `${students.length} assigned · ${money(financials.totalPaid)} collected · ${batchCerts.length} certification${batchCerts.length === 1 ? "" : "s"}`
                    : `${students.length} assigned`}
                  action={
                    canManage && (
                      <Btn variant="primary" onClick={openAssignModal}>
                        <Plus size={14} /> Assign student
                      </Btn>
                    )
                  }
                />

                {canManage && (
                  <SelectionBar
                    count={selectedStudents.length}
                    onClear={() => setSelectedStudentIds([])}
                    onWhatsApp={() => setWaTarget("students")}
                  />
                )}

                <StudentTable
                  students={students}
                  selectable={canManage}
                  selectedIds={selectedStudentIds}
                  onToggleSelect={toggleStudent}
                  onToggleAll={() =>
                    toggleAll(setSelectedStudentIds, students.map((s) => String(s.studentId)))
                  }
                  {...studentTableProps}
                />
              </section>

              {/* Demo Requests */}
              <section>
                <SectionTitle
                  title="Demo Requests"
                  hint={`${demoRequests.length} demo requests for this batch`}
                />

                {/* Demo Statistics */}
                <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className={`rounded-md border ${line} p-3`}>
                    <p className={`text-xs ${muted}`}>Total Requests</p>
                    <p className="mt-1 text-2xl font-semibold">{demoRequests.length}</p>
                  </div>

                  <div className={`rounded-md border ${line} p-3`}>
                    <p className={`text-xs ${muted}`}>Pending</p>
                    <p className="mt-1 text-2xl font-semibold text-amber-600">{pendingDemos}</p>
                  </div>

                  <div className={`rounded-md border ${line} p-3`}>
                    <p className={`text-xs ${muted}`}>Completed</p>
                    <p className="mt-1 text-2xl font-semibold text-green-600">{completedDemos}</p>
                  </div>
                </div>

                {canManage && (
                  <SelectionBar
                    count={selectedDemos.length}
                    onClear={() => setSelectedDemoIds([])}
                    onWhatsApp={() => setWaTarget("demos")}
                  />
                )}

                {/* Demo Request Table */}
                {demoRequests.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[1150px] text-left text-sm">
                      <thead className={`border-y ${line} text-xs ${muted}`}>
                        <tr>
                          {canManage && (
                            <th className="w-10 px-3 py-2 font-normal">
                              <input
                                type="checkbox"
                                className="h-4 w-4 cursor-pointer accent-[#2383E2]"
                                aria-label="Select all demo requests"
                                checked={
                                  demoRequests.length > 0 &&
                                  demoRequests.every((d) => selectedDemoIds.includes(String(d.id)))
                                }
                                onChange={() =>
                                  toggleAll(setSelectedDemoIds, demoRequests.map((d) => String(d.id)))
                                }
                              />
                            </th>
                          )}
                          <th className="px-3 py-2 font-normal">Lead</th>
                          <th className="px-3 py-2 font-normal">Course</th>
                          <th className="px-3 py-2 font-normal">Demo Mode</th>
                          <th className="px-3 py-2 font-normal">Counsellor</th>
                          <th className="px-3 py-2 font-normal">Requested At</th>
                          <th className="px-3 py-2 font-normal">Status</th>
                          <th className="px-3 py-2 font-normal">Notes</th>
                        </tr>
                      </thead>

                      <tbody>
                        {demoRequests.map((demo) => (
                          <tr key={demo.id} className={`border-b ${line} ${hoverBg}`}>
                            {canManage && (
                              <td className="px-3 py-3">
                                <input
                                  type="checkbox"
                                  className="h-4 w-4 cursor-pointer accent-[#2383E2]"
                                  aria-label={`Select ${demo.leadName || "lead"}`}
                                  checked={selectedDemoIds.includes(String(demo.id))}
                                  onChange={() => toggleDemo(demo.id)}
                                />
                              </td>
                            )}
                            <td className="px-3 py-3">
                              <p className="font-medium">{demo.leadName || "Unknown lead"}</p>

                              {demo.leadPhone && (
                                <p className={`mt-1 flex items-center gap-1 text-xs ${muted}`}>
                                  <Phone size={11} />
                                  {demo.leadPhone}
                                </p>
                              )}

                              {demo.leadEmail && (
                                <p className={`mt-1 flex items-center gap-1 text-xs ${muted}`}>
                                  <Mail size={11} />
                                  {demo.leadEmail}
                                </p>
                              )}
                            </td>

                            <td className="px-3 py-3">{demo.course || "—"}</td>

                            <td className="px-3 py-3">
                              <Tag color="blue">{demo.demoMode || "—"}</Tag>
                            </td>

                            <td className="px-3 py-3">
                              {demo.assignedTo?.name || "Unassigned"}
                            </td>

                            <td className="px-3 py-3">{formatDate(demo.requestedAt)}</td>

                            <td className="px-3 py-3">
                              <Status value={demo.status} />
                            </td>

                          <td className="min-w-40 max-w-[220px] px-3 py-3">
  <button
    type="button"
    onClick={() => canManage && openDemoNotes(demo)}
    className="max-w-full text-left text-xs text-[#787774] hover:text-[#2383e2]"
    title="Click to view full notes"
  >
    {demo.notes?.trim() ? (
      <span className="line-clamp-1">
        {demo.notes.trim().split(/\s+/).slice(0, 5).join(" ")}
        {demo.notes.trim().split(/\s+/).length > 5 ? "..." : ""}
      </span>
    ) : (
      <span className="italic text-[#2383e2]">
        + Add notes
      </span>
    )}
  </button>
</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty text="No demo requests for this batch yet." />
                )}
              </section>
            </section>
          )}

          {/* ---------- Sessions ---------- */}
          {activeTab === "Tools Planing" && (
            <section>
              <SectionTitle
                title="Tools Planing "
                hint={`${sessionsDone} of ${visibleSessions.length} completed`}
                action={
                  canAddSession && (
                    <Btn variant="primary" onClick={() => openSessionEditor(null)}>
                      <Plus size={14} />
                      Add New Tool
                    </Btn>
                  )
                }
              />

              {visibleSessions.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[800px] text-left text-sm">
                    <thead className={`border-y ${line} text-xs ${muted}`}>
                      <tr>
                        <th className="px-3 py-2 font-normal">Start Date</th>
                        <th className="px-3 py-2 font-normal">End Date</th>
                        <th className="px-3 py-2 font-normal">Tool</th>
                        <th className="px-3 py-2 font-normal">Notes</th>
                        <th className="px-3 py-2 font-normal">Status</th>
                        <th className="px-3 py-2 text-right font-normal">Actions</th>
                      </tr>
                    </thead>

                    <tbody>
                      {visibleSessions.map((row) => (
                        <tr key={row.id} className={`border-b ${line} ${hoverBg}`}>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <CalendarDays size={14} className={muted} />
                              <p className="font-medium">{formatDate(row.date)}</p>
                            </div>
                          </td>

                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <CalendarDays size={14} className={muted} />
                              <p className="font-medium">{formatDate(row.endDate)}</p>
                            </div>
                          </td>

                          <td className="px-3 py-2.5">
                            {row.toolId ? (
                              <Tag color="blue">{toolName(row.toolId) || "Unknown tool"}</Tag>
                            ) : (
                              <span className={muted}>All tools</span>
                            )}
                          </td>

                          <td className="max-w-xs px-3 py-2.5">
                            <span className={`block truncate ${muted}`} title={row.notes || ""}>
                              {row.notes || "—"}
                            </span>
                          </td>

                          <td className="px-3 py-2.5">
                            <button
                              onClick={() => toggleSession(row)}
                              disabled={saving}
                              title="Click to switch status"
                            >
                              <Tag color={row.status === "completed" ? "green" : "yellow"}>
                                {row.status === "completed" && <Check size={12} />}
                                {row.status || "pending"}
                              </Tag>
                            </button>
                          </td>

                          <td className="px-3 py-2.5">
                            <div className="flex justify-end gap-0.5">
                              {canEdit && (
                                <IconBtn onClick={() => openSessionEditor(row)} title="Edit session">
                                  <Pencil size={14} />
                                </IconBtn>
                              )}

                              {canManage && (
                                <IconBtn
                                  danger
                                  title="Delete session"
                                  onClick={() =>
                                    ask({
                                      title: "Delete session?",
                                      message: `Delete session from ${formatDate(
                                        row.date
                                      )} to ${formatDate(row.endDate || row.date)}?`,
                                      confirmLabel: "Delete",
                                      danger: true,
                                      onConfirm: () =>
                                        run(() =>
                                          request(
                                            `${sessionsEndpoint}?sessionId=${row.id}`,
                                            "DELETE"
                                          )
                                        ),
                                    })
                                  }
                                >
                                  <Trash2 size={14} />
                                </IconBtn>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty text={isTrainer ? "No tool planning entries assigned to you." : "No sessions yet. Add the first one with Add New Tool."} />
              )}
            </section>
          )}

          {/* ---------- Trainer attendance ---------- */}
          {canAccessAttendance && activeTab === "Attendance" && (
            <section className="space-y-4">
              <SectionTitle
                title="Tool Attendance"
                hint="Mark each assigned student's attendance for the selected date."
              />

              {eligibleAttendanceSessions.length ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field label="Ongoing tool session">
                      <select
                        className={inputClass}
                        value={selectedAttendanceSession?.id || ""}
                        onChange={(e) => { setAttendanceSessionId(e.target.value); setAttendanceDate(todayForAttendance); }}
                      >
                        {eligibleAttendanceSessions.map((item) => (
                          <option key={item.id} value={item.id}>
                            {toolName(item.toolId) || "Tool"} ({formatDate(item.date)} – {formatDate(item.endDate)})
                          </option>
                        ))}
                      </select>
                    </Field>

                    <Field label="Attendance date">
                      <input
                        type="date"
                        className={inputClass}
                        min={selectedAttendanceSession?.date || undefined}
                        max={selectedAttendanceSession?.endDate || undefined}
                        value={attendanceDate}
                        onChange={(e) => setAttendanceDate(e.target.value)}
                      />
                    </Field>

                    <div className="flex items-end gap-2 text-xs">
                      <Tag color="blue">{attendanceRows.length} students</Tag>
                      <Tag color="green">{dailyAttendanceStats.present} present</Tag>
                      <Tag color="red">{dailyAttendanceStats.absent} absent</Tag>
                    </div>
                  </div>

                  {/* Attendance statistics */}
                  {!attendanceLoading && (
                    <div className="space-y-3">
                      <div>
                        <h3 className="text-sm font-semibold">Selected day statistics</h3>
                        <p className={`text-xs ${muted}`}>{formatDate(attendanceDate)}</p>
                      </div>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                        <div className={`rounded-lg border ${line} p-3`}>
                          <p className={`text-xs ${muted}`}>Total students</p>
                          <p className="mt-1 text-2xl font-semibold">{dailyAttendanceStats.total}</p>
                        </div>
                        <div className={`rounded-lg border ${line} p-3`}>
                          <p className="text-xs text-green-700">Present</p>
                          <p className="mt-1 text-2xl font-semibold text-green-700">{dailyAttendanceStats.present}</p>
                        </div>
                        <div className={`rounded-lg border ${line} p-3`}>
                          <p className="text-xs text-red-600">Absent</p>
                          <p className="mt-1 text-2xl font-semibold text-red-600">{dailyAttendanceStats.absent}</p>
                        </div>
                        <div className={`rounded-lg border ${line} p-3`}>
                          <p className={`text-xs ${muted}`}>Not marked</p>
                          <p className="mt-1 text-2xl font-semibold">{dailyAttendanceStats.unmarked}</p>
                        </div>
                        <div className={`rounded-lg border ${line} p-3`}>
                          <p className={`text-xs ${muted}`}>Attendance rate</p>
                          <p className="mt-1 text-2xl font-semibold">{dailyAttendanceStats.percentage}%</p>
                        </div>
                      </div>

                      <div>
                        <h3 className="text-sm font-semibold">Session overall statistics</h3>
                        <p className={`text-xs ${muted}`}>Across saved attendance dates for this tool</p>
                      </div>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <div className={`rounded-lg border ${line} p-3`}>
                          <p className={`text-xs ${muted}`}>Days marked</p>
                          <p className="mt-1 text-2xl font-semibold">{attendanceStats?.daysMarked ?? 0}</p>
                        </div>
                        <div className={`rounded-lg border ${line} p-3`}>
                          <p className="text-xs text-green-700">Total present</p>
                          <p className="mt-1 text-2xl font-semibold text-green-700">{attendanceStats?.present ?? 0}</p>
                        </div>
                        <div className={`rounded-lg border ${line} p-3`}>
                          <p className="text-xs text-red-600">Total absent</p>
                          <p className="mt-1 text-2xl font-semibold text-red-600">{attendanceStats?.absent ?? 0}</p>
                        </div>
                        <div className={`rounded-lg border ${line} p-3`}>
                          <p className={`text-xs ${muted}`}>Overall attendance</p>
                          <p className="mt-1 text-2xl font-semibold">{attendanceStats?.percentage ?? 0}%</p>
                        </div>
                      </div>
                    </div>
                  )}

                  {attendanceError && (
                    <div className="rounded-md bg-[#ffe2dd] px-3 py-2 text-sm text-[#5d1715]">
                      {attendanceError}
                    </div>
                  )}

                  {attendanceLoading ? (
                    <div className={`flex items-center justify-center gap-2 py-10 text-sm ${muted}`}>
                      <RefreshCw size={15} className="animate-spin" /> Loading attendance...
                    </div>
                  ) : attendanceRows.length ? (
                    <div className={`overflow-hidden rounded-lg border ${line}`}>
                      <div className={`flex items-center justify-between border-b ${line} px-3 py-2`}>
                        <div>
                          <p className="text-sm font-medium">{toolName(selectedAttendanceSession?.toolId) || "Selected tool"}</p>
                          <p className={`text-xs ${muted}`}>{formatDate(attendanceDate)}</p>
                        </div>
                        <Btn variant="primary" disabled={attendanceSaving} onClick={saveAttendance}>
                          {attendanceSaving ? "Saving..." : "Save attendance"}
                        </Btn>
                      </div>

                      <div className="divide-y divide-[#e9e9e7]">
                        {attendanceRows.map((student, index) => (
                          <div key={student.studentId} className={`flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-center sm:justify-between ${hoverBg}`}>
                            <div className="flex min-w-0 items-center gap-3">
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#efeeec] text-xs font-semibold">
                                {index + 1}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium">{student.name || "Unnamed student"}</p>
                                <p className={`text-xs ${muted}`}>{student.phone || student.email || ""}</p>
                              </div>
                            </div>

                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => updateAttendanceStatus(student.studentId, "present")}
                                className={`rounded-md border px-4 py-1.5 text-sm font-medium transition ${student.attendanceStatus === "present" ? "border-green-600 bg-green-600 text-white" : "border-[#d8d8d5] text-[#37352f] hover:bg-[#dbeddb]"}`}
                              >
                                Present
                              </button>
                              <button
                                type="button"
                                onClick={() => updateAttendanceStatus(student.studentId, "absent")}
                                className={`rounded-md border px-4 py-1.5 text-sm font-medium transition ${student.attendanceStatus === "absent" ? "border-red-600 bg-red-600 text-white" : "border-[#d8d8d5] text-[#37352f] hover:bg-[#ffe2dd]"}`}
                              >
                                Absent
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <Empty text="No students are assigned to this tool." />
                  )}
                </>
              ) : (
                <Empty text="Attendance is available only when an assigned tool has an ongoing session covering today." />
              )}
            </section>
          )}

          {/* ---------- Trainers ---------- */}
          {!isTrainer && activeTab === "Trainers" && (
            <section>
              <SectionTitle title="Trainers" hint="Assigned to this batch" />
              {trainers.length ? trainers.map((trainer) => {
                const taught = (data.toolTrainerAssignments || [])
                  .filter((item) => item.trainerId === trainer.id)
                  .map((item) => item.toolName);

                return (
                  <div key={trainer.id} className={`flex items-center justify-between gap-3 border-b ${line} px-2 py-3 ${hoverBg}`}>
                    <div className="flex items-center gap-3">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#efeeec] text-sm font-semibold">
                        {trainer.name?.charAt(0)?.toUpperCase() || "T"}
                      </span>
                      <div>
                        <p className="text-sm font-medium">{trainer.name}</p>
                        <p className={`text-xs ${muted}`}>
                          Teaches: {taught.length ? [...new Set(taught)].join(", ") : "No tools assigned"}
                        </p>
                      </div>
                    </div>
                    {canEdit && (
                      <IconBtn
                        danger
                        title="Remove trainer"
                        onClick={() =>
                          ask({
                            title: "Remove trainer?",
                            message: `Remove ${trainer.name} from this batch?`,
                            confirmLabel: "Remove",
                            danger: true,
                            onConfirm: () => saveAction({ action: "remove_trainer", trainerId: trainer.id }),
                          })
                        }
                      >
                        <Trash2 size={15} />
                      </IconBtn>
                    )}
                  </div>
                );
              }) : <Empty text="No trainers assigned to this batch" />}
            </section>
          )}
        </main>
      </div>

      {/* ---------- Student details drawer (?student=ID) ---------- */}
      {detailStudent && (
        <StudentDetailsDrawer
          student={detailStudent}
          batchName={data.name}
          cert={certByStudent[String(detailStudent.studentId)]}
          canManage={canManage}
          canViewFinancials={canViewFinancials}
          onClose={closeStudent}
          onEdit={openStudentEditor}
          onRemove={removeStudent}
          onAddPayment={openFeePayment}
          onEditNotes={openStudentNotes}
          onSetCertification={openCertification}
          onRemoveCertification={removeCertification}
          canBadDebt={role === "admin"}
          onMarkBadDebt={markBadDebt}
          onRevertBadDebt={revertBadDebt}
        />
      )}

      {/* ---------- Add / change certification ---------- */}
      {canManage && certStudent && (
        <CertificationModal
          student={certStudent}
          current={certByStudent[String(certStudent.studentId)]}
          options={certOptions}
          loadError={certOptionsError}
          busy={saving}
          onClose={() => setCertStudent(null)}
          onSubmit={submitCertification}
        />
      )}

      {/* ---------- Edit batch ---------- */}
      {canManage && editBatch && (
        <Modal title="Edit batch" onClose={() => !saving && setEditBatch(false)} width="max-w-3xl">
          <form onSubmit={submitBatch} className="space-y-5">
            <Field label="Batch name">
              <input required className={inputClass} value={batchForm.name || ""}
                onChange={(e) => setBatchForm({ ...batchForm, name: e.target.value })} />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Course">
                <select required className={inputClass} value={batchForm.courseId || ""}
                  onChange={(e) => setBatchForm({ ...batchForm, courseId: e.target.value })}>
                  <option value="">Select course</option>
                  {batchCourses.map((course) => (
                    <option key={getBatchId(course)} value={getBatchId(course)}>{course.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Batch type">
                <select className={inputClass} value={batchForm.batchType || "regular"}
                  onChange={(e) => setBatchForm({ ...batchForm, batchType: e.target.value })}>
                  <option value="regular">Regular</option>
                  <option value="special">Special</option>
                </select>
              </Field>
              <Field label="Starting date">
                <input type="date" required className={inputClass} value={batchForm.startingDate || ""}
                  onChange={(e) => setBatchForm({ ...batchForm, startingDate: e.target.value })} />
              </Field>
              <Field label="Starting time">
                <input type="time" className={inputClass} value={batchForm.startingTime || ""}
                  onChange={(e) => setBatchForm({ ...batchForm, startingTime: e.target.value })} />
              </Field>
              <Field label="Ending time">
                <input type="time" className={inputClass} value={batchForm.endingTime || ""}
                  onChange={(e) => setBatchForm({ ...batchForm, endingTime: e.target.value })} />
              </Field>
              <Field label="Batch fee">
                <input type="number" min="0" className={inputClass} value={batchForm.fee ?? 0}
                  onChange={(e) => setBatchForm({ ...batchForm, fee: e.target.value })} />
              </Field>
              <Field label="Status">
                <select className={inputClass} value={batchForm.status || "upcoming"}
                  onChange={(e) => setBatchForm({ ...batchForm, status: e.target.value })}>
                  <option value="upcoming">Upcoming</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="completed">Completed</option>
                </select>
              </Field>
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-md border border-[#e9e9e7] px-3 py-2.5 text-sm">
              <span>
                <span className="font-medium">Weekend batch</span>
                <span className={`block text-xs ${muted}`}>Enable if classes run on weekends.</span>
              </span>
              <input type="checkbox" className="h-4 w-4" checked={Boolean(batchForm.isWeekEndBatch)}
                onChange={(e) => setBatchForm({ ...batchForm, isWeekEndBatch: e.target.checked })} />
            </label>

            <Field label="Batch tools">
              <p className={`mb-2 text-xs ${muted}`}>Saved tools are preselected. You can add any other tool from the catalogue.</p>
              {batchToolCatalogue.length ? (
                <div className="flex flex-wrap gap-1.5 rounded-md border border-[#e9e9e7] p-3">
                  {batchToolCatalogue.map((tool) => {
                    const id = getBatchId(tool);
                    const checked = (batchForm.tools || []).includes(id);
                    return (
                      <button type="button" key={id} onClick={() => toggleBatchTool(id)} aria-pressed={checked}
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs transition ${checked ? "bg-[#d3e5ef] text-[#183347]" : "border border-dashed border-[#d3d1cb] text-[#787774] hover:bg-[#f7f6f3]"}`}>
                        {checked && <Check size={12} />}
                        {tool.shortName || tool.name || "Tool"}
                        {tool.status === "inactive" && <span className="text-[#9b9a97]">(Inactive)</span>}
                      </button>
                    );
                  })}
                </div>
              ) : <Empty text="Unable to load the tools catalogue." />}
            </Field>

            <Field label="Tool trainers">
              <p className={`mb-2 text-xs ${muted}`}>Trainer assignment is optional. Choose a trainer for each selected tool.</p>
              {(batchForm.tools || []).length ? (
                <div className={`divide-y rounded-md border ${line}`}>
                  {batchForm.tools.map((toolId) => {
                    const tool = batchToolCatalogue.find((item) => getBatchId(item) === String(toolId));
                    const eligibleTrainers = batchTrainerCatalogue.filter((trainer) =>
                      trainer.status === "active" && (trainer.tools || []).some((id) => getBatchId(id) === String(toolId))
                    );
                    return (
                      <div key={toolId} className="grid gap-2 px-3 py-2.5 sm:grid-cols-2 sm:items-center">
                        <span className="text-sm font-medium">{tool?.shortName || tool?.name || "Selected tool"}</span>
                        <select className={inputClass} value={batchForm.toolTrainerAssignments?.[toolId] || ""}
                          onChange={(e) => assignBatchTrainerToTool(toolId, e.target.value)}>
                          <option value="">No trainer assigned</option>
                          {eligibleTrainers.map((trainer) => (
                            <option key={getBatchId(trainer)} value={getBatchId(trainer)}>{trainer.name}</option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              ) : <Empty text="Select tools to assign trainers." />}
            </Field>

            <Field label="Batch Notes">
              <textarea rows={4} maxLength={2000} value={batchForm.notes || ""}
                onChange={(e) => setBatchForm({ ...batchForm, notes: e.target.value })}
                placeholder="Add batch notes, important instructions, updates..."
                className={`${inputClass} min-h-[110px] resize-y`} />
              <p className="text-right text-xs text-[#9B9A97]">{(batchForm.notes || "").length}/2000 characters</p>
            </Field>

            <div className="flex justify-end gap-2 pt-2">
              <Btn type="button" variant="outline" disabled={saving} onClick={() => setEditBatch(false)}>Cancel</Btn>
              <Btn type="submit" variant="primary" disabled={saving || !(batchForm.tools || []).length}>
                {saving ? "Saving..." : "Save changes"}
              </Btn>
            </div>
          </form>
        </Modal>
      )}

      {/* ---------- Edit student ---------- */}
      {canManage && editStudent && (
        <Modal title={`Edit ${editStudent.name}`} onClose={() => setEditStudent(null)}>
          <form onSubmit={submitStudent} className="space-y-4">
            <Field label="Assignment mode">
              <select className={inputClass} value={studentForm.mode}
                onChange={(e) =>
                  setStudentForm({
                    ...studentForm,
                    mode: e.target.value,
                    toolIds: e.target.value === "full_course" ? tools.map((t) => t.id) : studentForm.toolIds,
                  })
                }>
                <option value="full_course">Full course</option>
                <option value="selected_tools">Selected tools</option>
              </select>
            </Field>

            {studentForm.mode === "selected_tools" && (
              <Field label="Learning tools">
                <div className={`max-h-48 space-y-1 overflow-y-auto rounded-md border ${line} p-2`}>
                  {tools.map((tool) => (
                    <label key={tool.id} className={`flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm ${hoverBg}`}>
                      <input
                        type="checkbox"
                        checked={studentForm.toolIds.includes(tool.id)}
                        onChange={(e) =>
                          setStudentForm((current) => ({
                            ...current,
                            toolIds: e.target.checked
                              ? [...current.toolIds, tool.id]
                              : current.toolIds.filter((id) => id !== tool.id),
                          }))
                        }
                      />
                      {tool.name}
                    </label>
                  ))}
                </div>
              </Field>
            )}

            {canViewFinancials && (
              <Field label="Total course fee">
                <input type="number" min="0" required className={inputClass} value={studentForm.totalFee}
                  onChange={(e) => setStudentForm({ ...studentForm, totalFee: e.target.value })} />
              </Field>
            )}

            {/* Old student and job guarantee */}
            <div className="space-y-3 rounded-md bg-[#f7f6f3] p-3 text-sm">
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <span>
                  <span className="font-medium">Old student</span>
                  <span className={`block text-xs ${muted}`}>
                    Select if this student studied here before
                  </span>
                </span>
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={Boolean(studentForm.isOldStudent)}
                  onChange={(e) =>
                    setStudentForm((current) => ({
                      ...current,
                      isOldStudent: e.target.checked,
                    }))
                  }
                />
              </label>

              <div className="flex items-center justify-between gap-3">
                <span>
                  <span className="font-medium">Job guarantee</span>
                  <span className={`block text-xs ${muted}`}>
                    Enable if this student has a job guarantee
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setStudentForm((current) => ({
                      ...current,
                      jobGuarantee: !current.jobGuarantee,
                    }))
                  }
                  title="Click to switch job guarantee"
                >
                  <Tag color={studentForm.jobGuarantee ? "green" : "gray"}>
                    {studentForm.jobGuarantee ? <Check size={12} /> : null}
                    {studentForm.jobGuarantee ? "Guaranteed" : "Not guaranteed"}
                  </Tag>
                </button>
              </div>
            </div>

            {canViewFinancials && (
              <div className="rounded-md bg-[#f7f6f3] p-3 text-sm">
                <div className="flex justify-between">
                  <span className={muted}>Already paid</span>
                  <strong>{money(editStudent.paidFee)}</strong>
                </div>
                <div className="mt-1.5 flex justify-between">
                  <span className={muted}>Current balance</span>
                  <strong>{money(editStudent.balanceDue)}</strong>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Btn type="button" variant="outline" onClick={() => setEditStudent(null)}>Cancel</Btn>
              <Btn
                variant="primary"
                disabled={saving || (studentForm.mode === "selected_tools" && studentForm.toolIds.length === 0)}
              >
                {saving ? "Saving..." : "Save changes"}
              </Btn>
            </div>
          </form>
        </Modal>
      )}

      {/* ---------- Add / edit session ---------- */}
      {sessionModal && (canEdit && (!isTrainer || Boolean(sessionModal.id))) && (
        <Modal
          title={sessionModal.id ? "Edit Tool Learning" : "Tool Learning"}
          onClose={() => setSessionModal(null)}
        >
          <form onSubmit={submitSession} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {!isTrainer && <Field label="Starting Date">
                <input
                  type="date"
                  required
                  className={inputClass}
                  value={sessionForm.date}
                  onChange={(e) =>
                    setSessionForm((current) => ({
                      ...current,
                      date: e.target.value,
                      endDate:
                        current.endDate && current.endDate < e.target.value
                          ? e.target.value
                          : current.endDate,
                    }))
                  }
                />
              </Field> }

              {!isTrainer &&<Field label="Ending Date">
                <input
                  type="date"
                  required
                  min={sessionForm.date || undefined}
                  className={inputClass}
                  value={sessionForm.endDate}
                  onChange={(e) =>
                    setSessionForm((current) => ({
                      ...current,
                      endDate: e.target.value,
                    }))
                  }
                />
              </Field>}

              {!isTrainer &&<Field label="Tool">
                <select
                  className={inputClass}
                  value={sessionForm.toolId}
                  onChange={(e) => setSessionForm({ ...sessionForm, toolId: e.target.value })}
                >
                  <option value="">All tools</option>
                  {tools.map((tool) => (
                    <option key={tool.id} value={tool.id}>
                      {tool.name}
                    </option>
                  ))}
                </select>
              </Field>}

              <Field label="Status">
                <select
                  className={inputClass}
                  value={sessionForm.status}
                  onChange={(e) => setSessionForm({ ...sessionForm, status: e.target.value })}
                >
                  <option value="upcoming">Upcoming</option>
                  <option value="ongoing">Ongoing</option>
                  <option value="completed">Completed</option>
                </select>
              </Field>
            </div>

            <Field label="Notes (optional)">
              <textarea
                rows={3}
                className={inputClass}
                placeholder="Add session notes..."
                value={sessionForm.notes}
                onChange={(e) => setSessionForm({ ...sessionForm, notes: e.target.value })}
              />
            </Field>

            <div className="flex justify-end gap-2 pt-2">
              <Btn type="button" variant="outline" onClick={() => setSessionModal(null)}>
                Cancel
              </Btn>

              <Btn variant="primary" disabled={saving}>
                {saving ? "Saving..." : sessionModal.id ? "Save changes" : "Add session"}
              </Btn>
            </div>
          </form>
        </Modal>
      )}

      {/* ---------- Student notes ---------- */}
      {canManage && notesStudent && (
        <Modal
          title={`${notesStudent.notes?.trim() ? "Edit" : "Add"} notes - ${notesStudent.name || "Student"}`}
          onClose={closeStudentNotes}
          width="max-w-xl"
        >
          <form onSubmit={submitStudentNotes} className="space-y-4">
            <div>
              <p className={`text-xs ${muted}`}>Student</p>
              <p className="mt-1 text-sm font-medium">{notesStudent.name || "Unnamed student"}</p>
            </div>

            <Field label="Student notes">
              <textarea
                rows={6}
                maxLength={2000}
                className={inputClass}
                placeholder="Add notes about this student..."
                value={studentNotes}
                onChange={(e) => setStudentNotes(e.target.value)}
              />
            </Field>
            <p className={`-mt-2 text-right text-xs ${muted}`}>
              {studentNotes.length}/2000 characters
            </p>

            <div className="flex justify-end gap-2 pt-1">
              <Btn type="button" variant="outline" disabled={notesSaving} onClick={closeStudentNotes}>
                Cancel
              </Btn>
              <Btn type="submit" variant="primary" disabled={notesSaving}>
                {notesSaving ? "Saving..." : "Save notes"}
              </Btn>
            </div>
          </form>
        </Modal>
      )}

      {/* ---------- Add fee payment ---------- */}
      {canViewFinancials && feePaymentStudent && (() => {
        const totalFee = Number(feePaymentStudent.totalFee) || 0;
        const paidFee = Number(feePaymentStudent.paidFee) || 0;
        const remaining = Math.max(
          Number(feePaymentStudent.balanceDue ?? totalFee - paidFee) || 0,
          0
        );

        return (
          <Modal
            title="Add fee payment"
            onClose={closeFeePayment}
            width="max-w-md"
          >
            <form onSubmit={submitFeePayment} className="space-y-4">
              <div>
                <p className="text-sm font-semibold">{feePaymentStudent.name}</p>
                <p className={`mt-0.5 text-xs ${muted}`}>{data.name}</p>
              </div>

              <div className="grid grid-cols-3 divide-x divide-[#e9e9e7] rounded-md border border-[#e9e9e7]">
                <div className="px-3 py-2.5">
                  <p className={`text-xs ${muted}`}>Total fee</p>
                  <p className="mt-1 text-sm font-semibold">{money(totalFee)}</p>
                </div>
                <div className="px-3 py-2.5">
                  <p className={`text-xs ${muted}`}>Already paid</p>
                  <p className="mt-1 text-sm font-semibold text-green-700">{money(paidFee)}</p>
                </div>
                <div className="px-3 py-2.5">
                  <p className={`text-xs ${muted}`}>Balance</p>
                  <p className="mt-1 text-sm font-semibold text-red-600">{money(remaining)}</p>
                </div>
              </div>

              <Field label="Payment amount">
                <input
                  required
                  type="number"
                  min="1"
                  max={remaining}
                  step="1"
                  className={inputClass}
                  placeholder="Enter amount"
                  value={feePaymentAmount}
                  onChange={(e) => setFeePaymentAmount(e.target.value)}
                />
              </Field>

              <Field label="Payment date">
                <input
                  required
                  type="date"
                  max={localDateValue()}
                  className={inputClass}
                  value={feePaymentDate}
                  onChange={(e) => setFeePaymentDate(e.target.value)}
                />
              </Field>

              <Field label="Note / Transaction reference">
                <input
                  className={inputClass}
                  placeholder="UPI, cash, transaction ID..."
                  value={feePaymentNote}
                  onChange={(e) => setFeePaymentNote(e.target.value)}
                />
              </Field>

              <div className="flex justify-end gap-2 pt-2">
                <Btn
                  type="button"
                  variant="outline"
                  disabled={feePaymentSaving}
                  onClick={closeFeePayment}
                >
                  Cancel
                </Btn>
                <Btn
                  type="submit"
                  variant="primary"
                  disabled={
                    feePaymentSaving ||
                    !feePaymentAmount ||
                    Number(feePaymentAmount) <= 0 ||
                    Number(feePaymentAmount) > remaining
                  }
                >
                  <Wallet size={14} />
                  {feePaymentSaving ? "Saving..." : "Save payment"}
                </Btn>
              </div>
            </form>
          </Modal>
        );
      })()}

      {/* ---------- Assign student ---------- */}
      {canManage && assignModal && (
        <AssignStudentModal
          endpoint={endpoint}
          busy={saving}
          onClose={() => setAssignModal(false)}
          onSubmit={submitAssign}
        />
      )}

      {/* ---------- Demo notes ---------- */}
      {canManage && notesDemo && (
        <Modal
          title={`${notesDemo.notes?.trim() ? "Edit" : "Add"} notes - ${notesDemo.leadName || "Lead"}`}
          onClose={closeDemoNotes}
          width="max-w-xl"
        >
          <form onSubmit={submitDemoNotes} className="space-y-4">
            <div>
              <p className={`text-xs ${muted}`}>Demo request</p>
              <p className="mt-1 text-sm font-medium">{notesDemo.leadName || "Unknown lead"}</p>
            </div>

            <Field label="Demo notes">
              <textarea
                rows={6}
                maxLength={2000}
                className={inputClass}
                placeholder="Add notes about this demo..."
                value={demoNotes}
                onChange={(e) => setDemoNotes(e.target.value)}
              />
            </Field>
            <p className={`-mt-2 text-right text-xs ${muted}`}>{demoNotes.length}/2000 characters</p>

            <div className="flex justify-end gap-2 pt-1">
              <Btn type="button" variant="outline" disabled={demoNotesSaving} onClick={closeDemoNotes}>
                Cancel
              </Btn>
              <Btn type="submit" variant="primary" disabled={demoNotesSaving}>
                {demoNotesSaving ? "Saving..." : "Save notes"}
              </Btn>
            </div>
          </form>
        </Modal>
      )}

      {/* ---------- Bulk WhatsApp ---------- */}
      {canManage && waTarget && (
        <BulkWhatsAppModal
          recipients={waRecipients}
          onClose={closeWhatsApp}
          onDone={finishWhatsApp}
        />
      )}

      {/* ---------- Are you sure? ---------- */}
      {confirm && (
        <ConfirmDialog
          confirm={confirm}
          busy={saving}
          onCancel={() => setConfirm(null)}
          onConfirm={confirm.onConfirm}
        />
      )}
    </div>
  );
}

/* ---------- Student details drawer ---------- */
function DrawerSection({ title, action, children }) {
  return (
    <section className={`border-b ${line} px-5 py-4`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className={`text-xs font-semibold uppercase tracking-wide ${muted}`}>{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function MoneyRow({ label, value, tone, strong }) {
  return (
    <div className="flex items-center justify-between py-1 text-sm">
      <span className={muted}>{label}</span>
      <span className={`tabular-nums ${strong ? "font-semibold" : ""} ${tone || ink}`}>{value}</span>
    </div>
  );
}

function StudentDetailsDrawer({
  student,
  batchName,
  cert,
  canManage,
  canViewFinancials,
  onClose,
  onEdit,
  onRemove,
  onAddPayment,
  onEditNotes,
  onSetCertification,
  onRemoveCertification,
    canBadDebt,
  onMarkBadDebt,
  onRevertBadDebt,
}) {
  const fees = feeBreakdown(student, cert);

  // Esc closes the drawer when no modal is on top of it
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !document.querySelector(".fixed.inset-0.z-50")) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <div className="fixed inset-0 z-40 bg-[rgba(15,15,15,0.3)]" onClick={onClose} />
      <aside
        className="fixed inset-y-0 right-0 z-40 flex w-full max-w-[460px] flex-col bg-white shadow-[0_0_0_1px_rgba(15,15,15,0.05),0_16px_40px_rgba(15,15,15,0.2)]"
        role="dialog"
        aria-label={`${student.name} details`}
      >
        {/* Header */}
        <div className={`flex items-start justify-between gap-3 border-b ${line} px-5 py-4`}>
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#d3e5ef] text-sm font-semibold text-[#183347]">
              {student.name?.charAt(0)?.toUpperCase() || "S"}
            </span>
            <div className="min-w-0">
              <Link href={`/leads/details/${student.studentId}`} className="truncate text-base font-semibold">{student.name}</Link>
              <p className={`truncate text-xs ${muted}`}>{batchName}</p>
            </div>
          </div>
          <IconBtn onClick={onClose} aria-label="Close student details">
            <X size={16} />
          </IconBtn>
        </div>

        <div className="flex-1 overflow-y-auto">
          {/* Contact */}
          <DrawerSection title="Contact">
            <div className="space-y-1.5 text-sm">
              {student.phone ? (
                <a href={`tel:${student.phone}`} className="flex items-center gap-2 hover:underline">
                  <Phone size={13} className={muted} /> {student.phone}
                </a>
              ) : null}
              {student.email ? (
                <a href={`mailto:${student.email}`} className="flex items-center gap-2 break-all hover:underline">
                  <Mail size={13} className={muted} /> {student.email}
                </a>
              ) : null}
              {!student.phone && !student.email && <p className={muted}>No contact details</p>}
            </div>
          </DrawerSection>

          {/* Learning */}
          <DrawerSection title="Learning">
            <div className="flex flex-wrap gap-1.5">
              <Tag color={student.mode === "selected_tools" ? "purple" : "blue"}>
                {student.mode === "selected_tools" ? "Selected tools" : "Full course"}
              </Tag>
              {student.batchCompleted && <Tag color="green"><Check size={12} /> Batch completed</Tag>}
              {student.isOldStudent && <Tag color="yellow">Old student</Tag>}
              {student.jobGuarantee && <Tag color="green">Job guarantee</Tag>}
            </div>
            <div className="mt-3">
              <p className={`mb-1.5 text-xs ${muted}`}>
                Tools
                {student.progress?.total ? ` · ${student.progress.done || 0} of ${student.progress.total} completed` : ""}
              </p>
              <div className="flex flex-wrap gap-1">
                {student.tools?.length
                  ? student.tools.map((tool) => <Tag key={tool.id} color="gray">{tool.name}</Tag>)
                  : <span className={`text-sm ${muted}`}>No tools</span>}
              </div>
            </div>
          </DrawerSection>

          {/* Certification */}
          {canViewFinancials && (
            <DrawerSection
              title="Certification"
              action={
                canManage && (
                  <Btn className="text-xs" onClick={() => onSetCertification(student)}>
                    {cert ? <><Pencil size={12} /> Change</> : <><Plus size={12} /> Add certification</>}
                  </Btn>
                )
              }
            >
              {cert ? (
                <div className={`rounded-md border ${line} p-3`}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="flex items-center gap-2 text-sm font-medium">
                      <Award size={14} className="text-[#cb912f]" /> {cert.certificationName}
                    </p>
                    {canManage && (
                      <IconBtn danger title="Remove certification" onClick={() => onRemoveCertification(student, cert)}>
                        <Trash2 size={13} />
                      </IconBtn>
                    )}
                  </div>
                  <MoneyRow label="Landing price" value={money(cert.landingPrice)} strong />
                  {Number(cert.mrp) > Number(cert.landingPrice) && (
                    <MoneyRow label="MRP" value={money(cert.mrp)} tone={`${muted} line-through`} />
                  )}
                  <p className={`mt-1 text-xs ${muted}`}>
                    Added {formatDate(cert.createdAt)}
                    {cert.createdBy?.name ? ` by ${cert.createdBy.name}` : ""}
                  </p>
                </div>
              ) : (
                <p className={`text-sm ${muted}`}>No certification sold to this student.</p>
              )}
            </DrawerSection>
          )}

          {/* Fees */}
          {canViewFinancials && (
            <DrawerSection
              title="Fees"
              action={<Status value={student.paymentStatus} />}
            >
              <MoneyRow label="Total fee" value={money(fees.totalFee)} strong />
              {cert && (
                <>
                  <MoneyRow label="  Certification" value={money(fees.certAmount)} />
                  <MoneyRow label="  Course (excl. certification)" value={money(fees.courseFee)} />
                </>
              )}
              <div className={`my-1.5 border-t ${line}`} />
              <MoneyRow label="Paid" value={money(fees.paidFee)} tone="text-[#2f7d5b]" />
              <MoneyRow label="Remaining balance" value={money(fees.balance)} tone="text-[#c4554d]" strong />
              {cert && fees.certAmount > fees.totalFee && (
                <p className="mt-1 text-xs text-[#d9730d]">
                  The certification price is higher than the total fee.
                </p>
              )}
              {fees.balance > 0 && (
                <Btn variant="outline" className="mt-3 w-full justify-center" onClick={() => onAddPayment(student)}>
                  <Wallet size={13} /> Add fee payment
                </Btn>
              )}
            </DrawerSection>
          )}
{canBadDebt && (
            <BadDebtSection student={student} onMark={onMarkBadDebt} onRevert={onRevertBadDebt} />
          )}
          {/* Notes */}
          <DrawerSection
            title="Notes"
            action={
              canManage && (
                <Btn className="text-xs" onClick={() => onEditNotes(student)}>
                  <Pencil size={12} /> {student.notes?.trim() ? "Edit" : "Add"}
                </Btn>
              )
            }
          >
            <p className="whitespace-pre-wrap break-words text-sm">
              {student.notes?.trim() || <span className={`italic ${muted}`}>No notes added</span>}
            </p>
          </DrawerSection>
        </div>

        {canManage && (
          <div className={`flex items-center justify-between gap-2 border-t ${line} px-4 py-3`}>
            <Btn className="text-[#eb5757] hover:bg-[#ffe2dd] hover:text-[#eb5757]" onClick={() => onRemove(student)}>
              <Trash2 size={14} /> Remove from batch
            </Btn>
            <Btn variant="outline" onClick={() => onEdit(student)}>
              <Pencil size={14} /> Edit assignment
            </Btn>
          </div>
        )}
      </aside>
    </>
  );
}

/* ---------- Add / change certification modal ---------- */
function CertificationModal({ student, current, options, loadError, busy, onClose, onSubmit }) {
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(current ? String(current.certificationId) : "");

  const list = options || [];
  const q = search.trim().toLowerCase();
  const filtered = q ? list.filter((c) => c.name.toLowerCase().includes(q)) : list;
  const selected = list.find((c) => String(c.id) === selectedId);

  const totalFee = Number(student.totalFee) || 0;
  const unchanged = current && selectedId === String(current.certificationId);

  return (
    <Modal title={`${current ? "Change" : "Add"} certification`} onClose={onClose} width="max-w-md">
      <div className="space-y-4">
        <div>
          <p className="text-sm font-semibold">{student.name}</p>
          <p className={`mt-0.5 text-xs ${muted}`}>Total fee {money(totalFee)}</p>
        </div>

        <div className="relative">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9b9a97]" />
          <input
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search certifications"
            className={`${inputClass} pl-8`}
          />
        </div>

        <div className={`max-h-64 overflow-y-auto rounded-md border ${line}`}>
          {options === null ? (
            <div className={`flex items-center justify-center gap-2 py-8 text-sm ${muted}`}>
              <RefreshCw size={14} className="animate-spin" /> Loading certifications...
            </div>
          ) : loadError ? (
            <Empty text={loadError} />
          ) : filtered.length ? (
            filtered.map((cert) => {
              const active = String(cert.id) === selectedId;
              return (
                <button
                  type="button"
                  key={cert.id}
                  onClick={() => setSelectedId(String(cert.id))}
                  className={`flex w-full items-center justify-between gap-3 border-b ${line} px-3 py-2.5 text-left text-sm last:border-b-0 ${
                    active ? "bg-[#d3e5ef]" : hoverBg
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Award size={14} className={muted} />
                    <span className="truncate font-medium">{cert.name}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {Number(cert.mrp) > Number(cert.landingPrice) && (
                      <span className={`text-xs line-through ${muted}`}>{money(cert.mrp)}</span>
                    )}
                    <span className="font-medium tabular-nums">{money(cert.landingPrice)}</span>
                    {active && <Check size={15} className="text-[#183347]" />}
                  </span>
                </button>
              );
            })
          ) : (
            <Empty text={list.length ? "No certifications match." : "No active certifications. Ask an admin to add one."} />
          )}
        </div>

        {selected && (
          <div className="rounded-md bg-[#f7f6f3] p-3">
            <MoneyRow label="Certification" value={money(selected.landingPrice)} />
            <MoneyRow
              label="Course (excl. certification)"
              value={money(Math.max(totalFee - Number(selected.landingPrice), 0))}
            />
            {Number(selected.landingPrice) > totalFee && (
              <p className="mt-1 text-xs text-[#d9730d]">
                This is more than the student's total fee. Update the total fee if the certification is extra.
              </p>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Btn type="button" variant="outline" onClick={onClose}>Cancel</Btn>
          <Btn
            type="button"
            variant="primary"
            disabled={busy || !selectedId || unchanged}
            onClick={() => onSubmit(selectedId)}
          >
            <Award size={14} />
            {busy ? "Saving..." : current ? "Save certification" : "Add certification"}
          </Btn>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- Assign student modal ---------- */
function AssignStudentModal({ endpoint, busy, onClose, onSubmit }) {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);

  const [list, setList] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1 });
  const [batch, setBatch] = useState({ fee: 0, tools: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [selected, setSelected] = useState(null); // whole student object
  const [mode, setMode] = useState("full_course");
  const [toolIds, setToolIds] = useState([]);
  const [totalFee, setTotalFee] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [isOldStudent, setIsOldStudent] = useState(false);
  const [jobGuarantee, setJobGuarantee] = useState(false); // default: not guaranteed

  // Wait a moment after typing before searching
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Load students (server-side search + pagination)
  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      setLoadError("");
      try {
        const params = new URLSearchParams({ page: String(page), pageSize: "8" });
        if (debounced) params.set("search", debounced);

        const result = await request(`${endpoint}/students?${params}`, "GET");
        if (cancelled) return;

        setList(result.data.students || []);
        setPagination(result.data.pagination || { total: 0, totalPages: 1 });
        setBatch((current) => {
          // Fill the fee from the batch the first time only
          if (current.id !== result.data.batch?.id) {
            setTotalFee(String(result.data.batch?.fee ?? 0));
          }
          return result.data.batch || current;
        });
      } catch (err) {
        if (!cancelled) setLoadError(err.message || "Unable to load students");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [endpoint, debounced, page]);

  const fee = Number(totalFee) || 0;
  const firstPayment = Number(paymentAmount) || 0;
  const feeError =
    fee < 0 ? "Fee cannot be negative"
    : firstPayment < 0 ? "Payment cannot be negative"
    : firstPayment > fee ? "Payment cannot be more than the total fee"
    : "";

  const canSubmit =
    selected &&
    !busy &&
    !feeError &&
    !(mode === "selected_tools" && toolIds.length === 0);

  const submit = () =>
    onSubmit({
      studentId: selected.id,
      mode,
      toolIds: mode === "selected_tools" ? toolIds : undefined,
      totalFee: fee,
      paymentAmount: firstPayment || undefined,
      isOldStudent,
      jobGuarantee,
    });

  return (
    <Modal title="Assign student" onClose={onClose} width="max-w-xl">
      <div className="space-y-4">
        {/* Search */}
        <div className="relative">
          <Search
            size={14}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9b9a97]"
          />
          <input
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, phone or email"
            className={`${inputClass} pl-8`}
          />
        </div>

        {/* Student list */}
        <div className={`rounded-md border ${line}`}>
          <div className="max-h-64 overflow-y-auto">
            {loading ? (
              <div className={`flex items-center justify-center gap-2 py-10 text-sm ${muted}`}>
                <RefreshCw size={14} className="animate-spin" /> Loading students...
              </div>
            ) : loadError ? (
              <Empty text={loadError} />
            ) : list.length ? (
              list.map((student) => {
                const active = selected?.id === student.id;
                return (
                  <button
                    type="button"
                    key={student.id}
                    onClick={() => setSelected(student)}
                    className={`flex w-full items-center justify-between gap-3 border-b ${line} px-3 py-2.5 text-left text-sm last:border-b-0 ${
                      active ? "bg-[#d3e5ef]" : hoverBg
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{student.name || "Unnamed"}</p>
                      <p className={`mt-0.5 flex flex-wrap gap-x-3 text-xs ${muted}`}>
                        {student.phone && (
                          <span className="flex items-center gap-1">
                            <Phone size={11} /> {student.phone}
                          </span>
                        )}
                        {student.email && (
                          <span className="flex items-center gap-1">
                            <Mail size={11} /> {student.email}
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {student.status && <Status value={student.status} />}
                      {active && <Check size={15} className="text-[#183347]" />}
                    </div>
                  </button>
                );
              })
            ) : (
              <Empty text={debounced ? "No matching students." : "No students available to assign."} />
            )}
          </div>

          {pagination.totalPages > 1 && (
            <div className={`flex items-center justify-between border-t ${line} px-3 py-1.5 text-xs ${muted}`}>
              <span>
                Page {page} of {pagination.totalPages} · {pagination.total} students
              </span>
              <div className="flex gap-1">
                <Btn type="button" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Btn>
                <Btn
                  type="button"
                  disabled={page >= pagination.totalPages || loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Btn>
              </div>
            </div>
          )}
        </div>

        {/* Assignment details */}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Learning">
            <select
              className={inputClass}
              value={mode}
              onChange={(e) => setMode(e.target.value)}
            >
              <option value="full_course">Full course</option>
              <option value="selected_tools">Selected tools</option>
            </select>
          </Field>

          <Field label="Total course fee">
            <input
              type="number"
              min="0"
              className={inputClass}
              value={totalFee}
              onChange={(e) => setTotalFee(e.target.value)}
            />
          </Field>
        </div>

        {mode === "selected_tools" && (
          <Field label="Learning tools">
            <div className={`max-h-36 space-y-1 overflow-y-auto rounded-md border ${line} p-2`}>
              {batch.tools?.length ? (
                batch.tools.map((tool) => (
                  <label
                    key={tool.id}
                    className={`flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm ${hoverBg}`}
                  >
                    <input
                      type="checkbox"
                      checked={toolIds.includes(tool.id)}
                      onChange={(e) =>
                        setToolIds((current) =>
                          e.target.checked
                            ? [...current, tool.id]
                            : current.filter((id) => id !== tool.id)
                        )
                      }
                    />
                    {tool.name}
                  </label>
                ))
              ) : (
                <span className={`text-xs ${muted}`}>This batch has no tools.</span>
              )}
            </div>
          </Field>
        )}

        <Field label="First payment (optional)">
          <input
            type="number"
            min="0"
            className={inputClass}
            placeholder="0"
            value={paymentAmount}
            onChange={(e) => setPaymentAmount(e.target.value)}
          />
        </Field>
        {feeError && <p className="-mt-2 text-xs text-[#eb5757]">{feeError}</p>}

        {/* Two extra details */}
        <div className="space-y-3 rounded-md bg-[#f7f6f3] p-3 text-sm">
          <label className="flex cursor-pointer items-center justify-between gap-3">
            <span>
              <span className="font-medium">Old student</span>
              <span className={`block text-xs ${muted}`}>
                Select if this student studied here before
              </span>
            </span>
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={isOldStudent}
              onChange={(e) => setIsOldStudent(e.target.checked)}
            />
          </label>

          <div className="flex items-center justify-between gap-3">
            <span>
              <span className="font-medium">Job guarantee</span>
              <span className={`block text-xs ${muted}`}>Defaults to not guaranteed</span>
            </span>
            <button
              type="button"
              onClick={() => setJobGuarantee((v) => !v)}
              title="Click to switch"
            >
              <Tag color={jobGuarantee ? "green" : "gray"}>
                {jobGuarantee ? <Check size={12} /> : null}
                {jobGuarantee ? "Guaranteed" : "Not guaranteed"}
              </Tag>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className={`truncate text-xs ${muted}`}>
            {selected ? `Selected: ${selected.name}` : "Click a student to select"}
          </span>
          <div className="flex gap-2">
            <Btn type="button" variant="outline" onClick={onClose}>
              Cancel
            </Btn>
            <Btn type="button" variant="primary" disabled={!canSubmit} onClick={submit}>
              {busy ? "Saving..." : "Assign to batch"}
            </Btn>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- Students table ---------- */
// Compact table; click a student's name to see everything in the details drawer.
function StudentTable({
  students,
  onEdit,
  onRemove,
  onOpen,
  onAddPayment,
  onOpenNotes,
  certByStudent = {},
  readOnly = false,
  hideFinancials = false,
  allowFeeActions = false,
  selectable = false,
  selectedIds = [],
  onToggleSelect,
  onToggleAll,
}) {
  if (!students.length) return <Empty text="No students assigned to this batch" />;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[900px] text-left text-sm">
        <thead className={`border-y ${line} text-xs ${muted}`}>
          <tr>
            {selectable && (
              <th className="w-10 px-3 py-2 font-normal">
                <input
                  type="checkbox"
                  className="h-4 w-4 cursor-pointer accent-[#2383E2]"
                  aria-label="Select all students"
                  checked={
                    students.length > 0 &&
                    students.every((s) => selectedIds.includes(String(s.studentId)))
                  }
                  onChange={() => onToggleAll?.()}
                />
              </th>
            )}
            <th className="px-3 py-2 font-normal">Student</th>
            <th className="px-3 py-2 font-normal">Learning</th>
            <th className="px-3 py-2 font-normal">Counsellor</th>
            {hideFinancials ? (
              <th className="px-3 py-2 font-normal">Tools</th>
            ) : (
              <>
                <th className="px-3 py-2 font-normal">Certification</th>
                <th className="px-3 py-2 font-normal">Notes</th>
                <th className="px-3 py-2 text-right font-normal">Total</th>
                <th className="px-3 py-2 text-right font-normal">Paid</th>
                <th className="px-3 py-2 text-right font-normal">Remaining</th>
              </>
            )}
            {(!readOnly || allowFeeActions) && (
              <th className="px-3 py-2 text-right font-normal">Actions</th>
            )}
          </tr>
        </thead>
        <tbody>
          {students.map((student) => {
            const cert = certByStudent[String(student.studentId)];
            const fees = feeBreakdown(student, cert);

            return (
              <tr key={student.studentId} className={`group border-b ${line} ${hoverBg}`}>
                {selectable && (
                  <td className="px-3 py-2.5">
                    <input
                      type="checkbox"
                      className="h-4 w-4 cursor-pointer accent-[#2383E2]"
                      aria-label={`Select ${student.name}`}
                      checked={selectedIds.includes(String(student.studentId))}
                      onChange={() => onToggleSelect?.(student.studentId)}
                    />
                  </td>
                )}
                <td className="px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => onOpen?.(student)}
                    className="flex items-center gap-1 text-left font-medium underline decoration-[#e9e9e7] underline-offset-4 hover:decoration-[#37352f]"
                    title="Open student details"
                  >
                    {student.name}
                    <ChevronRight size={14} className="text-[#9b9a97] opacity-0 transition group-hover:opacity-100" />
                  </button>
                  {student.phone && (
                    <div className={`mt-0.5 flex items-center gap-1 text-xs ${muted}`}>
                      <Phone size={11} /> {student.phone}
                    </div>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap items-start gap-1">
                    <Tag color={student.mode === "selected_tools" ? "purple" : "blue"}>
                      {student.mode === "selected_tools" ? "Selected tools" : "Full course"}
                    </Tag>
                    {student.isOldStudent && <Tag color="yellow">
                      {student.isOldStudent && "Old Student"}
                    </Tag>}
                    {student.batchCompleted && (
                      <Tag color="green"><Check size={12} /> Completed</Tag>
                    )}
                    {student.jobGuarantee && <Tag color="green">Job guarantee</Tag>}
                  </div>
                </td>
                 <td className="px-3 py-2.5">
                  <div className="flex flex-wrap items-start gap-1">
                    {student.counsellorName ? student.counsellorName : 'Direct'}
                  </div>
                </td>
                {hideFinancials ? (
                  <td className="max-w-56 px-3 py-2.5">
                    <div className="flex flex-wrap gap-1">
                      {student.tools?.length ? student.tools.map((tool) => (
                        <Tag key={tool.id} color="gray">{tool.name}</Tag>
                      )) : "—"}
                    </div>
                  </td>
                ) : (
                  <>
                    <td className="px-3 py-2.5">
                      {cert ? (
                        <div>
                          <p className="flex items-center gap-1.5 font-medium">
                            <Award size={13} className="text-[#cb912f]" />
                            <span className="max-w-40 truncate" title={cert.certificationName}>{cert.certificationName}</span>
                          </p>
                          <p className={`text-xs ${muted}`}>{money(cert.landingPrice)}</p>
                        </div>
                      ) : (
                        <span className={muted}>—</span>
                      )}
                    </td>
                    <td className="max-w-[200px] px-3 py-2.5">
  <button
    type="button"
    onClick={() => onOpenNotes?.(student)}
    className="max-w-full text-left text-xs text-[#787774] hover:text-[#2383e2]"
    title="Click to view notes"
  >
    {student.notes?.trim() ? (
      <span className="line-clamp-1">
        {student.notes.trim().split(/\s+/).slice(0, 5).join(" ")}
        {student.notes.trim().split(/\s+/).length > 5 ? "..." : ""}
      </span>
    ) : (
      <span className="italic text-[#2383e2]">
        + Add notes
      </span>
    )}
  </button>
</td>
                    <td className="px-3 py-2.5 text-right font-medium tabular-nums">{money(fees.totalFee)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[#2f7d5b]">{money(fees.paidFee)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[#c4554d]">
  {money(fees.balance)}
  {student.badDebt > 0 && (
    <div className="mt-1">
      <Tag color="red">Bad debt {money(student.badDebt)}</Tag>
    </div>
  )}
</td>
                  </>
                )}
                {(!readOnly || allowFeeActions) && (
                  <td className="px-3 py-2.5">
                    <div className="flex justify-end gap-1">
                      {allowFeeActions && fees.balance > 0 && (
                        <Btn
                          type="button"
                          variant="outline"
                          className="whitespace-nowrap text-xs"
                          onClick={() => onAddPayment?.(student)}
                          title="Add fee payment"
                        >
                          <Wallet size={13} /> Add Fee
                        </Btn>
                      )}
                      {!readOnly && (
                        <>
                          <IconBtn onClick={() => onEdit(student)} title="Edit assignment">
                            <Pencil size={14} />
                          </IconBtn>
                          <IconBtn danger onClick={() => onRemove(student)} title="Remove student">
                            <Trash2 size={14} />
                          </IconBtn>
                        </>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}