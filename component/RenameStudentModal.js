
"use client";

import React from "react";
import { X, Check, Loader2 } from "lucide-react";

export default function RenameStudentModal({
  isOpen,
  student,
  name,
  setName,
  onClose,
  onSubmit,
  loading = false,
}) {
  if (!isOpen || !student) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) {
          onClose();
        }
      }}
    >
      <div
        className="w-full max-w-[440px] overflow-hidden rounded-[8px] bg-white"
        style={{
          boxShadow:
            "rgba(15,15,15,0.05) 0 0 0 1px, rgba(15,15,15,0.1) 0 5px 10px, rgba(15,15,15,0.2) 0 15px 40px",
        }}
      >
        <form onSubmit={onSubmit}>
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[#E9E9E7] px-4 py-3">
            <div>
              <h2 className="text-base font-semibold text-[#37352F]">
                Rename Student
              </h2>
              <p className="mt-0.5 text-xs text-[#9B9A97]">
                Update the student's registered name.
              </p>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              aria-label="Close"
              className="rounded-[4px] p-1.5 text-[#787774] hover:bg-[#F1F1EF] disabled:opacity-50"
            >
              <X size={16} />
            </button>
          </div>

          {/* Body */}
          <div className="space-y-4 px-4 py-5">
            <div className="rounded-[5px] bg-[#F7F6F3] px-3 py-2.5">
              <p className="text-xs text-[#9B9A97]">
                Current student name
              </p>
              <p className="mt-1 text-sm font-medium text-[#37352F]">
                {student.name || "Unnamed student"}
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-[#37352F]">
                New student name
              </label>

              <input
                autoFocus
                required
                type="text"
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter new student name"
                disabled={loading}
                className="h-10 w-full rounded-[5px] border border-[#E3E2E0] px-3 text-sm outline-none transition focus:border-[#2383E2] focus:ring-2 focus:ring-[#2383E2]/20 disabled:bg-[#F7F6F3]"
              />
            </div>
          </div>

          {/* Footer */}
          <div className="flex justify-end gap-2 border-t border-[#E9E9E7] px-4 py-3">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="h-8 rounded-[5px] border border-[#E3E2E0] px-3 text-sm hover:bg-[#F7F6F3] disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={loading || !name.trim()}
              className="inline-flex h-8 items-center gap-2 rounded-[5px] bg-[#2383E2] px-3.5 text-sm font-medium text-white hover:bg-[#0077D4] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Updating...
                </>
              ) : (
                <>
                  <Check size={14} />
                  Save Name
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
