"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronLeft,
  Loader2,
  Megaphone,
  Phone,
  RefreshCw,
  Send,
  Users,
  Video,
  X,
} from "lucide-react";

const FIELD_OPTIONS = [
  ["name", "Name"],
  ["course", "Course"],
  ["phone", "Phone"],
  ["email", "Email"],
  ["status", "Status"],
  ["counsellor", "Counsellor"],
];

/**
 * recipients: [{ id, name, phone, email, course, status, counsellor }]
 * onClose()          - close the modal
 * onDone(data)       - called when every message was accepted (parent clears selection)
 */
export default function BulkWhatsAppModal({ recipients, onClose, onDone }) {
  const [templates, setTemplates] = useState([]);
  const [templateId, setTemplateId] = useState("");
  const [campaignName, setCampaignName] = useState("");
  const [mappings, setMappings] = useState({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState(null);
  const [loadingTemplates, setLoadingTemplates] = useState(true);
  const [templateFetchError, setTemplateFetchError] = useState("");

  // Fetch the latest approved templates from the same API used by YourTemplates.
  // Pagination is followed so approved templates beyond the first page are included.
  const fetchTemplates = useCallback(async () => {
    try {
      setLoadingTemplates(true);
      setTemplateFetchError("");

      const allTemplates = [];
      let currentPage = 1;
      let lastPage = 1;

      do {
        const params = new URLSearchParams({
          page: String(currentPage),
          per_page: "100",
          status: "APPROVED",
        });

        const response = await fetch(`/api/whatsapp/templates?${params.toString()}`, {
          method: "GET",
          cache: "no-store",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
        });

        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(result?.message || "Unable to fetch WhatsApp templates");
        }

        // Supports { data: [...] }, { data: { data: [...] } }, and { templates: [...] }.
        const list = Array.isArray(result?.data)
          ? result.data
          : Array.isArray(result?.data?.data)
            ? result.data.data
            : Array.isArray(result?.templates)
              ? result.templates
              : [];

        allTemplates.push(...list);

        const pagination = result?.pagination || result?.data?.pagination || result?.data || {};
        const reportedLastPage = Number(
          pagination?.last_page ?? pagination?.lastPage ?? 1
        );
        lastPage = Number.isFinite(reportedLastPage) && reportedLastPage > 0
          ? reportedLastPage
          : 1;

        currentPage += 1;
      } while (currentPage <= lastPage && currentPage <= 50);

      const approvedTemplates = allTemplates.filter(
        (template) => String(template.status || "").toUpperCase() === "APPROVED"
      );

      setTemplates(approvedTemplates);
      setTemplateId((currentId) =>
        approvedTemplates.some((template) => String(template.id) === String(currentId))
          ? currentId
          : ""
      );
    } catch (err) {
      console.error("WhatsApp template fetch error:", err);
      setTemplateFetchError(err.message || "Unable to load approved templates");
      setTemplates([]);
      setTemplateId("");
    } finally {
      setLoadingTemplates(false);
    }
  }, []);

  useEffect(() => {
    fetchTemplates();
  }, [fetchTemplates]);

  const template = templates.find((t) => String(t.id) === String(templateId));
  const previewLead = recipients[0];

  const component = (type) =>
    template?.components?.find((c) => String(c.type).toUpperCase() === type);
  const body = component("BODY")?.text || "";
  const header = component("HEADER");
  const footer = component("FOOTER");
  const buttons = component("BUTTONS");

  const variables = [
    ...new Set([...body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => m[1])),
  ].sort((a, b) => Number(a) - Number(b));

  const fieldValue = (r, field) => String(r?.[field] ?? "");

  const variablesFor = (r) => {
    const out = {};
    Object.entries(mappings).forEach(([n, m]) => {
      out[n] = m?.type === "fixed" ? m.value || "" : fieldValue(r, m?.value || "name");
    });
    return out;
  };

  const preview = (r) => {
    const vars = variablesFor(r);
    return body.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => vars[n] || `{{${n}}}`);
  };

  const onTemplateChange = (id) => {
    setTemplateId(id);
    setResults(null);
    setError("");
    const t = templates.find((x) => String(x.id) === String(id));
    const text =
      t?.components?.find((c) => String(c.type).toUpperCase() === "BODY")?.text || "";
    const next = {};
    [...text.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].forEach((m) => {
      next[m[1]] = { type: "field", value: "name" };
    });
    setMappings(next);
  };

  const send = async () => {
    if (!template) return setError("Please select an approved template.");
    if (!recipients.length) return setError("Please select at least one recipient.");

    const payloadRecipients = recipients.map((r) => ({
      name: r.name || "",
      mobile: r.phone || "",
      variables: variablesFor(r),
    }));

    const invalid = payloadRecipients.filter(
      (r) => String(r.mobile).replace(/\D/g, "").length < 10
    );
    if (invalid.length) {
      return setError(
        `${invalid.length} selected recipient(s) have invalid phone numbers. Please correct or deselect them.`
      );
    }

    for (const n of variables) {
      const m = mappings[n];
      if (!m || (m.type === "fixed" && !String(m.value || "").trim())) {
        return setError(`Please configure variable {{${n}}}.`);
      }
    }

    setSending(true);
    setError("");
    setResults(null);
    try {
      const mediaUrl = header?.image_url || header?.example?.header_handle?.[0] || "";
      const response = await fetch("/api/whatsapp/bulk-broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: template.id,
          templateName: template.name,
          campName: campaignName || `CRM Bulk - ${template.name}`,
          recipients: payloadRecipients,
          mediaUrl,
          mediaType: header?.format?.toLowerCase() || "",
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Broadcast failed");
      setResults(data);
      if (data.failedCount > 0) {
        setError(`${data.failedCount} message(s) failed. Review the results below.`);
      } else {
        onDone?.(data);
      }
    } catch (err) {
      setError(err.message || "Unable to send WhatsApp messages.");
    } finally {
      setSending(false);
    }
  };

  const seg = (active) =>
    `rounded px-2.5 py-1 text-xs transition ${
      active ? "bg-white font-medium shadow-sm" : "text-[#787774] hover:text-[#37352F]"
    }`;

  return (
    <div className="fixed inset-0 z-[130] flex items-end justify-center bg-[#37352F]/40 sm:items-center sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-[980px] flex-col overflow-hidden rounded-t-2xl bg-white text-[#37352F] shadow-[0_0_0_1px_rgba(55,53,47,.09),0_16px_48px_rgba(15,15,15,.2)] sm:rounded-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[rgba(55,53,47,.09)] px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#F7F6F3]">
              <Megaphone size={16} />
            </span>
            <div className="min-w-0">
              <h2 className="text-[17px] font-semibold leading-6">Bulk WhatsApp broadcast</h2>
              <p className="text-[13px] text-[#787774]">
                Send an approved template, personalised for each person.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={sending}
            onClick={onClose}
            aria-label="Close"
            className="rounded p-1.5 text-[#787774] hover:bg-[#F7F6F3] disabled:opacity-40"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="grid lg:grid-cols-[minmax(0,1fr)_360px]">
            {/* Left: setup */}
            <div className="space-y-7 px-5 py-6 sm:px-6">
              <section>
                <h3 className="mb-2 text-xs font-medium text-[#787774]">Setup</h3>
                <div className="divide-y divide-[rgba(55,53,47,.09)] rounded-lg border border-[rgba(55,53,47,.09)]">
                  <div className="grid items-center gap-1 px-3 py-2.5 sm:grid-cols-[130px_1fr] sm:gap-3">
                    <span className="flex items-center gap-2 text-[13px] text-[#787774]">
                      <Users size={14} /> Recipients
                    </span>
                    <span className="text-sm">
                      <span className="rounded bg-[#F7F6F3] px-2 py-0.5 font-medium">
                        {recipients.length} selected
                      </span>
                      <span className="ml-2 text-xs text-[#787774]">each gets their own message</span>
                    </span>
                  </div>

                  <label className="grid items-center gap-1 px-3 py-2.5 sm:grid-cols-[130px_1fr] sm:gap-3">
                    <span className="text-[13px] text-[#787774]">Campaign name</span>
                    <input
                      value={campaignName}
                      onChange={(e) => setCampaignName(e.target.value)}
                      placeholder="e.g. Batch reminder"
                      className="w-full rounded bg-transparent px-2 py-1 text-sm outline-none placeholder:text-[#B4B2AD] hover:bg-[#F7F6F3] focus:bg-white focus:ring-2 focus:ring-[#2383E2]/40"
                    />
                  </label>

                  <div className="grid items-center gap-2 px-3 py-2.5 sm:grid-cols-[130px_1fr] sm:gap-3">
                    <span className="text-[13px] text-[#787774]">Template</span>
                    <div className="flex min-w-0 items-center gap-2">
                      <select
                        value={templateId}
                        onChange={(e) => onTemplateChange(e.target.value)}
                        disabled={loadingTemplates}
                        className="min-w-0 flex-1 rounded bg-transparent px-2 py-1.5 text-sm outline-none hover:bg-[#F7F6F3] focus:bg-white focus:ring-2 focus:ring-[#2383E2]/40 disabled:opacity-50"
                      >
                        <option value="">
                          {loadingTemplates ? "Loading approved templates..." : "Choose an approved template"}
                        </option>
                        {templates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} ({t.category || "UTILITY"})
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={fetchTemplates}
                        disabled={loadingTemplates || sending}
                        title="Refresh latest approved templates"
                        className="flex shrink-0 items-center gap-1.5 rounded-md border border-[rgba(55,53,47,.16)] px-2.5 py-2 text-xs font-medium text-[#37352F] hover:bg-[#F7F6F3] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <RefreshCw size={13} className={loadingTemplates ? "animate-spin" : ""} />
                        <span className="hidden sm:inline">Refresh</span>
                      </button>
                    </div>
                  </div>
                </div>

                {templateFetchError && (
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-md bg-[#FDEBEC] px-3 py-2 text-xs text-[#9F2F2D]">
                    <span>{templateFetchError}</span>
                    <button type="button" onClick={fetchTemplates} className="shrink-0 font-semibold underline">
                      Try again
                    </button>
                  </div>
                )}

                {!loadingTemplates && !templateFetchError && templates.length === 0 && (
                  <p className="mt-2 flex items-start gap-1.5 text-xs text-[#E03E3E]">
                    <AlertCircle size={13} className="mt-0.5 shrink-0" />
                    No approved templates found. If a template was recently approved, click Refresh to fetch the latest list.
                  </p>
                )}
              </section>

              {template && (
                <section>
                  <h3 className="mb-2 text-xs font-medium text-[#787774]">Variables</h3>
                  {variables.length === 0 ? (
                    <div className="rounded-lg bg-[#F7F6F3] px-3 py-3 text-[13px] text-[#787774]">
                      This template has no body variables. Nothing to map.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {variables.map((n) => {
                        const m = mappings[n] || { type: "field", value: "name" };
                        return (
                          <div key={n} className="rounded-lg border border-[rgba(55,53,47,.09)] p-3">
                            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                              <code className="rounded bg-[#F7F6F3] px-1.5 py-0.5 text-[13px] text-[#EB5757]">{`{{${n}}}`}</code>
                              <div className="flex rounded-md bg-[#F1F0EE] p-0.5">
                                <button type="button" className={seg(m.type === "field")}
                                  onClick={() => setMappings((p) => ({ ...p, [n]: { type: "field", value: "name" } }))}>
                                  Field
                                </button>
                                <button type="button" className={seg(m.type === "fixed")}
                                  onClick={() => setMappings((p) => ({ ...p, [n]: { type: "fixed", value: "" } }))}>
                                  Fixed value
                                </button>
                              </div>
                            </div>
                            {m.type === "field" ? (
                              <select
                                value={m.value}
                                onChange={(e) => setMappings((p) => ({ ...p, [n]: { type: "field", value: e.target.value } }))}
                                className="w-full rounded-md border border-[rgba(55,53,47,.16)] bg-white px-2.5 py-2 text-sm outline-none focus:ring-2 focus:ring-[#2383E2]/40"
                              >
                                {FIELD_OPTIONS.map(([v, l]) => (
                                  <option key={v} value={v}>{l}</option>
                                ))}
                              </select>
                            ) : (
                              <input
                                value={m.value}
                                onChange={(e) => setMappings((p) => ({ ...p, [n]: { type: "fixed", value: e.target.value } }))}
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

              {error && (
                <div className="flex items-start gap-2 rounded-lg bg-[#FDEBEC] px-3 py-2.5 text-[13px] text-[#9F2F2D]">
                  <AlertCircle size={15} className="mt-0.5 shrink-0" />
                  {error}
                </div>
              )}

              {results && (
                <section>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-xs font-medium text-[#787774]">Results</h3>
                    <div className="flex gap-2 text-xs">
                      <span className="rounded bg-[#EDF3EC] px-2 py-0.5 text-[#1C3829]">{results.successCount} accepted</span>
                      <span className="rounded bg-[#FDEBEC] px-2 py-0.5 text-[#5D1715]">{results.failedCount} failed</span>
                    </div>
                  </div>
                  <div className="max-h-44 divide-y divide-[rgba(55,53,47,.09)] overflow-y-auto rounded-lg border border-[rgba(55,53,47,.09)]">
                    {results.results?.map((item, i) => (
                      <div key={`${item.mobile}-${i}`} className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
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

            {/* Right: phone preview */}
            <aside className="border-t border-[rgba(55,53,47,.09)] bg-[#F7F6F3] px-5 py-6 lg:border-l lg:border-t-0">
              <div className="lg:sticky lg:top-6">
                <h3 className="mb-3 text-xs font-medium text-[#787774]">Preview</h3>
                <div className="mx-auto w-full max-w-[280px] rounded-[34px] bg-[#1F1F1F] p-2 shadow-[0_12px_32px_rgba(15,15,15,.18)]">
                  <div className="flex h-[510px] flex-col overflow-hidden rounded-[27px] bg-[#EFEAE2]">
                    <div className="bg-[#F0F2F5]">
                      <div className="flex items-center justify-between px-5 pt-2.5 text-[10px] font-semibold">
                        <span>9:41</span>
                        <span className="h-4 w-16 rounded-full bg-[#1F1F1F]" aria-hidden="true" />
                        <span>100%</span>
                      </div>
                      <div className="flex items-center gap-2 px-2.5 pb-2.5 pt-2">
                        <ChevronLeft size={18} className="text-[#54656F]" />
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#DFE5E7] text-[11px] font-semibold text-[#54656F]">
                          {String(previewLead?.name || previewLead?.phone || "?").trim().charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0 flex-1 leading-tight">
                          <p className="truncate text-xs font-semibold">{previewLead?.name || "Recipient"}</p>
                          <p className="text-[10px] text-[#667781]">online</p>
                        </div>
                        <Video size={15} className="text-[#54656F]" />
                        <Phone size={14} className="text-[#54656F]" />
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto px-3 py-3">
                      {template ? (
                        <div className="max-w-[92%]">
                          <div className="rounded-lg rounded-tl-none bg-white px-2.5 py-2 text-[12.5px] leading-[1.45] shadow-[0_1px_0.5px_rgba(11,20,26,.13)]">
                            {header?.format && String(header.format).toUpperCase() === "TEXT" && (
                              <p className="mb-1 font-semibold">{header.text}</p>
                            )}
                            <p className="whitespace-pre-wrap text-[#111B21]">{preview(previewLead)}</p>
                            {footer?.text && <p className="mt-1.5 text-[11px] text-[#667781]">{footer.text}</p>}
                            <p className="mt-1 text-right text-[10px] text-[#667781]">9:41</p>
                          </div>
                          {buttons?.buttons?.map((b, i) => (
                            <div key={i} className="mt-1 rounded-lg bg-white py-2 text-center text-[12px] font-medium text-[#027EB5] shadow-[0_1px_0.5px_rgba(11,20,26,.13)]">
                              {b.text}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="flex h-full items-center justify-center px-6 text-center text-xs text-[#667781]">
                          Choose a template to see how it looks on the phone.
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 bg-[#F0F2F5] px-3 py-2">
                      <div className="h-7 flex-1 rounded-full bg-white" />
                      <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#00A884]">
                        <Send className="h-3 w-3 text-white" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-[rgba(55,53,47,.09)] bg-white px-5 py-3 sm:px-6">
          <p className="hidden text-xs text-[#787774] sm:block">
            {recipients.length} {recipients.length === 1 ? "recipient" : "recipients"} selected
          </p>
          <div className="flex w-full justify-end gap-2 sm:w-auto">
            <button type="button" disabled={sending} onClick={onClose}
              className="rounded-md px-3.5 py-2 text-sm hover:bg-[#F7F6F3] disabled:opacity-40">
              {results ? "Close" : "Cancel"}
            </button>
            <button
              type="button"
              disabled={sending || !template || !recipients.length}
              onClick={send}
              className="flex flex-1 items-center justify-center gap-2 rounded-md bg-[#37352F] px-4 py-2 text-sm font-medium text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none"
            >
              {sending && <Loader2 size={15} className="animate-spin" />}
              {sending ? "Sending..." : `Send to ${recipients.length}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}