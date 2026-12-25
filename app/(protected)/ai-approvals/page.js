
"use client";

import { useCallback, useEffect, useState } from "react";

export default function AIApprovalsPage() {
  const [approvals, setApprovals] = useState([]);
  const [selectedApproval, setSelectedApproval] = useState(null);

  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [processing, setProcessing] = useState(false);

  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");

  const fetchApprovals = useCallback(async () => {
    try {
      setLoading(true);
      setMessage("");

      const response = await fetch(
        "/api/ai/actions/approvals/pending?page=1&limit=50",
        { cache: "no-store" }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Unable to fetch approvals"
        );
      }

      setApprovals(data.approvals || []);

      // Clear selection if the request is no longer pending.
      setSelectedApproval((current) => {
        if (!current) return null;

        const stillPending = (data.approvals || []).some(
          (item) => item.id === current.id
        );

        return stillPending ? current : null;
      });
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchApprovals();
  }, [fetchApprovals]);

  const openApproval = async (id) => {
    try {
      setDetailLoading(true);
      setMessage("");

      const response = await fetch(
        `/api/ai/actions/approvals/${encodeURIComponent(id)}`,
        { cache: "no-store" }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Unable to load approval details"
        );
      }

      setSelectedApproval(data.approval);
      setReason("");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const decideApproval = async (decision) => {
    if (!selectedApproval || processing) return;

    if (
      decision === "reject" &&
      reason.trim().length > 200
    ) {
      setMessage("Rejection reason cannot exceed 200 characters.");
      return;
    }

    const confirmed = window.confirm(
      decision === "approve"
        ? "Are you sure you want to approve this AI action?"
        : "Are you sure you want to reject this AI action?"
    );

    if (!confirmed) return;

    try {
      setProcessing(true);
      setMessage("");

      const response = await fetch(
        `/api/ai/actions/approvals/${encodeURIComponent(
          selectedApproval.id
        )}/decision`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            decision,
            reason: reason.trim(),
          }),
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Unable to process approval"
        );
      }

      setMessage(data.message);
      setSelectedApproval(null);
      setReason("");

      await fetchApprovals();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setProcessing(false);
    }
  };

  const formatDate = (value) => {
    if (!value) return "—";

    return new Date(value).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  };

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8">
      <div className="mx-auto max-w-6xl">

        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              AI Action Approvals
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              Review and authorize sensitive AI actions.
            </p>
          </div>

          <button
            onClick={fetchApprovals}
            disabled={loading}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        {message && (
          <div
            role="status"
            className="mb-5 rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700"
          >
            {message}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">

          {/* Pending requests */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">
                Pending requests
              </h2>

              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                {approvals.length}
              </span>
            </div>

            {loading ? (
              <p className="text-sm text-slate-500">
                Loading requests...
              </p>
            ) : approvals.length === 0 ? (
              <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">
                No pending approval requests.
              </p>
            ) : (
              <div className="space-y-3">
                {approvals.map((approval) => (
                  <button
                    key={approval.id}
                    onClick={() => openApproval(approval.id)}
                    className={`w-full rounded-lg border p-4 text-left transition ${
                      selectedApproval?.id === approval.id
                        ? "border-purple-500 bg-purple-50"
                        : "border-slate-200 hover:border-slate-400"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800">
                        {approval.toolName}
                      </span>

                      <span className="text-xs text-amber-700">
                        Pending
                      </span>
                    </div>

                    <p className="mt-2 text-xs text-slate-500">
                      Requested by: {approval.requesterRole}
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                      Created: {formatDate(approval.createdAt)}
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                      Expires: {formatDate(approval.expiresAt)}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Approval details */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-3">
            <h2 className="mb-4 font-semibold text-slate-900">
              Action details
            </h2>

            {detailLoading ? (
              <p className="text-sm text-slate-500">
                Loading action details...
              </p>
            ) : !selectedApproval ? (
              <div className="rounded-lg bg-slate-50 p-8 text-center text-sm text-slate-500">
                Select a pending request to review its details.
              </div>
            ) : (
              <div>
                <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">
                      Tool
                    </p>
                    <p className="mt-1 font-semibold text-slate-800">
                      {selectedApproval.toolName}
                    </p>
                  </div>

                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">
                      Requester
                    </p>
                    <p className="mt-1 font-semibold text-slate-800">
                      {selectedApproval.requesterRole}
                    </p>
                  </div>
                </div>

                <h3 className="mb-2 text-sm font-semibold text-slate-800">
                  Proposed action input
                </h3>

                <pre className="max-h-80 overflow-auto rounded-lg bg-slate-950 p-4 text-xs leading-6 text-slate-100">
                  {JSON.stringify(
                    selectedApproval.inputPreview || {},
                    null,
                    2
                  )}
                </pre>

                <div className="mt-5">
                  <label
                    htmlFor="rejection-reason"
                    className="mb-2 block text-sm font-medium text-slate-700"
                  >
                    Rejection reason (optional)
                  </label>

                  <textarea
                    id="rejection-reason"
                    value={reason}
                    onChange={(event) =>
                      setReason(event.target.value)
                    }
                    maxLength={200}
                    rows={3}
                    placeholder="Explain why this action is being rejected..."
                    className="w-full rounded-lg border border-slate-300 p-3 text-sm outline-none focus:border-purple-500"
                  />
                </div>

                <div className="mt-5 flex flex-wrap gap-3">
                  <button
                    onClick={() => decideApproval("approve")}
                    disabled={processing}
                    className="rounded-lg bg-purple-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-purple-800 disabled:opacity-50"
                  >
                    {processing ? "Processing..." : "Approve action"}
                  </button>

                  <button
                    onClick={() => decideApproval("reject")}
                    disabled={processing}
                    className="rounded-lg border border-red-300 bg-white px-5 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    Reject action
                  </button>
                </div>

                <p className="mt-4 text-xs text-slate-500">
                  Approval authorizes the original requester to
                  execute this exact action before expiry. Review
                  the proposed input carefully.
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
