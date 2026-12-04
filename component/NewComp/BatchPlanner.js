"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlignCenter, AlignLeft, AlignRight, ArrowDownAZ, ArrowUpAZ, Baseline, Bold, Check, ChevronDown,
  Download, Eraser, FileJson, FileSpreadsheet, FileText, Italic, Loader2, PaintBucket, Plus, Redo2,
  Search, Sigma, Square, Underline, Undo2, Upload, WrapText, X,
} from "lucide-react";
import {
  MAX_COLS, MAX_ROWS, SheetError, addr, adjustForStructure, colLabel, createEvaluator, decimalsOf,
  displayText, effectiveStyle, literal, parseAddr, renameSheetInFormulas, shiftFormula,
} from "../../lib/sheetEngine";

/* ============================ constants ============================ */

const ROW_H = 24;
const COL_W = 100;
const HDR_H = 26;
const HDR_W = 50;
const SYNC_MS = 5 * 60 * 1000; // push to the API at most once every 5 minutes
const MAX_HISTORY = 100;
const DEFAULT_ROWS = 100;
const DEFAULT_COLS = 26;

const NUMBER_FORMATS = [
  { id: "", label: "General" },
  { id: "num", label: "Number  1,234.00" },
  { id: "int", label: "Integer  1,234" },
  { id: "cur_inr", label: "Currency  ₹" },
  { id: "cur_usd", label: "Currency  $" },
  { id: "pct", label: "Percent  %" },
  { id: "date", label: "Date  yyyy-mm-dd" },
  { id: "text", label: "Plain text" },
];

/* ============================= helpers ============================= */

const uid = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `s_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function extractBatches(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.batches)) return payload.batches;
  if (Array.isArray(payload?.data?.batches)) return payload.data.batches;
  return [];
}

const draftKey = (batchId) => `batch-planner:draft:${batchId}`;
const activeKey = (batchId) => `batch-planner:sheet:${batchId}`;
function readDraft(batchId) {
  try { const raw = localStorage.getItem(draftKey(batchId)); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
function writeDraft(batchId, draft) {
  try { localStorage.setItem(draftKey(batchId), JSON.stringify(draft)); } catch { /* storage full */ }
}
function clearDraft(batchId) {
  try { localStorage.removeItem(draftKey(batchId)); } catch { /* ignore */ }
}

function newSheet(name, extra = {}) {
  return { id: uid(), name, rows: DEFAULT_ROWS, cols: DEFAULT_COLS, cells: {}, styles: {}, colW: {}, rowH: {}, ...extra };
}

/* The API stores `nodes`; every sheet is one node (same shape the old spreadsheet block used),
   so existing boards keep loading. Notes/tasks from the old canvas are carried through untouched. */
function sheetFromNode(node, i) {
  const d = node.data || {};
  let cells = {};
  if (Array.isArray(d.cells)) {
    d.cells.forEach((row, r) => Array.isArray(row) && row.forEach((v, c) => {
      if (v !== "" && v != null) cells[addr(r, c)] = String(v);
    }));
  } else if (d.cells && typeof d.cells === "object") cells = { ...d.cells };
  let maxR = 0, maxC = 0;
  for (const k of Object.keys(cells)) {
    const p = parseAddr(k);
    if (p) { maxR = Math.max(maxR, p.r); maxC = Math.max(maxC, p.c); }
  }
  return {
    id: node.id || uid(),
    name: d.title || `Sheet${i + 1}`,
    rows: clamp(Math.max(Number(d.rows) || 0, DEFAULT_ROWS, maxR + 20), 1, MAX_ROWS),
    cols: clamp(Math.max(Number(d.cols) || 0, DEFAULT_COLS, maxC + 3), 1, MAX_COLS),
    cells,
    styles: { ...(d.styles || {}) },
    colW: { ...(d.colW || {}) },
    rowH: { ...(d.rowH || {}) },
  };
}
const nodeFromSheet = (s, i) => ({
  id: s.id,
  type: "planner",
  position: { x: 0, y: i * 420 },
  width: 620,
  height: 360,
  data: { kind: "spreadsheet", title: s.name, color: "white", rows: s.rows, cols: s.cols, cells: s.cells, styles: s.styles, colW: s.colW, rowH: s.rowH },
});

const safeName = (name) => (name || "batch").replace(/[^a-z0-9-_]/gi, "-");

function download(url, filename) {
  const link = document.createElement("a");
  link.download = filename;
  link.href = url;
  link.click();
}
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  download(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const norm = (S) => ({
  r1: Math.min(S.ar, S.fr), r2: Math.max(S.ar, S.fr),
  c1: Math.min(S.ac, S.fc), c2: Math.max(S.ac, S.fc),
});

const cleanStyle = (o) => {
  const out = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== false && v !== "") out[k] = v;
  return out;
};

function withCells(s, patch) {
  let changed = false;
  const cells = { ...s.cells };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === "" || v === undefined) { if (k in cells) { delete cells[k]; changed = true; } }
    else if (cells[k] !== v) { cells[k] = v; changed = true; }
  }
  return changed ? { ...s, cells } : s;
}
function withStyles(s, keys, fn) {
  const styles = { ...s.styles };
  let changed = false;
  for (const k of keys) {
    const old = styles[k] || {};
    const nw = cleanStyle(fn(old));
    if (JSON.stringify(old) !== JSON.stringify(nw)) {
      changed = true;
      if (Object.keys(nw).length) styles[k] = nw; else delete styles[k];
    }
  }
  return changed ? { ...s, styles } : s;
}
const growTo = (s, r, c) =>
  r < s.rows && c < s.cols ? s : { ...s, rows: Math.max(s.rows, Math.min(MAX_ROWS, r + 1)), cols: Math.max(s.cols, Math.min(MAX_COLS, c + 1)) };

function usedExtent(s) {
  let r = -1, c = -1;
  for (const k of Object.keys(s.cells)) {
    const p = parseAddr(k);
    if (p) { r = Math.max(r, p.r); c = Math.max(c, p.c); }
  }
  return { r, c };
}

function moveStructure(s, axis, at, n) {
  const k = -n;
  const remap = (i) => (n > 0 ? (i >= at ? i + n : i) : i >= at && i < at + k ? -1 : i >= at + k ? i - k : i);
  const limit = axis === "row" ? MAX_ROWS : MAX_COLS;
  const mapKeyed = (obj) => {
    const out = {};
    for (const key of Object.keys(obj)) {
      const p = parseAddr(key);
      if (!p) continue;
      const ni = remap(axis === "row" ? p.r : p.c);
      if (ni < 0 || ni >= limit) continue;
      out[axis === "row" ? addr(ni, p.c) : addr(p.r, ni)] = obj[key];
    }
    return out;
  };
  const mapSizes = (obj) => {
    const out = {};
    for (const key of Object.keys(obj)) {
      const ni = remap(Number(key));
      if (ni >= 0 && ni < limit) out[ni] = obj[key];
    }
    return out;
  };
  const next = { ...s, cells: mapKeyed(s.cells), styles: mapKeyed(s.styles) };
  if (axis === "row") {
    next.rowH = mapSizes(s.rowH);
    next.rows = n > 0 ? Math.min(MAX_ROWS, s.rows + n) : Math.max(DEFAULT_ROWS, s.rows + n);
  } else {
    next.colW = mapSizes(s.colW);
    next.cols = n > 0 ? Math.min(MAX_COLS, s.cols + n) : Math.max(DEFAULT_COLS, s.cols + n);
  }
  return next;
}

function jumpEdge(s, r, c, dr, dc) {
  const filled = (rr, cc) => s.cells[addr(rr, cc)] !== undefined;
  const inb = (rr, cc) => rr >= 0 && cc >= 0 && rr < s.rows && cc < s.cols;
  let nr = r + dr, nc = c + dc;
  if (!inb(nr, nc)) return { r, c };
  if (filled(r, c) && filled(nr, nc)) {
    while (inb(nr + dr, nc + dc) && filled(nr + dr, nc + dc)) { nr += dr; nc += dc; }
    return { r: nr, c: nc };
  }
  while (inb(nr, nc) && !filled(nr, nc)) { nr += dr; nc += dc; }
  if (!inb(nr, nc)) return { r: clamp(nr, 0, s.rows - 1), c: clamp(nc, 0, s.cols - 1) };
  return { r: nr, c: nc };
}

function findIdx(prefix, x) {
  let lo = 0, hi = prefix.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (prefix[mid] <= x) lo = mid; else hi = mid - 1;
  }
  return lo;
}

function parseTSV(text) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  const w = Math.max(...lines.map((l) => l.split("\t").length));
  return lines.map((l) => {
    const parts = l.split("\t");
    while (parts.length < w) parts.push("");
    return parts.map((raw) => ({ raw, st: null }));
  });
}

const csvEscape = (s) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const isFormulaText = (v) => typeof v === "string" && v[0] === "=";
const closeParens = (v) => {
  if (!isFormulaText(v)) return v;
  const noStr = v.replace(/"(?:[^"]|"")*"/g, "");
  const open = (noStr.match(/\(/g) || []).length, close = (noStr.match(/\)/g) || []).length;
  return open > close ? v + ")".repeat(open - close) : v;
};

/* Build the values placed by a fill-drag along one line of cells. */
function fillLine(srcRaws, count) {
  const L = srcRaws.length;
  const nums = srcRaws.map((x) => (typeof x === "string" && !isFormulaText(x) && x.trim() !== "" && !isNaN(Number(x)) ? Number(x) : null));
  if (L >= 2 && nums.every((n) => n !== null)) {
    const step = (nums[L - 1] - nums[0]) / (L - 1);
    return Array.from({ length: count }, (_, i) => ({ raw: String(parseFloat((nums[L - 1] + step * (i + 1)).toPrecision(12))) }));
  }
  if (L === 1 && typeof srcRaws[0] === "string" && !isFormulaText(srcRaws[0])) {
    const m = /^(.*?)(\d+)$/.exec(srcRaws[0]);
    if (m && isNaN(Number(srcRaws[0]))) {
      const base = Number(m[2]);
      return Array.from({ length: count }, (_, i) => ({ raw: m[1] + String(base + i + 1).padStart(m[2].length, "0") }));
    }
  }
  return Array.from({ length: count }, (_, i) => ({ cyc: i % L }));
}

/* ============================ UI pieces ============================ */

function ToolBtn({ onClick, active, disabled, title, children, className = "" }) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className={`flex h-8 min-w-[32px] items-center justify-center gap-1 rounded-md border px-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${
        active ? "border-blue-300 bg-blue-100 text-blue-800" : "border-transparent bg-transparent text-slate-700 hover:bg-slate-100"
      } ${className}`}
    >
      {children}
    </button>
  );
}
const Sep = () => <span className="mx-1 h-5 w-px shrink-0 bg-slate-200" />;

function ColorBtn({ title, icon, value, onPick }) {
  return (
    <label title={title} className="relative flex h-8 w-8 cursor-pointer items-center justify-center rounded-md hover:bg-slate-100">
      <span className="flex flex-col items-center">
        {icon}
        <span className="mt-0.5 h-1 w-4 rounded-sm" style={{ backgroundColor: value || "#cbd5e1" }} />
      </span>
      <input type="color" value={value || "#000000"} onChange={(e) => onPick(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
    </label>
  );
}

const Cell = memo(function Cell({ left, top, w, h, text, st, align, hl }) {
  const style = { left, top, width: w, height: h, textAlign: align };
  if (st) {
    if (st.f) style.backgroundColor = st.f;
    if (st.c) style.color = st.c;
    if (st.b) style.fontWeight = 700;
    if (st.i) style.fontStyle = "italic";
    if (st.u) style.textDecoration = "underline";
    if (st.bd) style.boxShadow = "inset 0 0 0 1px #475569";
    if (st.w) { style.whiteSpace = "pre-wrap"; style.wordBreak = "break-word"; style.lineHeight = "1.25"; style.paddingTop = 3; }
  }
  if (hl) style.backgroundColor = hl === 2 ? "#fdba74" : "#fde68a";
  return <div className="absolute overflow-hidden whitespace-nowrap px-1.5 text-[13px] leading-[24px] text-slate-900" style={style}>{text}</div>;
});

/* ============================ the sheet ============================ */

function SheetWorkspace({ batchId, batchName }) {
  /* ---------- persisted data ---------- */
  const [sheets, setSheetsState] = useState([]);
  const [activeId, setActiveIdState] = useState(null);
  const sheetsRef = useRef([]);
  const activeRef = useRef(null);
  const legacyRef = useRef({ nodes: [], edges: [] });

  /* ---------- ui state ---------- */
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [saveState, setSaveState] = useState("loading");
  const [lastSaved, setLastSaved] = useState(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(null);
  const [tabMenu, setTabMenu] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [findOpen, setFindOpen] = useState(false);
  const [findQ, setFindQ] = useState("");
  const [replQ, setReplQ] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [matchIdx, setMatchIdx] = useState(-1);
  const [view, setView] = useState({ w: 1000, h: 520, top: 0, left: 0 });
  const [fillPreview, setFillPreview] = useState(null);
  const [nameVal, setNameVal] = useState(null);
  const [histState, setHistState] = useState({ undo: 0, redo: 0 });

  const selRef = useRef({ ar: 0, ac: 0, fr: 0, fc: 0 });
  const [sel, setSelState] = useState(selRef.current);
  const setSel = (s) => { selRef.current = s; setSelState(s); };
  const editRef = useRef(null);
  const [edit, setEditState] = useState(null);
  const setEdit = (e) => { editRef.current = e; setEditState(e); };

  const gridRef = useRef(null);
  const bodyRef = useRef(null);
  const spacerRef = useRef(null);
  const fileRef = useRef(null);
  const exportMenuRef = useRef(null);
  const clipRef = useRef(null);
  const dragRef = useRef(null);
  const handlersRef = useRef({});

  /* ---------- saving (same behaviour as before) ---------- */
  const initialized = useRef(false);
  const dirtyRef = useRef(false);
  const versionRef = useRef(0);
  const savingRef = useRef(false);
  const saveTimer = useRef(null);
  const localTimer = useRef(null);
  const syncTimer = useRef(null);

  const buildPayload = () => ({
    nodes: [...sheetsRef.current.map(nodeFromSheet), ...legacyRef.current.nodes],
    edges: legacyRef.current.edges,
    viewport: { x: 0, y: 0, zoom: 1 },
  });

  const sendSave = useCallback(
    async (keepalive = false) => {
      const response = await fetch("/api/batch-planner", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        keepalive,
        body: JSON.stringify({ batchId, ...buildPayload() }),
      });
      let payload = {};
      try { payload = await response.json(); } catch { /* empty body */ }
      if (!response.ok) throw new Error(payload.message || "Save failed.");
      return payload;
    },
    [batchId] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const saveNow = useCallback(
    async function run() {
      if (!initialized.current) return;
      clearTimeout(saveTimer.current);
      clearTimeout(syncTimer.current);
      syncTimer.current = null;
      if (savingRef.current) { saveTimer.current = setTimeout(run, 400); return; }
      savingRef.current = true;
      setSaveState("saving");
      const version = versionRef.current;
      try {
        const payload = await sendSave();
        setLastSaved(payload.savedAt || new Date().toISOString());
        setError("");
        if (versionRef.current === version) {
          dirtyRef.current = false;
          clearDraft(batchId);
          setSaveState("saved");
        } else {
          setSaveState("local");
          if (!syncTimer.current) syncTimer.current = setTimeout(() => { syncTimer.current = null; run(); }, SYNC_MS);
        }
      } catch (err) {
        setSaveState("error");
        setError(`${err.message || "Sync failed."} Your changes are kept on this device and will retry.`);
        saveTimer.current = setTimeout(run, 30000);
      } finally {
        savingRef.current = false;
      }
    },
    [sendSave, batchId]
  );

  const persistLocal = useCallback(() => {
    writeDraft(batchId, { ...buildPayload(), updatedAt: new Date().toISOString(), dirty: dirtyRef.current });
  }, [batchId]); // eslint-disable-line react-hooks/exhaustive-deps

  const markDirty = useCallback(() => {
    if (!initialized.current) return;
    versionRef.current += 1;
    dirtyRef.current = true;
    setSaveState((state) => (state === "saving" || state === "error" ? state : "local"));
    clearTimeout(localTimer.current);
    localTimer.current = setTimeout(persistLocal, 300);
    if (!syncTimer.current) {
      syncTimer.current = setTimeout(() => { syncTimer.current = null; saveNow(); }, SYNC_MS);
    }
  }, [persistLocal, saveNow]);

  useEffect(() => {
    const flush = () => {
      if (!initialized.current || !dirtyRef.current) return;
      persistLocal();
      sendSave(true).catch(() => {});
    };
    const onVisibility = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      clearTimeout(saveTimer.current);
      clearTimeout(localTimer.current);
      clearTimeout(syncTimer.current);
      flush();
    };
  }, [sendSave, persistLocal]);

  /* ---------- loading ---------- */
  useEffect(() => {
    let active = true;
    initialized.current = false;
    dirtyRef.current = false;
    setLoaded(false);
    setLoadError("");
    setError("");
    setSaveState("loading");
    const draft = readDraft(batchId);
    const useDraft = !!(draft && draft.dirty && Array.isArray(draft.nodes));

    const apply = (plan, fromDraft) => {
      const nodes = Array.isArray(plan?.nodes) ? plan.nodes : [];
      const sheetNodes = nodes.filter((n) => n?.data?.kind === "spreadsheet");
      legacyRef.current = { nodes: nodes.filter((n) => n?.data?.kind !== "spreadsheet"), edges: Array.isArray(plan?.edges) ? plan.edges : [] };
      const list = sheetNodes.length ? sheetNodes.map(sheetFromNode) : [newSheet("Sheet1")];
      sheetsRef.current = list;
      setSheetsState(list);
      let startId = list[0].id;
      try { const saved = localStorage.getItem(activeKey(batchId)); if (saved && list.some((s) => s.id === saved)) startId = saved; } catch { /* ignore */ }
      activeRef.current = startId;
      setActiveIdState(startId);
      histRef.current = [];
      futRef.current = [];
      setHistState({ undo: 0, redo: 0 });
      selRef.current = { ar: 0, ac: 0, fr: 0, fc: 0 };
      setSelState(selRef.current);
      setEdit(null);
      initialized.current = true;
      setLoaded(true);
      if (fromDraft) markDirty();
      else { setSaveState("saved"); clearDraft(batchId); }
    };

    fetch(`/api/batch-planner?batchId=${encodeURIComponent(batchId)}`, { credentials: "include", cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message || "Could not load this sheet.");
        return payload.data;
      })
      .then((plan) => {
        if (!active) return;
        setLastSaved(plan?.updatedAt || null);
        apply(useDraft ? draft : plan, useDraft);
      })
      .catch((err) => {
        if (!active) return;
        if (useDraft) {
          apply(draft, true);
          setError("Couldn't reach the server – showing the copy saved on this device. It will sync when the server is back.");
        } else {
          setLoadError(err.message || "Could not load this sheet.");
          setSaveState("error");
        }
      });
    return () => { active = false; };
  }, [batchId, reloadKey, markDirty]);

  /* ---------- history + state mutation ---------- */
  const histRef = useRef([]);
  const futRef = useRef([]);
  const syncHist = () => setHistState({ undo: histRef.current.length, redo: futRef.current.length });
  const pushHist = () => {
    histRef.current.push(sheetsRef.current);
    if (histRef.current.length > MAX_HISTORY) histRef.current.shift();
    futRef.current = [];
    syncHist();
  };
  const setActive = (id) => {
    activeRef.current = id;
    setActiveIdState(id);
    try { localStorage.setItem(activeKey(batchId), id); } catch { /* ignore */ }
  };
  const setSheets = (next) => {
    sheetsRef.current = next;
    setSheetsState(next);
    if (!next.some((s) => s.id === activeRef.current) && next.length) setActive(next[0].id);
  };
  const apply = (fn, { hist = true } = {}) => {
    const prev = sheetsRef.current;
    const next = fn(prev);
    if (!next || next === prev) return false;
    if (hist) pushHist();
    setSheets(next);
    markDirty();
    return true;
  };
  const updateActive = (fn, opts) =>
    apply((list) => {
      let changed = false;
      const next = list.map((s) => {
        if (s.id !== activeRef.current) return s;
        const r = fn(s);
        if (r !== s) changed = true;
        return r;
      });
      return changed ? next : list;
    }, opts);

  const undo = () => {
    const prev = histRef.current.pop();
    if (!prev) return;
    futRef.current.push(sheetsRef.current);
    setSheets(prev);
    setEdit(null);
    syncHist();
    markDirty();
  };
  const redo = () => {
    const nx = futRef.current.pop();
    if (!nx) return;
    histRef.current.push(sheetsRef.current);
    setSheets(nx);
    setEdit(null);
    syncHist();
    markDirty();
  };

  const sheet = useMemo(() => sheets.find((s) => s.id === activeId) || sheets[0], [sheets, activeId]);
  const cur = () => sheetsRef.current.find((s) => s.id === activeRef.current) || sheetsRef.current[0];

  const evCache = useRef({ sheets: null, ev: null });
  const getEv = () => {
    if (evCache.current.sheets !== sheetsRef.current) evCache.current = { sheets: sheetsRef.current, ev: createEvaluator(sheetsRef.current) };
    return evCache.current.ev;
  };
  const ev = getEv();

  /* ---------- geometry ---------- */
  const colX = useMemo(() => {
    if (!sheet) return [0, 0];
    const out = [0];
    for (let c = 0; c < sheet.cols; c++) out.push(out[c] + (sheet.colW[c] ?? COL_W));
    return out;
  }, [sheet?.cols, sheet?.colW]); // eslint-disable-line react-hooks/exhaustive-deps
  const rowY = useMemo(() => {
    if (!sheet) return [0, 0];
    const out = [0];
    for (let r = 0; r < sheet.rows; r++) out.push(out[r] + (sheet.rowH[r] ?? ROW_H));
    return out;
  }, [sheet?.rows, sheet?.rowH]); // eslint-disable-line react-hooks/exhaustive-deps
  const geoRef = useRef({});
  geoRef.current = { colX, rowY };

  useEffect(() => {
    const el = bodyRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth > 0 && el.clientHeight > 0) setView((v) => ({ ...v, w: el.clientWidth, h: el.clientHeight }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [loaded]);

  const scrollIntoView = (r, c) => {
    const el = bodyRef.current;
    if (!el) return;
    const { colX: cx, rowY: ry } = geoRef.current;
    const left = cx[c], right = cx[c + 1], top = ry[r], bottom = ry[r + 1];
    const vw = el.clientWidth || view.w, vh = el.clientHeight || view.h;
    if (left < el.scrollLeft) el.scrollLeft = left;
    else if (right > el.scrollLeft + vw) el.scrollLeft = right - vw + 20;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (bottom > el.scrollTop + vh) el.scrollTop = bottom - vh + 20;
    setView((v) => ({ ...v, top: el.scrollTop, left: el.scrollLeft }));
  };

  const focusGrid = () => setTimeout(() => gridRef.current?.focus({ preventScroll: true }), 0);

  /* ---------- selection helpers ---------- */
  const moveTo = (r, c, extend = false) => {
    const s = cur();
    r = clamp(r, 0, MAX_ROWS - 1);
    c = clamp(c, 0, MAX_COLS - 1);
    if (r >= s.rows || c >= s.cols) updateActive((sh) => growTo(sh, r + (r >= sh.rows ? 29 : 0), c), { hist: false });
    const S = selRef.current;
    setSel(extend ? { ...S, fr: r, fc: c } : { ar: r, ac: c, fr: r, fc: c });
    scrollIntoView(r, c);
  };

  const selKeys = () => {
    const s = cur();
    const R = norm(selRef.current);
    const keys = [];
    for (let r = R.r1; r <= Math.min(R.r2, s.rows - 1); r++)
      for (let c = R.c1; c <= Math.min(R.c2, s.cols - 1); c++) {
        keys.push(addr(r, c));
        if (keys.length > 60000) return keys;
      }
    return keys;
  };

  /* ---------- editing ---------- */
  const rawAt = (r, c) => cur()?.cells[addr(r, c)] ?? "";
  const startEdit = (r, c, mode, initial, src = "cell") => {
    const value = initial !== undefined ? initial : String(rawAt(r, c));
    setEdit({ r, c, value, mode, src });
  };
  const commitEdit = (dr = 0, dc = 0, { focus = true } = {}) => {
    const e = editRef.current;
    if (!e) return;
    setEdit(null);
    const a = addr(e.r, e.c);
    const v = closeParens(e.value);
    updateActive((sh) => withCells(sh, { [a]: v }));
    if (dr || dc) moveTo(e.r + dr, e.c + dc);
    else setSel({ ar: e.r, ac: e.c, fr: e.r, fc: e.c });
    if (focus) focusGrid();
  };
  const cancelEdit = () => { setEdit(null); focusGrid(); };

  const isFormulaPoint = (v) => isFormulaText(v) && /[=+\-*/^(,;:&<>]$/.test(v);

  /* ---------- cell operations ---------- */
  const clearSelection = () => {
    const keys = selKeys();
    updateActive((sh) => withCells(sh, Object.fromEntries(keys.map((k) => [k, null]))));
  };
  const clearFormats = () => {
    const keys = selKeys();
    updateActive((sh) => withStyles(sh, keys, () => ({})));
  };
  const toggleStyle = (key) => {
    const s = cur();
    const keys = selKeys();
    const allOn = keys.every((k) => s.styles[k]?.[key]);
    updateActive((sh) => withStyles(sh, keys, (o) => ({ ...o, [key]: !allOn })));
  };
  const setStyleProp = (patch) => {
    const keys = selKeys();
    updateActive((sh) => withStyles(sh, keys, (o) => ({ ...o, ...patch })));
  };
  const changeDecimals = (delta) => {
    const s = cur();
    const S = selRef.current;
    const a = addr(S.ar, S.ac);
    const st = s.styles[a];
    const raw = s.cells[a];
    const v = getEv().get(s, S.ar, S.ac);
    const base = Number.isInteger(st?.dp) ? st.dp : decimalsOf(displayText(v, effectiveStyle(raw, st), raw));
    setStyleProp({ dp: clamp(base + delta, 0, 10) });
  };

  const copyRange = (cut) => {
    const s = cur();
    const R = norm(selRef.current);
    const e = getEv();
    const lines = [];
    const cells = [];
    for (let r = R.r1; r <= Math.min(R.r2, s.rows - 1); r++) {
      const line = [], crow = [];
      for (let c = R.c1; c <= Math.min(R.c2, s.cols - 1); c++) {
        const a = addr(r, c);
        const raw = s.cells[a];
        const st = s.styles[a];
        line.push(raw === undefined ? "" : displayText(e.get(s, r, c), st, raw).replace(/[\t\n\r]/g, " "));
        crow.push({ raw: raw ?? "", st: st || null });
      }
      lines.push(line.join("\t"));
      cells.push(crow);
    }
    const text = lines.join("\n");
    clipRef.current = { text, r1: R.r1, c1: R.c1, cells };
    if (cut) clearSelection();
    return text;
  };

  const doPaste = (text) => {
    if (!text) return;
    const S = selRef.current;
    const R = norm(S);
    const clip = clipRef.current;
    const internal = !!(clip && clip.text === text);
    const grid = internal ? clip.cells : parseTSV(text);
    const h = grid.length, w = grid[0]?.length || 0;
    if (!h || !w) return;
    const fillAll = h === 1 && w === 1 && (R.r2 > R.r1 || R.c2 > R.c1);
    const th = fillAll ? R.r2 - R.r1 + 1 : h;
    const tw = fillAll ? R.c2 - R.c1 + 1 : w;
    const endR = Math.min(MAX_ROWS - 1, R.r1 + th - 1), endC = Math.min(MAX_COLS - 1, R.c1 + tw - 1);
    updateActive((sh) => {
      const patch = {};
      const styles = { ...sh.styles };
      for (let dr = 0; dr <= endR - R.r1; dr++) {
        for (let dc = 0; dc <= endC - R.c1; dc++) {
          const src = grid[dr % h][dc % w];
          const r = R.r1 + dr, c = R.c1 + dc;
          let raw = src.raw;
          if (internal && isFormulaText(raw)) raw = shiftFormula(raw, r - (clip.r1 + (dr % h)), c - (clip.c1 + (dc % w)));
          patch[addr(r, c)] = raw;
          if (internal) { if (src.st) styles[addr(r, c)] = src.st; else delete styles[addr(r, c)]; }
        }
      }
      return withCells(growTo({ ...sh, styles: internal ? styles : sh.styles }, endR, endC), patch);
    });
    setSel({ ar: R.r1, ac: R.c1, fr: endR, fc: endC });
  };

  const fillRange = (R, dir, count) => {
    // dir "down" | "right"; fills `count` cells after the range, taking its content as the pattern
    const s = cur();
    updateActive((sh) => {
      const patch = {};
      const styles = { ...sh.styles };
      const lines = dir === "down" ? R.c2 - R.c1 + 1 : R.r2 - R.r1 + 1;
      const len = dir === "down" ? R.r2 - R.r1 + 1 : R.c2 - R.c1 + 1;
      for (let li = 0; li < lines; li++) {
        const posOf = (k) => (dir === "down" ? { r: R.r1 + k, c: R.c1 + li } : { r: R.r1 + li, c: R.c1 + k });
        const srcRaws = Array.from({ length: len }, (_, k) => { const p = posOf(k); return s.cells[addr(p.r, p.c)]; });
        const present = srcRaws.map((x) => x ?? "");
        const out = fillLine(present, count);
        for (let i = 0; i < count; i++) {
          const dest = posOf(len + i);
          if (dest.r >= MAX_ROWS || dest.c >= MAX_COLS) continue;
          const cyc = out[i].cyc !== undefined ? out[i].cyc : i % len;
          const sp = posOf(cyc);
          let raw = out[i].raw !== undefined ? out[i].raw : present[cyc];
          if (out[i].raw === undefined && isFormulaText(raw)) raw = shiftFormula(raw, dest.r - sp.r, dest.c - sp.c);
          patch[addr(dest.r, dest.c)] = raw;
          const st = s.styles[addr(sp.r, sp.c)];
          if (st) styles[addr(dest.r, dest.c)] = st; else delete styles[addr(dest.r, dest.c)];
        }
      }
      const lastR = dir === "down" ? R.r2 + count : R.r2, lastC = dir === "right" ? R.c2 + count : R.c2;
      return withCells(growTo({ ...sh, styles }, lastR, lastC), patch);
    });
  };

  const fillEdge = (dir) => {
    // Ctrl+D / Ctrl+R: copy first row/col of the selection (or the one above/left) across the selection
    const S = selRef.current;
    const R = norm(S);
    const s = cur();
    const down = dir === "down";
    const single = down ? R.r1 === R.r2 : R.c1 === R.c2;
    const srcIdx = single ? (down ? R.r1 - 1 : R.c1 - 1) : down ? R.r1 : R.c1;
    if (srcIdx < 0) return;
    updateActive((sh) => {
      const patch = {};
      const styles = { ...sh.styles };
      const rA = down ? R.r1 + (single ? 0 : 1) : R.r1, rB = R.r2;
      const cA = down ? R.c1 : R.c1 + (single ? 0 : 1), cB = R.c2;
      for (let r = rA; r <= rB; r++)
        for (let c = cA; c <= cB; c++) {
          const sr = down ? srcIdx : r, sc = down ? c : srcIdx;
          const raw = s.cells[addr(sr, sc)];
          patch[addr(r, c)] = isFormulaText(raw) ? shiftFormula(raw, r - sr, c - sc) : raw ?? null;
          const st = s.styles[addr(sr, sc)];
          if (st) styles[addr(r, c)] = st; else delete styles[addr(r, c)];
        }
      return withCells({ ...sh, styles }, patch);
    });
  };

  const sortSelection = (dir) => {
    const s = cur();
    const S = selRef.current;
    const R = norm(S);
    let { r1, r2, c1, c2 } = R;
    let keyCol = clamp(S.ac, c1, c2);
    if (r1 === r2 && c1 === c2) {
      const ext = usedExtent(s);
      if (ext.r < 1) return;
      r1 = 1; r2 = ext.r; c1 = 0; c2 = Math.max(ext.c, keyCol); keyCol = S.ac;
    }
    const e = getEv();
    const rows = [];
    for (let r = r1; r <= r2; r++) {
      const cells = [], sts = [];
      for (let c = c1; c <= c2; c++) { cells.push(s.cells[addr(r, c)]); sts.push(s.styles[addr(r, c)]); }
      rows.push({ r, cells, sts, key: e.get(s, r, keyCol) });
    }
    const rank = (v) => (v === null || v === "" ? 3 : typeof v === "number" ? 0 : typeof v === "boolean" ? 2 : v instanceof SheetError ? 2 : 1);
    rows.sort((a, b) => {
      const ra = rank(a.key), rb = rank(b.key);
      if (ra === 3 || rb === 3) return ra === rb ? a.r - b.r : ra === 3 ? 1 : -1;
      let d;
      if (ra !== rb) d = ra - rb;
      else if (ra === 0) d = a.key - b.key;
      else d = String(a.key).localeCompare(String(b.key), undefined, { numeric: true, sensitivity: "base" });
      return (dir === "asc" ? d : -d) || a.r - b.r;
    });
    updateActive((sh) => {
      const patch = {};
      const styles = { ...sh.styles };
      rows.forEach((row, i) => {
        const nr = r1 + i;
        row.cells.forEach((raw, j) => {
          const c = c1 + j;
          patch[addr(nr, c)] = isFormulaText(raw) ? shiftFormula(raw, nr - row.r, 0) : raw ?? null;
          if (row.sts[j]) styles[addr(nr, c)] = row.sts[j]; else delete styles[addr(nr, c)];
        });
      });
      return withCells({ ...sh, styles }, patch);
    });
  };

  const autoSum = () => {
    const s = cur();
    const S = selRef.current;
    const R = norm(S);
    const isNum = (r, c) => typeof getEv().get(s, r, c) === "number";
    const patch = {};
    if (R.r1 === R.r2 && R.c1 === R.c2) {
      const { r, c } = { r: R.r1, c: R.c1 };
      let t = r - 1;
      while (t >= 0 && isNum(t, c)) t--;
      if (t < r - 1) patch[addr(r, c)] = `=SUM(${addr(t + 1, c)}:${addr(r - 1, c)})`;
      else {
        let l = c - 1;
        while (l >= 0 && isNum(r, l)) l--;
        if (l < c - 1) patch[addr(r, c)] = `=SUM(${addr(r, l + 1)}:${addr(r, c - 1)})`;
        else patch[addr(r, c)] = "=SUM()";
      }
      updateActive((sh) => withCells(sh, patch));
      if (patch[addr(r, c)] === "=SUM()") startEdit(r, c, "edit", "=SUM(");
    } else {
      for (let c = R.c1; c <= R.c2; c++) patch[addr(R.r2 + 1, c)] = `=SUM(${addr(R.r1, c)}:${addr(R.r2, c)})`;
      updateActive((sh) => withCells(growTo(sh, R.r2 + 1, R.c2), patch));
    }
  };

  const structural = (axis, at, n) => {
    if (n === 0) return;
    apply((list) => {
      const target = list.find((s) => s.id === activeRef.current);
      const moved = moveStructure(target, axis, at, n);
      return adjustForStructure(list.map((s) => (s.id === target.id ? moved : s)), moved, axis, at, n);
    });
    setEdit(null);
  };
  const selSpan = (axis) => {
    const R = norm(selRef.current);
    return axis === "row" ? { at: R.r1, n: R.r2 - R.r1 + 1 } : { at: R.c1, n: R.c2 - R.c1 + 1 };
  };

  /* ---------- sheets (tabs) ---------- */
  const uniqueName = (base, list) => {
    let name = base, i = 2;
    while (list.some((s) => s.name.toLowerCase() === name.toLowerCase())) name = `${base} ${i++}`;
    return name;
  };
  const addSheet = () => {
    const s = newSheet(uniqueName(`Sheet${sheetsRef.current.length + 1}`, sheetsRef.current));
    apply((list) => [...list, s]);
    setActive(s.id);
    setSel({ ar: 0, ac: 0, fr: 0, fc: 0 });
    setEdit(null);
  };
  const switchSheet = (id) => {
    if (id === activeRef.current) return;
    if (editRef.current) commitEdit(0, 0, { focus: false });
    setActive(id);
    setSel({ ar: 0, ac: 0, fr: 0, fc: 0 });
    if (bodyRef.current) { bodyRef.current.scrollTop = 0; bodyRef.current.scrollLeft = 0; }
    setView((v) => ({ ...v, top: 0, left: 0 }));
    focusGrid();
  };
  const renameSheet = (id, name) => {
    name = name.trim().replace(/[[\]:*?/\\]/g, "").slice(0, 31);
    const old = sheetsRef.current.find((s) => s.id === id);
    if (!name || !old || old.name === name) return;
    name = uniqueName(name, sheetsRef.current.filter((s) => s.id !== id));
    apply((list) => renameSheetInFormulas(list.map((s) => (s.id === id ? { ...s, name } : s)), old.name, name));
  };
  const duplicateSheet = (id) => {
    const src = sheetsRef.current.find((s) => s.id === id);
    if (!src) return;
    const copy = { ...JSON.parse(JSON.stringify(src)), id: uid(), name: uniqueName(`${src.name} (copy)`, sheetsRef.current) };
    apply((list) => { const i = list.findIndex((s) => s.id === id); return [...list.slice(0, i + 1), copy, ...list.slice(i + 1)]; });
    setActive(copy.id);
  };
  const deleteSheet = (id) => {
    if (sheetsRef.current.length < 2) return;
    const s = sheetsRef.current.find((x) => x.id === id);
    if (!window.confirm(`Delete sheet "${s?.name}"? You can undo this with Ctrl+Z.`)) return;
    apply((list) => list.filter((x) => x.id !== id));
  };

  /* ---------- keyboard ---------- */
  const onGridKeyDown = (e) => {
    if (editRef.current) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;
    const S = selRef.current;
    const s = cur();
    const dirs = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (dirs[k]) {
      e.preventDefault();
      const [dr, dc] = dirs[k];
      const from = e.shiftKey ? { r: S.fr, c: S.fc } : { r: S.ar, c: S.ac };
      let r = from.r + dr, c = from.c + dc;
      if (mod) ({ r, c } = jumpEdge(s, from.r, from.c, dr, dc));
      moveTo(r, c, e.shiftKey);
      return;
    }
    if (mod) {
      const key = k.toLowerCase();
      if (key === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if (key === "y") { e.preventDefault(); redo(); }
      else if (key === "b") { e.preventDefault(); toggleStyle("b"); }
      else if (key === "i") { e.preventDefault(); toggleStyle("i"); }
      else if (key === "u") { e.preventDefault(); toggleStyle("u"); }
      else if (key === "d") { e.preventDefault(); fillEdge("down"); }
      else if (key === "r") { e.preventDefault(); fillEdge("right"); }
      else if (key === "a") { e.preventDefault(); setSel({ ar: 0, ac: 0, fr: s.rows - 1, fc: s.cols - 1 }); }
      else if (key === "f" || key === "h") { e.preventDefault(); setFindOpen(true); }
      else if (key === "s") { e.preventDefault(); saveNow(); }
      else if (k === "Home") { e.preventDefault(); moveTo(0, 0, e.shiftKey); }
      else if (k === "End") { e.preventDefault(); const x = usedExtent(s); moveTo(Math.max(0, x.r), Math.max(0, x.c), e.shiftKey); }
      else if (k === " ") { e.preventDefault(); const R = norm(S); setSel({ ar: 0, ac: R.c1, fr: s.rows - 1, fc: R.c2 }); }
      return;
    }
    if (k === " " && e.shiftKey) { e.preventDefault(); const R = norm(S); setSel({ ar: R.r1, ac: 0, fr: R.r2, fc: s.cols - 1 }); return; }
    if (e.altKey && k === "=") { e.preventDefault(); autoSum(); return; }
    switch (k) {
      case "Enter": e.preventDefault(); moveTo(S.ar + (e.shiftKey ? -1 : 1), S.ac); return;
      case "Tab": e.preventDefault(); moveTo(S.ar, S.ac + (e.shiftKey ? -1 : 1)); return;
      case "F2": e.preventDefault(); startEdit(S.ar, S.ac, "edit"); return;
      case "Delete": case "Backspace": e.preventDefault(); clearSelection(); return;
      case "Escape": setMenu(null); return;
      case "Home": e.preventDefault(); moveTo(S.ar, 0, e.shiftKey); return;
      case "End": e.preventDefault(); { const x = usedExtent(s); moveTo(S.ar, Math.max(0, x.c), e.shiftKey); } return;
      case "PageDown": case "PageUp": {
        e.preventDefault();
        const rows = Math.max(1, Math.floor((view.h - HDR_H) / ROW_H) - 1) * (k === "PageDown" ? 1 : -1);
        moveTo(S.ar + rows, S.ac, e.shiftKey);
        return;
      }
      default:
    }
    if (k.length === 1 && !e.altKey) { e.preventDefault(); startEdit(S.ar, S.ac, "enter", k); }
  };

  const onEditorKeyDown = (e) => {
    e.stopPropagation();
    const ed = editRef.current;
    if (!ed) return;
    if (e.key === "Enter") { e.preventDefault(); commitEdit(e.shiftKey ? -1 : 1, 0); }
    else if (e.key === "Tab") { e.preventDefault(); commitEdit(0, e.shiftKey ? -1 : 1); }
    else if (e.key === "Escape") { e.preventDefault(); cancelEdit(); }
    else if (ed.mode === "enter" && ed.src === "cell" && !isFormulaText(ed.value)) {
      const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
      if (d) { e.preventDefault(); commitEdit(d[0], d[1]); }
    }
  };

  /* ---------- mouse ---------- */
  const posFromClient = (x, y) => {
    const rect = spacerRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const { colX: cx, rowY: ry } = geoRef.current;
    return {
      r: findIdx(ry, clamp(y - rect.top, 0, ry[ry.length - 1] - 1)),
      c: findIdx(cx, clamp(x - rect.left, 0, cx[cx.length - 1] - 1)),
    };
  };

  const startDrag = (d) => {
    dragRef.current = d;
    window.addEventListener("mousemove", moveWrap.current);
    window.addEventListener("mouseup", upWrap.current);
  };
  const moveWrap = useRef((e) => handlersRef.current.move(e));
  const upWrap = useRef((e) => handlersRef.current.up(e));

  handlersRef.current.move = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const body = bodyRef.current;
    if (d.mode === "cell" || d.mode === "fill") {
      const rect = body.getBoundingClientRect();
      if (e.clientY > rect.bottom) body.scrollTop += 24; else if (e.clientY < rect.top + HDR_H) body.scrollTop -= 24;
      if (e.clientX > rect.right) body.scrollLeft += 40; else if (e.clientX < rect.left + HDR_W) body.scrollLeft -= 40;
      setView((v) => ({ ...v, top: body.scrollTop, left: body.scrollLeft }));
      const p = posFromClient(e.clientX, e.clientY);
      if (!p) return;
      if (d.mode === "cell") {
        const S = selRef.current;
        if (S.fr !== p.r || S.fc !== p.c) setSel({ ...S, fr: p.r, fc: p.c });
      } else setFillPreview(p);
    } else if (d.mode === "col" || d.mode === "row") {
      const p = posFromClient(e.clientX, e.clientY);
      if (!p) return;
      const s = cur();
      const S = selRef.current;
      if (d.mode === "col") setSel({ ...S, fr: s.rows - 1, fc: p.c });
      else setSel({ ...S, fr: p.r, fc: s.cols - 1 });
    } else if (d.mode === "resizeCol") {
      const w = Math.max(28, Math.round(d.start + e.clientX - d.x));
      updateActive((sh) => (sh.colW[d.idx] === w ? sh : { ...sh, colW: { ...sh.colW, [d.idx]: w } }), { hist: false });
    } else if (d.mode === "resizeRow") {
      const h = Math.max(16, Math.round(d.start + e.clientY - d.y));
      updateActive((sh) => (sh.rowH[d.idx] === h ? sh : { ...sh, rowH: { ...sh.rowH, [d.idx]: h } }), { hist: false });
    }
  };
  handlersRef.current.up = (e) => {
    const d = dragRef.current;
    dragRef.current = null;
    window.removeEventListener("mousemove", moveWrap.current);
    window.removeEventListener("mouseup", upWrap.current);
    if (d?.mode === "fill") {
      const p = posFromClient(e.clientX, e.clientY);
      setFillPreview(null);
      if (p) {
        const R = d.range;
        if (p.r > R.r2 && p.r - R.r2 >= p.c - R.c2) {
          fillRange(R, "down", p.r - R.r2);
          setSel({ ar: R.r1, ac: R.c1, fr: p.r, fc: R.c2 });
        } else if (p.c > R.c2) {
          fillRange(R, "right", p.c - R.c2);
          setSel({ ar: R.r1, ac: R.c1, fr: R.r2, fc: p.c });
        }
      }
    }
  };
  useEffect(() => () => {
    window.removeEventListener("mousemove", moveWrap.current);
    window.removeEventListener("mouseup", upWrap.current);
  }, []);

  const onBodyMouseDown = (e) => {
    if (e.button !== 0) return;
    const p = posFromClient(e.clientX, e.clientY);
    if (!p) return;
    setMenu(null);
    const ed = editRef.current;
    if (ed) {
      if (isFormulaPoint(ed.value)) {
        e.preventDefault();
        setEdit({ ...ed, value: ed.value + addr(p.r, p.c) });
        return;
      }
      commitEdit(0, 0, { focus: false });
    }
    e.preventDefault();
    gridRef.current?.focus({ preventScroll: true });
    const S = selRef.current;
    if (e.shiftKey) setSel({ ...S, fr: p.r, fc: p.c });
    else setSel({ ar: p.r, ac: p.c, fr: p.r, fc: p.c });
    startDrag({ mode: "cell" });
  };
  const onBodyDoubleClick = (e) => {
    const p = posFromClient(e.clientX, e.clientY);
    if (!p) return;
    startEdit(p.r, p.c, "edit");
  };
  const onBodyContextMenu = (e) => {
    e.preventDefault();
    const p = posFromClient(e.clientX, e.clientY);
    if (!p) return;
    const R = norm(selRef.current);
    if (p.r < R.r1 || p.r > R.r2 || p.c < R.c1 || p.c > R.c2) setSel({ ar: p.r, ac: p.c, fr: p.r, fc: p.c });
    setMenu({ x: e.clientX, y: e.clientY, kind: "cell" });
  };
  const onColHeaderDown = (e, c) => {
    if (e.button !== 0) return;
    e.preventDefault();
    if (editRef.current) commitEdit(0, 0, { focus: false });
    gridRef.current?.focus({ preventScroll: true });
    const s = cur();
    const S = selRef.current;
    if (e.shiftKey) setSel({ ...S, ar: 0, fr: s.rows - 1, fc: c });
    else setSel({ ar: 0, ac: c, fr: s.rows - 1, fc: c });
    startDrag({ mode: "col" });
  };
  const onRowHeaderDown = (e, r) => {
    if (e.button !== 0) return;
    e.preventDefault();
    if (editRef.current) commitEdit(0, 0, { focus: false });
    gridRef.current?.focus({ preventScroll: true });
    const s = cur();
    const S = selRef.current;
    if (e.shiftKey) setSel({ ...S, ac: 0, fr: r, fc: s.cols - 1 });
    else setSel({ ar: r, ac: 0, fr: r, fc: s.cols - 1 });
    startDrag({ mode: "row" });
  };
  const headerMenu = (e, kind, idx) => {
    e.preventDefault();
    const s = cur();
    const R = norm(selRef.current);
    const inside = kind === "col" ? idx >= R.c1 && idx <= R.c2 && R.r1 === 0 && R.r2 === s.rows - 1 : idx >= R.r1 && idx <= R.r2 && R.c1 === 0 && R.c2 === s.cols - 1;
    if (!inside) setSel(kind === "col" ? { ar: 0, ac: idx, fr: s.rows - 1, fc: idx } : { ar: idx, ac: 0, fr: idx, fc: s.cols - 1 });
    setMenu({ x: e.clientX, y: e.clientY, kind });
  };
  const startResize = (e, mode, idx) => {
    e.preventDefault();
    e.stopPropagation();
    pushHist();
    const s = cur();
    startDrag(mode === "col"
      ? { mode: "resizeCol", idx, x: e.clientX, start: s.colW[idx] ?? COL_W }
      : { mode: "resizeRow", idx, y: e.clientY, start: s.rowH[idx] ?? ROW_H });
  };
  const autoFit = (idx) => {
    const s = cur();
    const e = getEv();
    let max = 40;
    for (let r = 0; r < s.rows; r++) {
      const raw = s.cells[addr(r, idx)];
      if (raw === undefined) continue;
      const t = displayText(e.get(s, r, idx), s.styles[addr(r, idx)], raw);
      max = Math.max(max, t.length * 7.4 + 20);
    }
    updateActive((sh) => ({ ...sh, colW: { ...sh.colW, [idx]: Math.min(500, Math.round(max)) } }));
  };

  /* ---------- clipboard events ---------- */
  const onCopy = (e) => {
    if (editRef.current || e.target.tagName === "INPUT") return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", copyRange(false));
  };
  const onCut = (e) => {
    if (editRef.current || e.target.tagName === "INPUT") return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", copyRange(true));
  };
  const onPaste = (e) => {
    if (editRef.current || e.target.tagName === "INPUT") return;
    e.preventDefault();
    doPaste(e.clipboardData.getData("text/plain"));
  };

  /* ---------- window-level shortcuts + menus ---------- */
  useEffect(() => {
    const onKey = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); saveNow(); }
      if (event.key === "Escape") { setExportOpen(false); setMenu(null); setTabMenu(null); }
    };
    const onDown = (event) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target)) setExportOpen(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onDown); };
  }, [saveNow]);
  useEffect(() => {
    if (!menu && !tabMenu) return;
    const close = () => { setMenu(null); setTabMenu(null); };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [menu, tabMenu]);

  /* ---------- find & replace ---------- */
  const matches = useMemo(() => {
    if (!findOpen || !findQ || !sheet) return [];
    const needle = matchCase ? findQ : findQ.toLowerCase();
    const e = getEv();
    const out = [];
    for (const [a, raw] of Object.entries(sheet.cells)) {
      const p = parseAddr(a);
      if (!p) continue;
      const shown = displayText(e.get(sheet, p.r, p.c), sheet.styles[a], raw);
      const hay1 = matchCase ? String(raw) : String(raw).toLowerCase();
      const hay2 = matchCase ? shown : shown.toLowerCase();
      if (hay1.includes(needle) || hay2.includes(needle)) out.push({ a, r: p.r, c: p.c });
    }
    return out.sort((x, y) => x.r - y.r || x.c - y.c);
  }, [findOpen, findQ, matchCase, sheet]); // eslint-disable-line react-hooks/exhaustive-deps
  const matchSet = useMemo(() => new Map(matches.map((m, i) => [m.a, i === matchIdx ? 2 : 1])), [matches, matchIdx]);
  const goMatch = (dir) => {
    if (!matches.length) return;
    const next = matchIdx < 0 ? (dir > 0 ? 0 : matches.length - 1) : (matchIdx + dir + matches.length) % matches.length;
    setMatchIdx(next);
    const m = matches[next];
    setSel({ ar: m.r, ac: m.c, fr: m.r, fc: m.c });
    scrollIntoView(m.r, m.c);
  };
  const replaceIn = (raw) => {
    const flags = matchCase ? "g" : "gi";
    return String(raw).replace(new RegExp(findQ.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), flags), () => replQ);
  };
  const replaceOne = () => {
    const m = matches[matchIdx < 0 ? 0 : matchIdx];
    if (!m) return;
    const raw = cur().cells[m.a];
    updateActive((sh) => withCells(sh, { [m.a]: replaceIn(raw) }));
  };
  const replaceAll = () => {
    if (!matches.length) return;
    updateActive((sh) => withCells(sh, Object.fromEntries(matches.map((m) => [m.a, replaceIn(sh.cells[m.a])]))));
  };

  /* ---------- import / export ---------- */
  const exportCsv = () => {
    const s = cur();
    const e = getEv();
    const ext = usedExtent(s);
    const lines = [];
    for (let r = 0; r <= ext.r; r++) {
      const row = [];
      for (let c = 0; c <= ext.c; c++) {
        const raw = s.cells[addr(r, c)];
        row.push(raw === undefined ? "" : csvEscape(displayText(e.get(s, r, c), s.styles[addr(r, c)], raw)));
      }
      lines.push(row.join(","));
    }
    downloadBlob(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), `${safeName(s.name)}.csv`);
  };

  const exportXlsx = async () => {
    const XLSX = await import("xlsx");
    const e = getEv();
    const wb = XLSX.utils.book_new();
    const Z = { num: "#,##0.00", int: "#,##0", cur_inr: '"₹"#,##0.00', cur_usd: '"$"#,##0.00', pct: "0.00%", date: "yyyy-mm-dd", text: "@" };
    sheetsRef.current.forEach((s) => {
      const ws = {};
      let maxR = 0, maxC = 0;
      for (const [a, raw] of Object.entries(s.cells)) {
        const p = parseAddr(a);
        if (!p) continue;
        maxR = Math.max(maxR, p.r); maxC = Math.max(maxC, p.c);
        const st = effectiveStyle(raw, s.styles[a]);
        const v = e.get(s, p.r, p.c);
        const cell = {};
        if (v === null) cell.t = "z";
        else if (v instanceof SheetError) { cell.t = "s"; cell.v = v.code; }
        else if (typeof v === "number") { cell.t = "n"; cell.v = v; }
        else if (typeof v === "boolean") { cell.t = "b"; cell.v = v; }
        else { cell.t = "s"; cell.v = v; }
        if (isFormulaText(raw) && raw.length > 1) cell.f = raw.slice(1);
        if (st?.nf && Z[st.nf]) cell.z = Z[st.nf];
        ws[XLSX.utils.encode_cell({ r: p.r, c: p.c })] = cell;
      }
      ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxR, c: maxC } });
      ws["!cols"] = Array.from({ length: maxC + 1 }, (_, c) => ({ wpx: s.colW[c] ?? COL_W }));
      XLSX.utils.book_append_sheet(wb, ws, s.name.replace(/[[\]:*?/\\]/g, "").slice(0, 31) || "Sheet");
    });
    XLSX.writeFile(wb, `${safeName(batchName)}-sheet.xlsx`);
  };

  const runExport = async (type) => {
    setExportOpen(false);
    setBusy(true);
    try {
      if (type === "csv") exportCsv();
      else if (type === "xlsx") await exportXlsx();
      else {
        downloadBlob(new Blob([JSON.stringify({ name: batchName, sheets: sheetsRef.current }, null, 2)], { type: "application/json" }), `${safeName(batchName)}-sheet.json`);
      }
    } catch (err) {
      setError(err.message || "Export failed.");
    } finally {
      setBusy(false);
    }
  };

  const importFile = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const incoming = [];
      if (/\.json$/i.test(file.name)) {
        const data = JSON.parse(await file.text());
        const list = Array.isArray(data.sheets) ? data.sheets : [];
        list.forEach((s, i) => incoming.push(sheetFromNode({ data: { title: s.name, rows: s.rows, cols: s.cols, cells: s.cells, styles: s.styles, colW: s.colW, rowH: s.rowH } }, i)));
      } else {
        const XLSX = await import("xlsx");
        const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellFormula: true });
        wb.SheetNames.forEach((name) => {
          const ws = wb.Sheets[name];
          const sh = newSheet(name);
          if (ws["!ref"]) {
            const rng = XLSX.utils.decode_range(ws["!ref"]);
            for (let r = rng.s.r; r <= Math.min(rng.e.r, MAX_ROWS - 1); r++)
              for (let c = rng.s.c; c <= Math.min(rng.e.c, MAX_COLS - 1); c++) {
                const cell = ws[XLSX.utils.encode_cell({ r, c })];
                if (!cell || (cell.v === undefined && !cell.f)) continue;
                let raw;
                if (cell.f) raw = "=" + cell.f;
                else if (cell.t === "b") raw = cell.v ? "TRUE" : "FALSE";
                else raw = String(cell.v);
                sh.cells[addr(r, c)] = raw;
                if (cell.t === "n" && cell.z) {
                  if (XLSX.SSF.is_date(cell.z)) sh.styles[addr(r, c)] = { nf: "date" };
                  else if (String(cell.z).includes("%")) sh.styles[addr(r, c)] = { nf: "pct" };
                }
              }
            sh.rows = clamp(Math.max(DEFAULT_ROWS, rng.e.r + 20), 1, MAX_ROWS);
            sh.cols = clamp(Math.max(DEFAULT_COLS, rng.e.c + 3), 1, MAX_COLS);
          }
          (ws["!cols"] || []).forEach((col, i) => { if (col?.wpx) sh.colW[i] = Math.round(col.wpx); else if (col?.wch) sh.colW[i] = Math.round(col.wch * 7.5 + 10); });
          incoming.push(sh);
        });
      }
      if (!incoming.length) throw new Error("No sheets found in that file.");
      apply((list) => {
        const out = [...list];
        for (const s of incoming) out.push({ ...s, id: uid(), name: uniqueName(s.name, out) });
        return out;
      });
      const last = sheetsRef.current[sheetsRef.current.length - 1];
      setActive(last.id);
      setSel({ ar: 0, ac: 0, fr: 0, fc: 0 });
      setError("");
    } catch (err) {
      setError(`Import failed: ${err.message || "unreadable file"}`);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  /* ---------- derived display ---------- */
  const R = norm(sel);
  const activeAddr = addr(sel.ar, sel.ac);
  const activeRaw = sheet?.cells[activeAddr] ?? "";
  const activeStyle = sheet?.styles[activeAddr] || {};
  const isRangeSel = R.r1 !== R.r2 || R.c1 !== R.c2;
  const rangeLabel = isRangeSel ? `${addr(R.r1, R.c1)}:${addr(R.r2, R.c2)}` : activeAddr;

  const stats = useMemo(() => {
    if (!sheet || !isRangeSel) return null;
    const cells = (R.r2 - R.r1 + 1) * (R.c2 - R.c1 + 1);
    if (cells > 50000) return null;
    const e = getEv();
    let sum = 0, n = 0, min = Infinity, max = -Infinity, count = 0;
    for (let r = R.r1; r <= Math.min(R.r2, sheet.rows - 1); r++)
      for (let c = R.c1; c <= Math.min(R.c2, sheet.cols - 1); c++) {
        if (sheet.cells[addr(r, c)] === undefined) continue;
        count++;
        const v = e.get(sheet, r, c);
        if (typeof v === "number") { sum += v; n++; min = Math.min(min, v); max = Math.max(max, v); }
      }
    return { count, n, sum, avg: n ? sum / n : 0, min, max };
  }, [sheet, sel]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- render ---------- */
  if (loadError) {
    return (
      <div className="m-6 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        <span>{loadError}</span>
        <button onClick={() => setReloadKey((k) => k + 1)} className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-red-100">Try again</button>
      </div>
    );
  }
  if (!loaded || !sheet) {
    return (
      <div className="flex min-h-[65vh] items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="animate-spin" size={18} /> Loading your sheet…
      </div>
    );
  }

  const saveLabel = { loading: "Loading", saving: "Syncing…", local: "Saved on this device · syncs every 5 min", error: "Sync failed · kept on this device", saved: "Synced to server" }[saveState];
  const totalW = colX[colX.length - 1];
  const totalH = rowY[rowY.length - 1];
  const bw = Math.max(100, view.w), bh = Math.max(100, view.h);
  const c0 = Math.max(0, findIdx(colX, view.left) - 1);
  const c1 = Math.min(sheet.cols - 1, findIdx(colX, view.left + bw) + 1);
  const r0 = Math.max(0, findIdx(rowY, view.top) - 1);
  const r1 = Math.min(sheet.rows - 1, findIdx(rowY, view.top + bh) + 1);
  const colW = (c) => colX[c + 1] - colX[c];
  const fullCol = R.r1 === 0 && R.r2 === sheet.rows - 1;
  const fullRow = R.c1 === 0 && R.c2 === sheet.cols - 1;

  const cellEls = [];
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const a = addr(r, c);
      const raw = sheet.cells[a];
      const st = sheet.styles[a];
      if (raw === undefined && !st) continue;
      let text = "", align = st?.a, v = null;
      if (raw !== undefined) {
        v = ev.get(sheet, r, c);
        text = displayText(v, st, raw);
        if (!align) align = typeof v === "number" ? "right" : typeof v === "boolean" || v instanceof SheetError ? "center" : "left";
      }
      let w = colW(c);
      if (align === "left" && !st?.w && typeof v === "string" && text.length * 7.2 > w) {
        let cc = c + 1;
        while (cc < sheet.cols && cc <= c1 + 6 && sheet.cells[addr(r, cc)] === undefined && w < text.length * 7.4 + 12) { w += colW(cc); cc++; }
      }
      cellEls.push(
        <Cell key={a} left={colX[c]} top={rowY[r]} w={w} h={rowY[r + 1] - rowY[r]} text={text} st={st} align={align || "left"} hl={matchSet.get(a) || 0} />
      );
    }
  }

  const rect = (a) => ({
    left: colX[a.c1], top: rowY[a.r1],
    width: colX[a.c2 + 1] - colX[a.c1], height: rowY[a.r2 + 1] - rowY[a.r1],
  });
  const selRect = rect(R);
  const activeRect = rect({ r1: sel.ar, c1: sel.ac, r2: sel.ar, c2: sel.ac });
  const fillRect = fillPreview && rect({ r1: R.r1, c1: R.c1, r2: Math.max(R.r2, fillPreview.r), c2: Math.max(R.c2, fillPreview.c) });

  const menuItems = menu && (() => {
    const { at, n } = selSpan(menu.kind === "row" ? "row" : "col");
    const rowSpan = selSpan("row"), colSpan = selSpan("col");
    const items = [
      { label: "Cut", run: () => { const t = copyRange(true); navigator.clipboard?.writeText(t).catch(() => {}); } },
      { label: "Copy", run: () => { const t = copyRange(false); navigator.clipboard?.writeText(t).catch(() => {}); } },
      { label: "Paste", run: async () => { try { const t = await navigator.clipboard.readText(); doPaste(t); } catch { setError("Use Ctrl+V to paste (the browser blocked clipboard access)."); } } },
      "-",
    ];
    if (menu.kind !== "col") items.push({ label: `Insert ${rowSpan.n > 1 ? rowSpan.n + " rows" : "row"} above`, run: () => structural("row", rowSpan.at, rowSpan.n) }, { label: `Insert ${rowSpan.n > 1 ? rowSpan.n + " rows" : "row"} below`, run: () => structural("row", rowSpan.at + rowSpan.n, rowSpan.n) });
    if (menu.kind !== "row") items.push({ label: `Insert ${colSpan.n > 1 ? colSpan.n + " columns" : "column"} left`, run: () => structural("col", colSpan.at, colSpan.n) }, { label: `Insert ${colSpan.n > 1 ? colSpan.n + " columns" : "column"} right`, run: () => structural("col", colSpan.at + colSpan.n, colSpan.n) });
    items.push("-");
    if (menu.kind !== "col") items.push({ label: `Delete ${rowSpan.n > 1 ? rowSpan.n + " rows" : "row"}`, run: () => structural("row", rowSpan.at, -rowSpan.n), danger: true });
    if (menu.kind !== "row") items.push({ label: `Delete ${colSpan.n > 1 ? colSpan.n + " columns" : "column"}`, run: () => structural("col", colSpan.at, -colSpan.n), danger: true });
    items.push("-", { label: "Clear contents", run: clearSelection }, { label: "Clear formatting", run: clearFormats }, "-", { label: "Sort A → Z", run: () => sortSelection("asc") }, { label: "Sort Z → A", run: () => sortSelection("desc") });
    void at; void n;
    return items;
  })();

  const btnIcon = 15;
  return (
    <div className="flex h-[calc(100vh-130px)] min-h-[520px] flex-col overflow-hidden bg-white">
      {/* title + save status */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <FileSpreadsheet size={18} className="shrink-0 text-green-700" />
          <h1 className="truncate text-base font-semibold text-slate-900">{batchName || "Batch sheet"}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs text-slate-500" role="status">
            {saveState === "saving" ? <Loader2 size={14} className="animate-spin" /> : saveState === "error" ? <X size={14} className="text-red-500" /> : <Check size={14} className={saveState === "local" ? "text-amber-500" : "text-green-600"} />}
            {saveLabel}
          </div>
          <button onClick={() => saveNow()} className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700">Sync now</button>
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv,.json" className="hidden" onChange={(e) => importFile(e.target.files?.[0])} />
          <button onClick={() => fileRef.current?.click()} disabled={busy} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"><Upload size={14} /> Import</button>
          <div className="relative" ref={exportMenuRef}>
            <button onClick={() => setExportOpen((o) => !o)} disabled={busy} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40">
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Export <ChevronDown size={12} />
            </button>
            {exportOpen && (
              <div className="absolute right-0 z-40 mt-2 w-52 rounded-lg border bg-white p-1 shadow-xl">
                <button onClick={() => runExport("xlsx")} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs hover:bg-slate-50"><FileSpreadsheet size={14} /> Excel (.xlsx, all sheets)</button>
                <button onClick={() => runExport("csv")} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs hover:bg-slate-50"><FileText size={14} /> CSV (this sheet)</button>
                <button onClick={() => runExport("json")} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs hover:bg-slate-50"><FileJson size={14} /> Backup (JSON)</button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-0.5 border-b border-slate-200 bg-slate-50 px-3 py-1">
        <ToolBtn onClick={undo} disabled={!histState.undo} title="Undo (Ctrl+Z)"><Undo2 size={btnIcon} /></ToolBtn>
        <ToolBtn onClick={redo} disabled={!histState.redo} title="Redo (Ctrl+Y)"><Redo2 size={btnIcon} /></ToolBtn>
        <Sep />
        <select
          value={activeStyle.nf || ""}
          onChange={(e) => { setStyleProp({ nf: e.target.value || undefined, dp: undefined }); focusGrid(); }}
          title="Number format"
          aria-label="Number format"
          className="h-8 w-[130px] rounded-md border border-slate-200 bg-white px-1.5 text-xs text-slate-700"
        >
          {NUMBER_FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
        <ToolBtn onClick={() => setStyleProp({ nf: "cur_inr", dp: undefined })} active={activeStyle.nf === "cur_inr"} title="Format as rupees">₹</ToolBtn>
        <ToolBtn onClick={() => setStyleProp({ nf: "pct", dp: undefined })} active={activeStyle.nf === "pct"} title="Format as percent">%</ToolBtn>
        <ToolBtn onClick={() => changeDecimals(-1)} title="Fewer decimals"><span className="text-[11px]">.0←</span></ToolBtn>
        <ToolBtn onClick={() => changeDecimals(1)} title="More decimals"><span className="text-[11px]">.00→</span></ToolBtn>
        <Sep />
        <ToolBtn onClick={() => toggleStyle("b")} active={!!activeStyle.b} title="Bold (Ctrl+B)"><Bold size={btnIcon} /></ToolBtn>
        <ToolBtn onClick={() => toggleStyle("i")} active={!!activeStyle.i} title="Italic (Ctrl+I)"><Italic size={btnIcon} /></ToolBtn>
        <ToolBtn onClick={() => toggleStyle("u")} active={!!activeStyle.u} title="Underline (Ctrl+U)"><Underline size={btnIcon} /></ToolBtn>
        <ColorBtn title="Text colour" icon={<Baseline size={14} />} value={activeStyle.c} onPick={(v) => setStyleProp({ c: v })} />
        <ColorBtn title="Fill colour" icon={<PaintBucket size={14} />} value={activeStyle.f} onPick={(v) => setStyleProp({ f: v })} />
        <ToolBtn onClick={() => toggleStyle("bd")} active={!!activeStyle.bd} title="Borders"><Square size={14} /></ToolBtn>
        <Sep />
        <ToolBtn onClick={() => setStyleProp({ a: "left" })} active={activeStyle.a === "left"} title="Align left"><AlignLeft size={btnIcon} /></ToolBtn>
        <ToolBtn onClick={() => setStyleProp({ a: "center" })} active={activeStyle.a === "center"} title="Align centre"><AlignCenter size={btnIcon} /></ToolBtn>
        <ToolBtn onClick={() => setStyleProp({ a: "right" })} active={activeStyle.a === "right"} title="Align right"><AlignRight size={btnIcon} /></ToolBtn>
        <ToolBtn onClick={() => toggleStyle("w")} active={!!activeStyle.w} title="Wrap text (then drag the row border taller)"><WrapText size={btnIcon} /></ToolBtn>
        <ToolBtn onClick={clearFormats} title="Clear formatting"><Eraser size={btnIcon} /></ToolBtn>
        <Sep />
        <ToolBtn onClick={autoSum} title="AutoSum (Alt+=)"><Sigma size={btnIcon} /></ToolBtn>
        <ToolBtn onClick={() => sortSelection("asc")} title="Sort A → Z by the active column (with one cell selected, row 1 stays as the header)"><ArrowDownAZ size={btnIcon} /></ToolBtn>
        <ToolBtn onClick={() => sortSelection("desc")} title="Sort Z → A"><ArrowUpAZ size={btnIcon} /></ToolBtn>
        <ToolBtn onClick={() => setFindOpen((o) => !o)} active={findOpen} title="Find & replace (Ctrl+F)"><Search size={btnIcon} /></ToolBtn>
      </div>

      {/* find & replace */}
      {findOpen && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-amber-50/60 px-3 py-1.5 text-xs">
          <input autoFocus value={findQ} onChange={(e) => { setFindQ(e.target.value); setMatchIdx(-1); }} onKeyDown={(e) => { if (e.key === "Enter") goMatch(e.shiftKey ? -1 : 1); if (e.key === "Escape") { setFindOpen(false); focusGrid(); } }} placeholder="Find…" className="h-7 w-44 rounded border border-slate-300 bg-white px-2 outline-none focus:border-blue-400" />
          <input value={replQ} onChange={(e) => setReplQ(e.target.value)} placeholder="Replace with…" className="h-7 w-44 rounded border border-slate-300 bg-white px-2 outline-none focus:border-blue-400" />
          <span className="min-w-[56px] text-slate-500">{findQ ? (matches.length ? `${matchIdx < 0 ? 0 : matchIdx + 1} of ${matches.length}` : "No match") : ""}</span>
          <button onClick={() => goMatch(-1)} disabled={!matches.length} className="rounded border bg-white px-2 py-1 hover:bg-slate-100 disabled:opacity-40">Prev</button>
          <button onClick={() => goMatch(1)} disabled={!matches.length} className="rounded border bg-white px-2 py-1 hover:bg-slate-100 disabled:opacity-40">Next</button>
          <button onClick={replaceOne} disabled={!matches.length} className="rounded border bg-white px-2 py-1 hover:bg-slate-100 disabled:opacity-40">Replace</button>
          <button onClick={replaceAll} disabled={!matches.length} className="rounded border bg-white px-2 py-1 hover:bg-slate-100 disabled:opacity-40">Replace all</button>
          <label className="flex items-center gap-1 text-slate-600"><input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} /> Match case</label>
          <button onClick={() => { setFindOpen(false); focusGrid(); }} className="ml-auto text-slate-500 hover:text-slate-800" aria-label="Close find"><X size={14} /></button>
        </div>
      )}

      {/* name box + formula bar */}
      <div className="flex items-center gap-2 border-b border-slate-200 bg-white px-3 py-1">
        <input
          value={nameVal ?? rangeLabel}
          onFocus={(e) => { setNameVal(rangeLabel); e.target.select(); }}
          onChange={(e) => setNameVal(e.target.value)}
          onBlur={() => setNameVal(null)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") {
              const [a, b] = String(nameVal).split(":");
              const p1 = parseAddr(a), p2 = b ? parseAddr(b) : p1;
              if (p1 && p2) {
                if (p1.r < cur().rows + 5000 && p2.r < MAX_ROWS && p1.c < MAX_COLS && p2.c < MAX_COLS) {
                  updateActive((sh) => growTo(sh, Math.max(p1.r, p2.r), Math.max(p1.c, p2.c)), { hist: false });
                  setSel({ ar: p1.r, ac: p1.c, fr: p2.r, fc: p2.c });
                  scrollIntoView(p1.r, p1.c);
                }
              }
              setNameVal(null);
              focusGrid();
            } else if (e.key === "Escape") { setNameVal(null); focusGrid(); }
          }}
          aria-label="Name box"
          className="h-7 w-24 rounded border border-slate-200 bg-white px-2 text-center text-xs font-medium text-slate-700 outline-none focus:border-blue-400"
        />
        <span className="select-none text-sm italic text-slate-400">fx</span>
        <input
          data-editor="bar"
          value={edit ? edit.value : String(activeRaw)}
          onFocus={() => { if (!editRef.current) startEdit(sel.ar, sel.ac, "edit", undefined, "bar"); }}
          onChange={(e) => { const ed = editRef.current; if (ed) setEdit({ ...ed, value: e.target.value }); else setEdit({ r: sel.ar, c: sel.ac, value: e.target.value, mode: "edit", src: "bar" }); }}
          onKeyDown={onEditorKeyDown}
          onBlur={(e) => { const rt = e.relatedTarget; if (rt?.dataset?.editor) return; if (editRef.current?.src === "bar") commitEdit(0, 0, { focus: false }); }}
          placeholder="Type a value or a formula such as =SUM(A1:A5)"
          spellCheck={false}
          aria-label="Formula bar"
          className="h-7 min-w-0 flex-1 rounded border border-slate-200 bg-white px-2 font-mono text-xs text-slate-800 outline-none focus:border-blue-400"
        />
      </div>

      {error && (
        <div className="flex items-center justify-between border-b border-red-100 bg-red-50 px-4 py-2 text-xs text-red-700">
          <span>{error}</span>
          <button onClick={() => setError("")} aria-label="Dismiss"><X size={14} /></button>
        </div>
      )}

      {/* grid */}
      <div
        ref={gridRef}
        tabIndex={0}
        onKeyDown={onGridKeyDown}
        onCopy={onCopy}
        onCut={onCut}
        onPaste={onPaste}
        className="relative min-h-0 flex-1 select-none overflow-hidden bg-white outline-none"
      >
        {/* corner */}
        <div
          className="absolute left-0 top-0 z-30 cursor-pointer border-b border-r border-slate-300 bg-slate-100"
          style={{ width: HDR_W, height: HDR_H }}
          onMouseDown={(e) => { e.preventDefault(); gridRef.current?.focus(); setSel({ ar: 0, ac: 0, fr: sheet.rows - 1, fc: sheet.cols - 1 }); }}
          title="Select all"
        />
        {/* column headers */}
        <div className="absolute right-0 top-0 z-20 overflow-hidden border-b border-slate-300 bg-slate-100" style={{ left: HDR_W, height: HDR_H }}>
          <div className="relative h-full" style={{ width: totalW, transform: `translateX(${-view.left}px)` }}>
            {Array.from({ length: c1 - c0 + 1 }, (_, i) => {
              const c = c0 + i;
              const on = c >= R.c1 && c <= R.c2;
              return (
                <div
                  key={c}
                  onMouseDown={(e) => onColHeaderDown(e, c)}
                  onContextMenu={(e) => headerMenu(e, "col", c)}
                  className={`absolute top-0 flex items-center justify-center border-r border-slate-300 text-xs font-medium ${on ? (fullCol ? "bg-blue-600 text-white" : "bg-blue-100 text-blue-800") : "text-slate-600"}`}
                  style={{ left: colX[c], width: colW(c), height: HDR_H }}
                >
                  {colLabel(c)}
                  <span onMouseDown={(e) => startResize(e, "col", c)} onDoubleClick={() => autoFit(c)} className="absolute right-0 top-0 z-10 h-full w-1.5 cursor-col-resize hover:bg-blue-400" />
                </div>
              );
            })}
          </div>
        </div>
        {/* row headers */}
        <div className="absolute bottom-0 left-0 z-20 overflow-hidden border-r border-slate-300 bg-slate-100" style={{ top: HDR_H, width: HDR_W }}>
          <div className="relative w-full" style={{ height: totalH, transform: `translateY(${-view.top}px)` }}>
            {Array.from({ length: r1 - r0 + 1 }, (_, i) => {
              const r = r0 + i;
              const on = r >= R.r1 && r <= R.r2;
              return (
                <div
                  key={r}
                  onMouseDown={(e) => onRowHeaderDown(e, r)}
                  onContextMenu={(e) => headerMenu(e, "row", r)}
                  className={`absolute left-0 flex items-center justify-center border-b border-slate-300 text-xs font-medium ${on ? (fullRow ? "bg-blue-600 text-white" : "bg-blue-100 text-blue-800") : "text-slate-600"}`}
                  style={{ top: rowY[r], height: rowY[r + 1] - rowY[r], width: HDR_W }}
                >
                  {r + 1}
                  <span onMouseDown={(e) => startResize(e, "row", r)} className="absolute bottom-0 left-0 z-10 h-1.5 w-full cursor-row-resize hover:bg-blue-400" />
                </div>
              );
            })}
          </div>
        </div>

        {/* body */}
        <div
          ref={bodyRef}
          className="absolute bottom-0 right-0 overflow-auto"
          style={{ left: HDR_W, top: HDR_H }}
          onScroll={(e) => { const t = e.currentTarget; setView((v) => (v.top === t.scrollTop && v.left === t.scrollLeft ? v : { ...v, top: t.scrollTop, left: t.scrollLeft })); }}
        >
          <div
            ref={spacerRef}
            className="relative"
            style={{ width: totalW + 60, height: totalH + 40 }}
            onMouseDown={onBodyMouseDown}
            onDoubleClick={onBodyDoubleClick}
            onContextMenu={onBodyContextMenu}
          >
            {/* grid lines */}
            {Array.from({ length: c1 - c0 + 2 }, (_, i) => c0 + i).filter((c) => c <= sheet.cols).map((c) => (
              <div key={`v${c}`} className="pointer-events-none absolute top-0 w-px bg-slate-200" style={{ left: colX[c] - 1, height: totalH }} />
            ))}
            {Array.from({ length: r1 - r0 + 2 }, (_, i) => r0 + i).filter((r) => r <= sheet.rows).map((r) => (
              <div key={`h${r}`} className="pointer-events-none absolute left-0 h-px bg-slate-200" style={{ top: rowY[r] - 1, width: totalW }} />
            ))}

            {cellEls}

            {/* selection */}
            {isRangeSel && <div className="pointer-events-none absolute z-10 bg-blue-500/10 ring-1 ring-blue-500" style={selRect} />}
            <div className="pointer-events-none absolute z-10 border-2 border-blue-600" style={{ left: activeRect.left - 1, top: activeRect.top - 1, width: activeRect.width + 1, height: activeRect.height + 1 }} />
            {fillRect && <div className="pointer-events-none absolute z-10 border border-dashed border-slate-700" style={fillRect} />}
            {!edit && (
              <div
                className="absolute z-20 h-2 w-2 cursor-crosshair border border-white bg-blue-600"
                style={{ left: selRect.left + selRect.width - 5, top: selRect.top + selRect.height - 5 }}
                onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); gridRef.current?.focus(); startDrag({ mode: "fill", range: { ...R } }); }}
              />
            )}

            {/* in-cell editor */}
            {edit && (
              <input
                key={`${edit.r}:${edit.c}`}
                data-editor="cell"
                autoFocus={edit.src === "cell"}
                ref={(el) => { if (el && edit.src === "cell" && document.activeElement !== el) { el.focus(); const n = el.value.length; el.setSelectionRange(n, n); } }}
                value={edit.value}
                onChange={(e) => setEdit({ ...edit, value: e.target.value })}
                onKeyDown={onEditorKeyDown}
                onBlur={(e) => { const rt = e.relatedTarget; if (rt?.dataset?.editor) return; if (editRef.current?.src === "cell") commitEdit(0, 0, { focus: false }); }}
                spellCheck={false}
                className="absolute z-30 border-2 border-blue-600 bg-white px-1.5 text-[13px] text-slate-900 shadow-md outline-none"
                style={{ left: colX[edit.c] - 1, top: rowY[edit.r] - 1, minWidth: colW(edit.c) + 1, width: Math.max(colW(edit.c) + 1, Math.min(420, edit.value.length * 8 + 24)), height: rowY[edit.r + 1] - rowY[edit.r] + 1 }}
              />
            )}
          </div>
        </div>

        {menu && menuItems && (
          <div
            className="fixed z-50 w-56 rounded-lg border border-slate-200 bg-white py-1 text-xs shadow-xl"
            style={{ left: Math.min(menu.x, window.innerWidth - 230), top: Math.min(menu.y, window.innerHeight - 380) }}
            onMouseDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
          >
            {menuItems.map((it, i) =>
              it === "-" ? <div key={i} className="my-1 h-px bg-slate-100" /> : (
                <button key={i} onClick={() => { setMenu(null); it.run(); focusGrid(); }} className={`block w-full px-3 py-1.5 text-left hover:bg-slate-100 ${it.danger ? "text-red-600" : "text-slate-700"}`}>{it.label}</button>
              )
            )}
          </div>
        )}
      </div>

      {/* sheet tabs + status */}
      <div className="flex items-center gap-2 border-t border-slate-200 bg-slate-50 px-2 py-1 text-xs">
        <button type="button" onClick={addSheet} title="Add sheet" className="flex h-7 w-7 items-center justify-center rounded-md text-slate-600 hover:bg-slate-200"><Plus size={15} /></button>
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {sheets.map((s) => (
            renaming === s.id ? (
              <input
                key={s.id}
                autoFocus
                defaultValue={s.name}
                onBlur={(e) => { renameSheet(s.id, e.target.value); setRenaming(null); focusGrid(); }}
                onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setRenaming(null); focusGrid(); } }}
                className="h-7 w-28 rounded border border-blue-400 bg-white px-2 outline-none"
              />
            ) : (
              <button
                key={s.id}
                type="button"
                onClick={() => switchSheet(s.id)}
                onDoubleClick={() => setRenaming(s.id)}
                onContextMenu={(e) => { e.preventDefault(); setTabMenu({ id: s.id, x: e.clientX, y: e.clientY }); }}
                className={`h-7 shrink-0 whitespace-nowrap rounded-md px-3 font-medium ${s.id === sheet.id ? "bg-white text-green-800 shadow-sm ring-1 ring-slate-300" : "text-slate-600 hover:bg-slate-200"}`}
              >
                {s.name}
              </button>
            )
          ))}
        </div>
        <button type="button" onClick={() => updateActive((sh) => growTo(sh, sh.rows + 99, 0))} className="shrink-0 rounded px-2 py-1 text-slate-600 hover:bg-slate-200" title="Add 100 more rows">+ 100 rows</button>
        <button type="button" onClick={() => updateActive((sh) => growTo(sh, 0, sh.cols + 4))} className="shrink-0 rounded px-2 py-1 text-slate-600 hover:bg-slate-200" title="Add 5 more columns">+ 5 cols</button>
        <div className="hidden shrink-0 items-center gap-3 text-slate-600 md:flex">
          {stats && stats.count > 0 && (
            <>
              <span>Count: <b>{stats.count}</b></span>
              {stats.n > 0 && (<>
                <span>Sum: <b>{parseFloat(stats.sum.toPrecision(12)).toLocaleString("en-IN")}</b></span>
                <span>Avg: <b>{parseFloat(stats.avg.toPrecision(8)).toLocaleString("en-IN")}</b></span>
                <span>Min: <b>{stats.min}</b></span>
                <span>Max: <b>{stats.max}</b></span>
              </>)}
            </>
          )}
          <span className="text-slate-400">{lastSaved ? `Last synced ${new Date(lastSaved).toLocaleTimeString()}` : "Not synced yet"}</span>
        </div>
        {tabMenu && (
          <div className="fixed z-50 w-40 rounded-lg border border-slate-200 bg-white py-1 shadow-xl" style={{ left: tabMenu.x, top: tabMenu.y - 120 }} onMouseDown={(e) => e.stopPropagation()}>
            <button onClick={() => { setRenaming(tabMenu.id); setTabMenu(null); }} className="block w-full px-3 py-1.5 text-left hover:bg-slate-100">Rename</button>
            <button onClick={() => { duplicateSheet(tabMenu.id); setTabMenu(null); }} className="block w-full px-3 py-1.5 text-left hover:bg-slate-100">Duplicate</button>
            <button onClick={() => { const id = tabMenu.id; setTabMenu(null); deleteSheet(id); }} disabled={sheets.length < 2} className="block w-full px-3 py-1.5 text-left text-red-600 hover:bg-red-50 disabled:opacity-40">Delete</button>
          </div>
        )}
      </div>
    </div>
  );
}

/* --------------------------- batch selector --------------------------- */

const LAST_BATCH_KEY = "batch-planner:last-batch";

export default function BatchPlanner() {
  const [batches, setBatches] = useState([]);
  const [batchId, setBatchId] = useState("");
  const [loadingBatches, setLoadingBatches] = useState(true);
  const [batchError, setBatchError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/batch-planner/batches", { credentials: "include", cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message || "Could not load batches.");
        return extractBatches(payload);
      })
      .then((items) => {
        if (!active) return;
        setBatches(items);
        let remembered = "";
        try { remembered = localStorage.getItem(LAST_BATCH_KEY) || ""; } catch { /* storage unavailable */ }
        const pick = items.find((batch) => String(batch._id) === remembered) || items[0];
        if (pick) setBatchId(String(pick._id));
      })
      .catch((error) => active && setBatchError(error.message))
      .finally(() => active && setLoadingBatches(false));
    return () => { active = false; };
  }, []);

  const selectBatch = (id) => {
    setBatchId(id);
    try { localStorage.setItem(LAST_BATCH_KEY, id); } catch { /* ignore */ }
  };
  const selectedBatch = batches.find((batch) => String(batch._id) === batchId);

  return (
    <div className="flex min-h-[calc(100vh-64px)] flex-col bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-2.5">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-slate-900">Batch sheet</h1>
          <p className="text-xs text-slate-500">Your private spreadsheet for batch planning</p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="planner-batch" className="text-xs font-medium text-slate-500">Batch</label>
          <select
            id="planner-batch"
            value={batchId}
            onChange={(event) => selectBatch(event.target.value)}
            disabled={loadingBatches || !batches.length}
            className="min-w-[220px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-400 disabled:opacity-50"
          >
            {loadingBatches && <option value="">Loading batches…</option>}
            {!loadingBatches && !batches.length && <option value="">No batches found</option>}
            {batches.map((batch) => <option key={batch._id} value={String(batch._id)}>{batch.name || "Untitled batch"}</option>)}
          </select>
        </div>
      </div>
      {batchError ? (
        <div className="m-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{batchError}</div>
      ) : loadingBatches ? (
        <div className="flex flex-1 items-center justify-center text-sm text-slate-500">Loading batches…</div>
      ) : !batchId ? (
        <div className="flex flex-1 items-center justify-center text-sm text-slate-500">No batches available.</div>
      ) : (
        <SheetWorkspace key={batchId} batchId={batchId} batchName={selectedBatch?.name} />
      )}
    </div>
  );
}