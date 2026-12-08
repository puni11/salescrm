"use client";

import React, {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useMemo,
} from "react";
import { createPortal } from "react-dom";
import {
  RefreshCw,
  ChevronDown,
  Target,
  GripVertical,
  RotateCcw,
} from "lucide-react";

const STATUS_META = {
  achieved: { label: "Achieved", pill: "bg-[#DBEDDB] text-[#1C3829]" },
  pending: { label: "In progress", pill: "bg-[#FDECC8] text-[#402C1B]" },
  default: { label: "No target", pill: "bg-[#E3E2E0] text-[#787774]" },
};

const ORDER_KEY = "targets-counsellor-order-v1";
const PRIORITY = ["deepanshu", "urvashi", "pallavi"];

const priorityRank = (name = "") => {
  const n = name.trim().toLowerCase();
  const i = PRIORITY.findIndex((p) => n.startsWith(p));
  return i === -1 ? PRIORITY.length : i;
};

const initials = (name = "") =>
  name
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

const getProgress = (value) => Math.min(Math.max(Number(value) || 0, 0), 100);

export default function TargetsPanel({
  month,
  setMonth,
  report,
  loading,
  onRefresh,
  formatINR,
  role,
  currentCounsellorId,
}) {
  const [open, setOpen] = useState(false);
  const [savedOrder, setSavedOrder] = useState([]);
  const [dragId, setDragId] = useState(null);
  const [overId, setOverId] = useState(null);
  const [pos, setPos] = useState(null);

  const ref = useRef(null); // panel
  const popRef = useRef(null); // dropdown (rendered in a portal)

  const isTrainer = String(role || "").toLowerCase() === "counsellor";

  const summary = report?.summary;
  const rows = report?.data || [];

  const myTarget = useMemo(() => {
    if (!currentCounsellorId) return null;
    return rows.find(
      (item) => String(item.counsellorId) === String(currentCounsellorId)
    );
  }, [rows, currentCounsellorId]);

  // Close dropdown when clicking outside the panel and the dropdown
  useEffect(() => {
    const close = (e) => {
      if (ref.current?.contains(e.target)) return;
      if (popRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  // Position the dropdown (fixed, in a portal) so it floats above everything
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const rect = ref.current?.getBoundingClientRect();
      if (!rect) return;
      setPos({
        top: rect.bottom + 4,
        left: rect.left,
        width: Math.max(rect.width, 280),
      });
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open]);

  // Load saved counsellor order
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(ORDER_KEY) || "[]");
      if (Array.isArray(saved)) setSavedOrder(saved.map(String));
    } catch (error) {
      console.error("Unable to load counsellor order:", error);
    }
  }, []);

  const persistOrder = (ids) => {
    setSavedOrder(ids);
    try {
      if (ids.length) localStorage.setItem(ORDER_KEY, JSON.stringify(ids));
      else localStorage.removeItem(ORDER_KEY);
    } catch (error) {
      console.error("Unable to save counsellor order:", error);
    }
  };

  const defaultRows = useMemo(
    () =>
      rows
        .map((row, index) => ({ row, index }))
        .sort(
          (a, b) =>
            priorityRank(a.row.counsellorName) -
              priorityRank(b.row.counsellorName) || a.index - b.index
        )
        .map((item) => item.row),
    [rows]
  );

  const orderedRows = useMemo(() => {
    if (!savedOrder.length) return defaultRows;
    const position = new Map(savedOrder.map((id, i) => [id, i]));
    const known = defaultRows
      .filter((r) => position.has(String(r.counsellorId)))
      .sort(
        (a, b) =>
          position.get(String(a.counsellorId)) -
          position.get(String(b.counsellorId))
      );
    const unknown = defaultRows.filter(
      (r) => !position.has(String(r.counsellorId))
    );
    return [...known, ...unknown];
  }, [defaultRows, savedOrder]);

  const handleDrop = (targetId) => {
    if (!dragId || dragId === targetId) return;
    const ids = orderedRows.map((r) => String(r.counsellorId));
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(targetId);
    if (from === -1 || to === -1) return;
    ids.splice(from, 1);
    ids.splice(to, 0, dragId);
    persistOrder(ids);
  };

  const endDrag = () => {
    setDragId(null);
    setOverId(null);
  };

  const idsInView = orderedRows.map((r) => String(r.counsellorId));
  const fromIdx = dragId ? idsInView.indexOf(dragId) : -1;

  const teamRows = orderedRows.filter(
    (item) => String(item.counsellorId) !== String(currentCounsellorId)
  );

  /* ---------- trainer: own target (compact) ---------- */
  const renderMyTarget = () => {
    if (!myTarget) {
      return (
        <p className="mt-1.5 rounded bg-[#F7F7F5] px-2 py-1.5 text-xs text-[#787774]">
          Your target has not been assigned for this month.
        </p>
      );
    }

    const progress = getProgress(myTarget.percentage);
    const meta = myTarget.targetAchieved
      ? STATUS_META.achieved
      : myTarget.targetAssigned
      ? STATUS_META.pending
      : STATUS_META.default;

    if (!myTarget.targetAssigned) {
      return (
        <p className="mt-1.5 rounded bg-[#F7F7F5] px-2 py-1.5 text-xs text-[#787774]">
          No target has been assigned to you.
        </p>
      );
    }

    return (
      <div className="mt-1.5 rounded bg-[#F7F7F5] px-2 py-1.5">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-sm font-semibold leading-5 tabular-nums">
            {formatINR(myTarget.achievement)}
            <span className="ml-1 text-[11px] font-normal text-[#787774]">
              / {formatINR(myTarget.target)}
            </span>
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            <span
              className={`rounded-[3px] px-1 py-px text-[10px] ${meta.pill}`}
            >
              {meta.label}
            </span>
            <span className="text-sm font-semibold tabular-nums">
              {Number(myTarget.percentage || 0)}%
            </span>
          </div>
        </div>

        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#E3E2E0]">
          <div
            className="h-full rounded-full bg-[#2383E2] transition-all duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>

        <p className="mt-1 text-[11px] text-[#787774]">
          Remaining: {formatINR(myTarget.remaining)}
        </p>
      </div>
    );
  };

  /* ---------- dropdown content ---------- */
  const renderTrainerList = () => (
    <ul className="max-h-[inherit] overflow-y-auto py-0.5">
      {teamRows.map((item) => (
        <li
          key={item.counsellorId}
          className="border-b border-[#F1F1EF] px-2.5 py-1.5 last:border-b-0"
        >
          <div className="flex items-center gap-2">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#F1F1EF] text-[9px] font-semibold">
              {initials(item.counsellorName)}
            </span>
            <span className="min-w-0 flex-1 truncate text-xs font-medium">
              {item.counsellorName}
            </span>
            <span className="text-xs font-semibold tabular-nums text-[#787774]">
              {Number(item.percentage || 0)}%
            </span>
          </div>
          <div className="mt-1 h-[3px] overflow-hidden rounded-full bg-[#F1F1EF]">
            <div
              className="h-full rounded-full bg-[#4DAB9A] transition-all duration-500"
              style={{ width: `${getProgress(item.percentage)}%` }}
            />
          </div>
        </li>
      ))}
      {teamRows.length === 0 && (
        <li className="p-3 text-xs text-[#787774]">
          No other counsellors found.
        </li>
      )}
    </ul>
  );

  const renderAdminList = () => (
    <>
      <div className="flex items-center justify-between border-b border-[#E9E9E7] px-2.5 py-1 text-[10px] text-[#787774]">
        <span>Drag to reorder</span>
        <button
          type="button"
          onClick={() => persistOrder([])}
          disabled={savedOrder.length === 0}
          className="inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-[#F7F6F3] disabled:opacity-40"
        >
          <RotateCcw size={10} />
          Reset order
        </button>
      </div>

      <ul className="max-h-[280px] overflow-y-auto py-0.5">
        {orderedRows.map((item) => {
          const id = String(item.counsellorId);
          const meta = STATUS_META[item.status] || STATUS_META.default;
          const progress = getProgress(item.percentage);
          const isDragging = dragId === id;
          const isOver = overId === id && dragId && dragId !== id;
          const toIdx = idsInView.indexOf(id);
          const dropLine = isOver
            ? fromIdx < toIdx
              ? "shadow-[inset_0_-2px_0_#2383E2]"
              : "shadow-[inset_0_2px_0_#2383E2]"
            : "";

          return (
            <li
              key={id}
              draggable
              onDragStart={(e) => {
                setDragId(id);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", id);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (overId !== id) setOverId(id);
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDrop(id);
                endDrag();
              }}
              onDragEnd={endDrag}
              className={`flex cursor-grab items-center gap-1.5 px-2 py-1 transition-colors hover:bg-[#F7F6F3] active:cursor-grabbing ${
                isDragging ? "opacity-40" : ""
              } ${dropLine}`}
            >
              <GripVertical
                size={13}
                className="shrink-0 text-[#C7C6C3]"
                aria-hidden="true"
              />
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#F1F1EF] text-[9px] font-semibold">
                {initials(item.counsellorName)}
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-medium">
                    {item.counsellorName}
                  </span>
                  <span
                    className={`shrink-0 rounded-[3px] px-1 py-px text-[10px] ${meta.pill}`}
                  >
                    {meta.label}
                  </span>
                </div>

                {item.targetAssigned ? (
                  <>
                    <div className="mt-0.5 h-[3px] overflow-hidden rounded-full bg-[#F1F1EF]">
                      <div
                        className={`h-full rounded-full ${
                          item.targetAchieved ? "bg-[#448361]" : "bg-[#37352F]"
                        }`}
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] leading-4 text-[#787774] tabular-nums">
                      <span>
                        {formatINR(item.achievement)} / {formatINR(item.target)}
                      </span>
                      <span>{item.percentage}%</span>
                    </div>
                  </>
                ) : (
                  <p className="text-[10px] leading-4 text-[#787774]">
                    {formatINR(item.achievement)} · no target
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );

  // Floating dropdown: fixed + portal + very high z-index => above everything
  const dropdown =
    open && pos && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={popRef}
            style={{
              position: "fixed",
              top: pos.top,
              left: pos.left,
              width: pos.width,
              maxHeight: Math.max(160, window.innerHeight - pos.top - 12),
              zIndex: 9999,
            }}
            className="overflow-hidden rounded-md border border-[#E9E9E7] bg-white text-[#37352F] shadow-[0_8px_24px_rgba(15,15,15,0.18)]"
          >
            {isTrainer ? renderTrainerList() : renderAdminList()}
          </div>,
          document.body
        )
      : null;

  const toggleBtn = (label) => (
    <button
      type="button"
      onClick={() => setOpen((o) => !o)}
      aria-expanded={open}
      className="inline-flex items-center gap-0.5 rounded px-1 text-[11px] text-[#787774] hover:bg-[#F7F6F3]"
    >
      {label}
      <ChevronDown
        size={12}
        className={`transition-transform ${open ? "rotate-180" : ""}`}
      />
    </button>
  );

  return (
    <div
      ref={ref}
      className="relative w-full shrink-0 rounded-md border border-[#E9E9E7] bg-white px-2.5 py-1.5 text-[#37352F] xl:w-[320px]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs text-[#787774]">
          <Target size={13} className="text-[#9B9A97]" />
          Targets
        </span>

        <div className="flex items-center gap-1">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="h-5 rounded-[4px] border border-[#E3E2E0] bg-white px-1 text-[11px] text-[#37352F] outline-none focus:border-[#2383E2]"
          />
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh targets"
            className="inline-flex h-5 w-5 items-center justify-center rounded-[4px] text-[#787774] hover:bg-[#F7F6F3] disabled:opacity-50"
          >
            <RefreshCw size={11} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {loading && !report ? (
        <p className="py-2 text-xs text-[#787774]">Loading…</p>
      ) : !summary ? (
        <p className="py-2 text-xs text-[#787774]">No data for this month.</p>
      ) : isTrainer ? (
        <>
          {renderMyTarget()}

          <div className="mt-1.5 flex items-center justify-between">
            <p className="text-[11px] font-semibold text-[#37352F]">
              Team progress
            </p>
            {toggleBtn("View counsellors")}
          </div>
        </>
      ) : (
        <>
          {/* Total + percentage */}
          <div className="mt-0.5 flex items-baseline justify-between">
            <p className="text-base font-semibold leading-5 tabular-nums">
              {formatINR(summary.totalAchievement)}
              <span className="ml-1 text-[11px] font-normal text-[#787774]">
                / {formatINR(summary.totalTarget)}
              </span>
            </p>
            <p className="text-sm font-semibold tabular-nums">
              {summary.overallPercentage}%
            </p>
          </div>

          <div className="mt-1 h-1 overflow-hidden rounded-full bg-[#F1F1EF]">
            <div
              className="h-full rounded-full bg-[#37352F] transition-all duration-500"
              style={{ width: `${getProgress(summary.overallPercentage)}%` }}
            />
          </div>

          {/* Counts + toggle */}
          <div className="mt-1 flex items-center justify-between text-[11px] text-[#787774]">
            <span className="tabular-nums">
              <b className="font-semibold text-[#448361]">
                {summary.achievedCounsellors}
              </b>{" "}
              achieved ·{" "}
              <b className="font-semibold text-[#CB912F]">
                {summary.pendingCounsellors}
              </b>{" "}
              pending ·{" "}
              <b className="font-semibold">{summary.targetNotAssigned}</b> none
            </span>
            {toggleBtn("Counsellors")}
          </div>
        </>
      )}

      {dropdown}
    </div>
  );
}