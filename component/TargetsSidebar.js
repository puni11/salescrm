"use client";
import React, { useState, useRef, useEffect, useMemo } from "react";
import { RefreshCw, ChevronDown, Target, GripVertical, RotateCcw } from "lucide-react";

const STATUS_META = {
  achieved: { label: "Achieved", pill: "bg-[#DBEDDB] text-[#1C3829]" },
  pending: { label: "In progress", pill: "bg-[#FDECC8] text-[#402C1B]" },
  default: { label: "No target", pill: "bg-[#E3E2E0] text-[#787774]" },
};

// Saved drag-and-drop order (array of counsellorIds)
const ORDER_KEY = "targets-counsellor-order-v1";

// Default order: these three come first (matched on the start of the name), in this order
const PRIORITY = ["deepanshu", "urvashi", "pallavi"];
const priorityRank = (name = "") => {
  const n = name.trim().toLowerCase();
  const i = PRIORITY.findIndex((p) => n.startsWith(p));
  return i === -1 ? PRIORITY.length : i;
};

const initials = (name = "") =>
  name.split(" ").filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

export default function TargetsPanel({ month, setMonth, report, loading, onRefresh, formatINR }) {
  const [open, setOpen] = useState(false);
  const [savedOrder, setSavedOrder] = useState([]);
  const [dragId, setDragId] = useState(null);
  const [overId, setOverId] = useState(null);
  const ref = useRef(null);
  const summary = report?.summary;
  const rows = report?.data || [];

  useEffect(() => {
    const close = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  // Load the saved order once (in an effect so server and client render the same first paint)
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

  // Default order: Deepanshu, Urvashi, Pallavi first, then everyone else as returned by the API
  const defaultRows = useMemo(
    () =>
      rows
        .map((row, index) => ({ row, index }))
        .sort(
          (a, b) =>
            priorityRank(a.row.counsellorName) - priorityRank(b.row.counsellorName) ||
            a.index - b.index
        )
        .map((item) => item.row),
    [rows]
  );

  // A saved order wins. Counsellors not in it yet (new ones) go to the end in default order.
  const orderedRows = useMemo(() => {
    if (!savedOrder.length) return defaultRows;
    const position = new Map(savedOrder.map((id, i) => [id, i]));
    const known = defaultRows
      .filter((r) => position.has(String(r.counsellorId)))
      .sort((a, b) => position.get(String(a.counsellorId)) - position.get(String(b.counsellorId)));
    const unknown = defaultRows.filter((r) => !position.has(String(r.counsellorId)));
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

  return (
    <div
      ref={ref}
      className="relative w-full shrink-0 rounded-md border border-[#E9E9E7] bg-white px-3 py-2 text-[#37352F] xl:w-[340px]"
    >
      {/* Top row */}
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
            className="h-6 rounded-[4px] border border-[#E3E2E0] bg-white px-1.5 text-xs text-[#37352F] outline-none focus:border-[#2383E2]"
          />
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh targets"
            className="inline-flex h-6 w-6 items-center justify-center rounded-[4px] text-[#787774] hover:bg-[#F7F6F3] disabled:opacity-50"
          >
            <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {loading && !report ? (
        <p className="py-3 text-xs text-[#787774]">Loading…</p>
      ) : !summary ? (
        <p className="py-3 text-xs text-[#787774]">No data for this month.</p>
      ) : (
        <>
          {/* Amount + percentage */}
          <div className="mt-1 flex items-end justify-between">
            <p className="text-xl font-semibold leading-6 tabular-nums">
              {formatINR(summary.totalAchievement)}
              <span className="ml-1 text-xs font-normal text-[#787774]">
                / {formatINR(summary.totalTarget)}
              </span>
            </p>
            <p className="text-sm font-semibold tabular-nums">{summary.overallPercentage}%</p>
          </div>

          {/* Progress */}
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-[#F1F1EF]">
            <div
              className="h-full rounded-full bg-[#37352F] transition-all duration-500"
              style={{ width: `${Math.min(summary.overallPercentage, 100)}%` }}
            />
          </div>

          {/* Counts + toggle */}
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#787774]">
            <span className="tabular-nums">
              <b className="font-semibold text-[#448361]">{summary.achievedCounsellors}</b> achieved ·{" "}
              <b className="font-semibold text-[#CB912F]">{summary.pendingCounsellors}</b> pending ·{" "}
              <b className="font-semibold">{summary.targetNotAssigned}</b> none
            </span>
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              className="inline-flex items-center gap-0.5 rounded px-1 hover:bg-[#F7F6F3]"
            >
              Counsellors
              <ChevronDown size={12} className={`transition-transform ${open ? "rotate-180" : ""}`} />
            </button>
          </div>

          {/* Dropdown list */}
          {open && (
            <div className="absolute right-0 top-full z-40 mt-1 w-full overflow-hidden rounded-md border border-[#E9E9E7] bg-white shadow-lg">
              <div className="flex items-center justify-between border-b border-[#E9E9E7] px-3 py-1.5 text-[10px] text-[#787774]">
                <span>Drag to reorder</span>
                <button
                  type="button"
                  onClick={() => persistOrder([])}
                  disabled={savedOrder.length === 0}
                  className="inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-[#F7F6F3] disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  <RotateCcw size={10} />
                  Reset order
                </button>
              </div>

              <ul className="max-h-[260px] overflow-y-auto py-1">
                {orderedRows.map((item) => {
                  const id = String(item.counsellorId);
                  const meta = STATUS_META[item.status] || STATUS_META.default;
                  const progress = Math.min(item.percentage || 0, 100);
                  const isDragging = dragId === id;
                  const isOver = overId === id && dragId && dragId !== id;
                  const toIdx = idsInView.indexOf(id);
                  // Drop line shows where the dragged row will land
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
                      className={`flex cursor-grab items-center gap-1.5 px-2 py-1.5 transition-colors hover:bg-[#F7F6F3] active:cursor-grabbing ${
                        isDragging ? "opacity-40" : ""
                      } ${dropLine}`}
                    >
                      <GripVertical size={14} className="shrink-0 text-[#C7C6C3]" aria-hidden="true" />
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[#F1F1EF] text-[10px] font-semibold">
                        {initials(item.counsellorName)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-medium">{item.counsellorName}</span>
                          <span className={`shrink-0 rounded-[3px] px-1 py-px text-[10px] ${meta.pill}`}>
                            {meta.label}
                          </span>
                        </div>
                        {item.targetAssigned ? (
                          <>
                            <div className="mt-1 h-[3px] overflow-hidden rounded-full bg-[#F1F1EF]">
                              <div
                                className={`h-full rounded-full ${item.targetAchieved ? "bg-[#448361]" : "bg-[#37352F]"}`}
                                style={{ width: `${progress}%` }}
                              />
                            </div>
                            <div className="mt-0.5 flex justify-between text-[10px] text-[#787774] tabular-nums">
                              <span>{formatINR(item.achievement)} / {formatINR(item.target)}</span>
                              <span>{item.percentage}%</span>
                            </div>
                          </>
                        ) : (
                          <p className="text-[10px] text-[#787774]">{formatINR(item.achievement)} · no target</p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}