
"use client";

import { useState } from "react";
import { CircleDot, X, Loader2 } from "lucide-react";

const BULK_STATUS_TAGS = {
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
  ],
  Hot: [
    "Interested",
    "Walk in",
    "Next Batch",
    "Waiting for approval",
  ],
  Callback: [],
  Invalid: ["Not relevant", "Invalid No"],
  "Looking For a job": [],
};

const BULK_STATUS_OPTIONS = Object.keys(BULK_STATUS_TAGS);

export default function BulkStatusTag({
  selectedLeadIds = [],
  onUpdated,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [status, setStatus] = useState("");
  const [tag, setTag] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const closeModal = () => {
    if (loading) return;

    setIsOpen(false);
    setStatus("");
    setTag("");
    setError("");
  };

  const handleSubmit = async () => {
    if (!selectedLeadIds.length) {
      setError("Please select at least one lead.");
      return;
    }

    if (!status) {
      setError("Please select a status.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/contact/bulk-status-tag", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          leadIds: selectedLeadIds,
          status,
          tag,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Bulk update failed.");
      }

      setIsOpen(false);
      setStatus("");
      setTag("");

      if (onUpdated) {
        await onUpdated(data);
      }
    } catch (err) {
      setError(err.message || "Unable to update leads.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Toolbar button */}
      <button
        type="button"
        disabled={!selectedLeadIds.length}
        onClick={() => {
          setStatus("");
          setTag("");
          setError("");
          setIsOpen(true);
        }}
        className="flex h-8 items-center gap-2 rounded-md border border-[#E3E2E0] bg-white px-3 text-sm font-medium text-[#37352F] hover:bg-[#F7F7F5] disabled:opacity-50"
      >
        <CircleDot size={15} />
        Update Status & Tag
      </button>

      {/* Modal */}
      {isOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div className="w-full max-w-[440px] rounded-lg bg-white p-6 shadow-xl">

            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xl font-semibold text-[#37352F]">
                Bulk Update Status & Tag
              </h2>

              <button
                type="button"
                disabled={loading}
                onClick={closeModal}
                className="rounded p-1 hover:bg-gray-100 disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            <p className="mb-5 text-sm text-[#787774]">
              This will update {selectedLeadIds.length} selected leads.
            </p>

            {/* Status */}
            <div className="mb-4">
              <label className="mb-2 block text-sm font-medium text-[#37352F]">
                Status
              </label>

              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setTag("");
                  setError("");
                }}
                disabled={loading}
                className="w-full rounded-md border border-[#E3E2E0] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#2383E2]"
              >
                <option value="">Select status</option>

                {BULK_STATUS_OPTIONS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>

            {/* Related tag */}
            <div className="mb-4">
              <label className="mb-2 block text-sm font-medium text-[#37352F]">
                Related Tag
              </label>

              <select
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                disabled={!status || loading}
                className="w-full rounded-md border border-[#E3E2E0] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#2383E2] disabled:bg-gray-100"
              >
                <option value="">No Tag</option>

                {(BULK_STATUS_TAGS[status] || []).map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>

            {error && (
              <div className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={closeModal}
                className="rounded-md border border-[#E3E2E0] px-4 py-2 text-sm hover:bg-gray-50"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={loading || !status}
                onClick={handleSubmit}
                className="flex items-center gap-2 rounded-md bg-[#2383E2] px-4 py-2 text-sm font-medium text-white hover:bg-[#0077D4] disabled:opacity-50"
              >
                {loading && (
                  <Loader2 size={15} className="animate-spin" />
                )}

                {loading ? "Updating..." : "Update Leads"}
              </button>
            </div>

          </div>
        </div>
      )}
    </>
  );
}
