"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

const COUNSELLORS_API = "/api/cousellors";
const TARGETS_API = "/api/admin/monthly-targets";

/* Notion palette */
const INK = "#37352f";
const MUTED = "rgba(55,53,47,0.65)";
const FAINT = "rgba(55,53,47,0.4)";
const LINE = "rgba(55,53,47,0.09)";
const HOVER = "rgba(55,53,47,0.04)";



function getCurrentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function formatCurrency(amount) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

function formatMonth(month) {
  if (!month) return "";
  const [year, m] = month.split("-");
  return new Date(Number(year), Number(m) - 1).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
}

function getInitials(name = "") {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
}

/* Notion-style soft avatar colours, picked by name so they stay stable */
const AVATAR_COLORS = [
  { bg: "#e7f3f8", fg: "#28456c" },
  { bg: "#fbf3db", fg: "#402c1b" },
  { bg: "#ddedea", fg: "#1c3829" },
  { bg: "#f6e9f9", fg: "#492f64" },
  { bg: "#fbe4e4", fg: "#5d1715" },
  { bg: "#faebdd", fg: "#49290e" },
];

function avatarColor(name = "") {
  let hash = 0;
  for (const ch of name) hash = (hash + ch.charCodeAt(0)) % AVATAR_COLORS.length;
  return AVATAR_COLORS[hash];
}

export default function MonthlyTargetsPage() {
  const [month, setMonth] = useState(getCurrentMonth());
  const [counsellors, setCounsellors] = useState([]);
  const [targets, setTargets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState("");
  const [amounts, setAmounts] = useState({});
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState(null);

  const [deleting, setDeleting] = useState(null);

  const showMessage = (type, text) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 3500);
  };

  // Fetch counsellors and monthly targets
  const fetchData = useCallback(async () => {
    setLoading(true);

    try {
      const [counsellorResponse, targetResponse] = await Promise.all([
        fetch(COUNSELLORS_API),
        fetch(`${TARGETS_API}?month=${month}`),
      ]);

      const counsellorResult = await counsellorResponse.json();
      const targetResult = await targetResponse.json();

      if (!counsellorResponse.ok || !counsellorResult.success) {
        throw new Error(
          counsellorResult.message || "Failed to fetch counsellors"
        );
      }

      if (!targetResponse.ok || !targetResult.success) {
        throw new Error(targetResult.message || "Failed to fetch targets");
      }

      setCounsellors(counsellorResult.data || []);
      setTargets(targetResult.data || []);
    } catch (error) {
      console.error(error);
      showMessage("error", error.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Map targets against counsellors
  const counsellorRows = useMemo(() => {
    return counsellors.map((counsellor) => {
      const target = targets.find((item) => item.counsellorId === counsellor.id);

      return {
        ...counsellor,
        targetId: target?.id || null,
        amount: target?.amount || 0,
        hasTarget: !!target,
      };
    });
  }, [counsellors, targets]);

  // Search counsellors
  const filteredRows = useMemo(() => {
    return counsellorRows.filter((counsellor) =>
      counsellor.name?.toLowerCase().includes(search.toLowerCase())
    );
  }, [counsellorRows, search]);

  // Dashboard stats
  const stats = useMemo(() => {
    const assigned = counsellorRows.filter((item) => item.hasTarget);

    return {
      totalCounsellors: counsellorRows.length,
      assigned: assigned.length,
      pending: counsellorRows.length - assigned.length,
      totalTarget: assigned.reduce((sum, item) => sum + item.amount, 0),
    };
  }, [counsellorRows]);

  // Save target
  const handleSave = async (counsellor) => {
    const amount = Number(amounts[counsellor.id]);

    if (!amount || amount <= 0 || !Number.isFinite(amount)) {
      showMessage("error", "Please enter a valid target amount");
      return;
    }

    setSaving(true);

    try {
      const isEditing = !!counsellor.targetId;

      const response = await fetch(TARGETS_API, {
        method: isEditing ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(
          isEditing
            ? {
                id: counsellor.targetId,
                amount,
              }
            : {
                counsellorId: counsellor.id,
                amount,
                month,
              }
        ),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to save target");
      }

      setAmounts((prev) => {
        const updated = { ...prev };
        delete updated[counsellor.id];
        return updated;
      });

      setEditing(null);

      showMessage(
        "success",
        isEditing ? "Target updated successfully" : "Target assigned successfully"
      );

      await fetchData();
    } catch (error) {
      showMessage("error", error.message);
    } finally {
      setSaving(false);
    }
  };

  // Delete target
  const handleDelete = async (targetId) => {
    if (!window.confirm("Are you sure you want to delete this target?")) {
      return;
    }

    setDeleting(targetId);

    try {
      const response = await fetch(`${TARGETS_API}?id=${targetId}`, {
        method: "DELETE",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to delete target");
      }

      showMessage("success", "Target deleted successfully");
      await fetchData();
    } catch (error) {
      showMessage("error", error.message);
    } finally {
      setDeleting(null);
    }
  };

  const startEditing = (counsellor) => {
    setEditing(counsellor.id);

    setAmounts((prev) => ({
      ...prev,
      [counsellor.id]: counsellor.hasTarget ? String(counsellor.amount) : "",
    }));
  };

  const cancelEditing = (id) => {
    setEditing(null);

    setAmounts((prev) => {
      const updated = { ...prev };
      delete updated[id];
      return updated;
    });
  };

  const onAmountKeyDown = (e, counsellor) => {
    if (e.key === "Enter") handleSave(counsellor);
    if (e.key === "Escape") cancelEditing(counsellor.id);
  };

  return (
    <main
      className="min-h-screen bg-white"
    >
      {/* Top breadcrumb bar */}
      <div
        className="sticky top-0 z-10 flex h-11 items-center gap-1.5 bg-white/90 px-4 text-sm backdrop-blur sm:px-6"
        style={{ color: MUTED }}
      >
        <span className="rounded px-1.5 py-0.5 hover:bg-[rgba(55,53,47,0.06)]">
          Management
        </span>
        <span style={{ color: FAINT }}>/</span>
        <span
          className="flex items-center gap-1.5 rounded px-1.5 py-0.5 hover:bg-[rgba(55,53,47,0.06)]"
          style={{ color: INK }}
        >
          Monthly Targets
        </span>
      </div>

      <div className="px-6 pb-24 pt-0 sm:px-12">

        <h1 className="mt-4 text-[28px] font-bold leading-tight tracking-tight">
          Counsellor Targets
        </h1>
        <p className="mt-1 text-[15px]" style={{ color: MUTED }}>
          Manage and track monthly targets for your counsellors.
        </p>

        {/* Page properties */}
        <div className="mt-6 space-y-0.5 text-sm">
          <Property icon="📅" label="Month">
            <input
              type="month"
              value={month}
              onChange={(e) => {
                setMonth(e.target.value);
                setEditing(null);
                setAmounts({});
              }}
              className="cursor-pointer rounded bg-transparent px-1.5 py-0.5 outline-none hover:bg-[rgba(55,53,47,0.06)] focus:bg-[rgba(55,53,47,0.06)]"
              style={{ color: INK }}
            />
          </Property>

          <Property icon="👥" label="Counsellors">
            <span className="px-1.5">{stats.totalCounsellors}</span>
          </Property>

          <Property icon="✅" label="Assigned">
            <Tag tone="green">{stats.assigned}</Tag>
          </Property>

          <Property icon="⏳" label="Pending">
            <Tag tone="gray">{stats.pending}</Tag>
          </Property>

          <Property icon="💰" label="Total target">
            <span className="px-1.5 font-medium tabular-nums">
              {formatCurrency(stats.totalTarget)}
            </span>
            <span className="text-xs" style={{ color: FAINT }}>
              {formatMonth(month)}
            </span>
          </Property>
        </div>

        <hr className="mt-6" style={{ borderColor: LINE }} />

        {/* Database view header */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[15px]">▦</span>
            <h2 className="text-base font-semibold">All counsellors</h2>
            <span
              className="rounded px-1.5 text-xs"
              style={{ background: HOVER, color: MUTED }}
            >
              {counsellors.length}
            </span>
          </div>

          <div
            className="flex w-full items-center gap-2 rounded px-2 py-1 sm:w-[240px]"
            style={{ background: HOVER }}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke={FAINT}
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-4-4" />
            </svg>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search..."
              className="w-full bg-transparent text-sm outline-none placeholder:text-[rgba(55,53,47,0.4)]"
            />
          </div>
        </div>

        {/* Table */}
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr style={{ borderTop: `1px solid ${LINE}`, borderBottom: `1px solid ${LINE}` }}>
                <Th>Aa&nbsp; Counsellor</Th>
                <Th>₹&nbsp; Target amount</Th>
                <Th>◉&nbsp; Status</Th>
                <Th right>&nbsp;</Th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="4" className="py-16 text-center">
                    <div
                      className="mx-auto h-5 w-5 animate-spin rounded-full border-2"
                      style={{ borderColor: LINE, borderTopColor: INK }}
                    />
                    <p className="mt-3 text-sm" style={{ color: FAINT }}>
                      Loading counsellors...
                    </p>
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan="4" className="py-16 text-center">
                    <p className="text-sm font-medium" style={{ color: MUTED }}>
                      No counsellors found
                    </p>
                    <p className="mt-1 text-xs" style={{ color: FAINT }}>
                      Try changing your search.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredRows.map((counsellor) => {
                  const isEditing = editing === counsellor.id;
                  const color = avatarColor(counsellor.name);

                  return (
                    <tr
                      key={counsellor.id}
                      className="group transition-colors hover:bg-[rgba(55,53,47,0.03)]"
                      style={{ borderBottom: `1px solid ${LINE}` }}
                    >
                      {/* Counsellor */}
                      <td className="px-2 py-2">
                        <div className="flex items-center gap-2.5">
                          <div
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[10px] font-semibold"
                            style={{ background: color.bg, color: color.fg }}
                          >
                            {getInitials(counsellor.name)}
                          </div>
                          <span className="font-medium">{counsellor.name}</span>
                        </div>
                      </td>

                      {/* Target */}
                      <td className="px-2 py-2">
                        {isEditing ? (
                          <div
                            className="inline-flex items-center gap-1 rounded px-2 py-1"
                            style={{
                              background: "white",
                              boxShadow:
                                "0 0 0 2px rgba(35,131,226,0.57)",
                            }}
                          >
                            <span style={{ color: FAINT }}>₹</span>
                            <input
                              type="number"
                              min="1"
                              value={amounts[counsellor.id] ?? ""}
                              onChange={(e) =>
                                setAmounts((prev) => ({
                                  ...prev,
                                  [counsellor.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => onAmountKeyDown(e, counsellor)}
                              placeholder="Enter amount"
                              autoFocus
                              className="w-32 bg-transparent text-sm outline-none placeholder:text-[rgba(55,53,47,0.35)]"
                            />
                          </div>
                        ) : counsellor.hasTarget ? (
                          <span className="tabular-nums">
                            {formatCurrency(counsellor.amount)}
                          </span>
                        ) : (
                          <span style={{ color: FAINT }}>Empty</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-2 py-2">
                        {counsellor.hasTarget ? (
                          <Tag tone="green">Assigned</Tag>
                        ) : (
                          <Tag tone="gray">Pending</Tag>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="px-2 py-2">
                        <div className="flex items-center justify-end gap-1">
                          {isEditing ? (
                            <>
                              <button
                                onClick={() => handleSave(counsellor)}
                                disabled={saving}
                                className="rounded px-2.5 py-1 text-xs font-medium text-white transition hover:brightness-95 disabled:opacity-50"
                                style={{ background: "#2383e2" }}
                              >
                                {saving ? "Saving..." : "Save"}
                              </button>

                              <button
                                onClick={() => cancelEditing(counsellor.id)}
                                disabled={saving}
                                className="rounded px-2.5 py-1 text-xs transition hover:bg-[rgba(55,53,47,0.08)]"
                                style={{ color: MUTED }}
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <div className="flex items-center gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                              <button
                                onClick={() => startEditing(counsellor)}
                                className="rounded px-2 py-1 text-xs transition hover:bg-[rgba(55,53,47,0.08)]"
                                style={{ color: MUTED }}
                              >
                                {counsellor.hasTarget ? "Edit" : "+ Assign target"}
                              </button>

                              {counsellor.hasTarget && (
                                <button
                                  onClick={() => handleDelete(counsellor.targetId)}
                                  disabled={deleting === counsellor.targetId}
                                  title="Delete target"
                                  className="rounded px-2 py-1 text-xs transition hover:bg-[rgba(235,87,87,0.12)] hover:text-[#eb5757] disabled:opacity-50"
                                  style={{ color: FAINT }}
                                >
                                  {deleting === counsellor.targetId ? "..." : "Delete"}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Calculation row, like Notion's table footer */}
        {!loading && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-2 py-2 text-xs"
            style={{ color: FAINT }}
          >
            <span>
              Showing {filteredRows.length} of {counsellors.length} counsellors
            </span>
            <span>
              SUM{" "}
              <span className="font-medium tabular-nums" style={{ color: MUTED }}>
                {formatCurrency(stats.totalTarget)}
              </span>
            </span>
          </div>
        )}

        {/* Callout block */}
        <div
          className="mt-8 flex items-start gap-3 rounded px-4 py-3 text-sm"
          style={{ background: "rgba(241,241,239,0.8)" }}
        >
          <span className="text-lg leading-snug">💡</span>
          <p className="leading-relaxed">
            Targets are maintained separately for each month. Changing the
            month will display that month&apos;s assigned targets.
          </p>
        </div>
      </div>

      {/* Toast */}
      {message && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 px-4">
          <div
            className="flex items-center gap-2 rounded-md bg-white px-4 py-2.5 text-sm"
            style={{
              boxShadow:
                "rgba(15,15,15,0.05) 0 0 0 1px, rgba(15,15,15,0.1) 0 3px 6px, rgba(15,15,15,0.2) 0 9px 24px",
              color: INK,
            }}
          >
            <span>{message.type === "success" ? "✅" : "⚠️"}</span>
            {message.text}
          </div>
        </div>
      )}
    </main>
  );
}

/* A row in the page-properties block */
function Property({ icon, label, children }) {
  return (
    <div className="flex min-h-[30px] items-center">
      <div
        className="flex w-[150px] shrink-0 items-center gap-2 px-1.5"
        style={{ color: MUTED }}
      >
        <span className="text-[13px]">{icon}</span>
        {label}
      </div>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

/* Notion-style select tag */
function Tag({ tone = "gray", children }) {
  const tones = {
    green: { bg: "#dbeddb", fg: "#1c3829" },
    gray: { bg: "rgba(227,226,224,0.5)", fg: "#32302c" },
  };
  const t = tones[tone];

  return (
    <span
      className="inline-flex items-center rounded px-1.5 py-px text-[13px] leading-5"
      style={{ background: t.bg, color: t.fg }}
    >
      {children}
    </span>
  );
}

function Th({ children, right }) {
  return (
    <th
      className={`px-2 py-1.5 text-xs font-normal ${right ? "text-right" : ""}`}
      style={{ color: MUTED }}
    >
      {children}
    </th>
  );
}