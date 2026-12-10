"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const API = "/api/admin/certifications";

const STATUS_META = {
  active: { label: "Active", pill: "bg-[#DBEDDB] text-[#1C3829]", dot: "bg-[#6C9B7D]" },
  inactive: { label: "Inactive", pill: "bg-[#FFE2DD] text-[#5D1715]", dot: "bg-[#E16F64]" },
  draft: { label: "Draft", pill: "bg-[#E3E2E0] text-[#32302C]", dot: "bg-[#91918E]" },
};

const TABS = [
  { key: "", label: "All", countKey: "all" },
  { key: "active", label: "Active", countKey: "active" },
  { key: "inactive", label: "Inactive", countKey: "inactive" },
  { key: "draft", label: "Draft", countKey: "draft" },
];

const SORTS = [
  { value: "createdAt:desc", label: "Newest first" },
  { value: "createdAt:asc", label: "Oldest first" },
  { value: "name:asc", label: "Name A–Z" },
  { value: "name:desc", label: "Name Z–A" },
  { value: "landingPrice:asc", label: "Landing price, low to high" },
  { value: "landingPrice:desc", label: "Landing price, high to low" },
  { value: "mrp:desc", label: "MRP, high to low" },
];

const inr = (n) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(n ?? 0);

const margin = (lp, mrp) => (mrp > 0 ? Math.round(((mrp - lp) / mrp) * 100) : 0);

function useDebounced(value, delay = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

// ---------------- page ----------------

export default function CertificationsPage() {
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({ all: 0, active: 0, inactive: 0, draft: 0 });
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [sort, setSort] = useState("createdAt:desc");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [showPriceFilter, setShowPriceFilter] = useState(false);

  const [modal, setModal] = useState(null); // null | { mode: "add" } | { mode: "edit", item }
  const [toDelete, setToDelete] = useState(null);
  const [toast, setToast] = useState("");

  const debouncedSearch = useDebounced(search);
  const debouncedMin = useDebounced(minPrice);
  const debouncedMax = useDebounced(maxPrice);

  // Reset to page 1 whenever filters change
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, status, debouncedMin, debouncedMax, sort, limit]);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    const [sortBy, sortOrder] = sort.split(":");
    const params = new URLSearchParams({ page, limit, sortBy, sortOrder });
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (status) params.set("status", status);
    if (debouncedMin) params.set("minPrice", debouncedMin);
    if (debouncedMax) params.set("maxPrice", debouncedMax);

    try {
      const res = await fetch(`${API}?${params}`);
      const json = await res.json();
      if (!json.success) throw new Error(json.message);
      setItems(json.data);
      setCounts(json.statusCounts);
      setPagination(json.pagination);
    } catch (e) {
      setLoadError(e.message || "Couldn't load certifications");
    } finally {
      setLoading(false);
    }
  }, [page, limit, sort, debouncedSearch, status, debouncedMin, debouncedMax]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  const hasFilters = search || status || minPrice || maxPrice;
  const clearFilters = () => {
    setSearch("");
    setStatus("");
    setMinPrice("");
    setMaxPrice("");
  };

  const handleDelete = async () => {
    const res = await fetch(`${API}?id=${toDelete.id}`, { method: "DELETE" });
    const json = await res.json();
    setToDelete(null);
    setToast(json.success ? "Certification deleted" : json.message);
    if (json.success) {
      // Step back a page if we just emptied the last one
      if (items.length === 1 && page > 1) setPage(page - 1);
      else load();
    }
  };

  return (
    <div className="min-h-screen bg-white text-[#37352F]">
      <div className=" px-6 py-6 sm:px-12">
        <h1 className="mb-1 text-[32px] font-bold leading-tight">Certifications</h1>
        <p className="mb-8 text-sm text-[#787774]">
          Manage certification names, pricing and visibility.
        </p>

        {/* View tabs */}
        <div className="flex gap-1 overflow-x-auto border-b border-[#E9E9E7]">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setStatus(t.key)}
              className={`-mb-px whitespace-nowrap border-b-2 px-2 pb-2 pt-1 text-sm transition-colors ${
                status === t.key
                  ? "border-[#37352F] font-medium text-[#37352F]"
                  : "border-transparent text-[#787774] hover:text-[#37352F]"
              }`}
            >
              {t.label}
              <span className="ml-1.5 text-xs text-[#9B9A97]">{counts[t.countKey] ?? 0}</span>
            </button>
          ))}
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2 py-2">
          <div className="relative flex-1 min-w-[180px]">
            <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[#9B9A97]">
              <SearchIcon />
            </span>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search certifications"
              className="w-full rounded-md bg-transparent py-1.5 pl-8 pr-2 text-sm outline-none placeholder:text-[#9B9A97] hover:bg-[#F7F7F5] focus:bg-[#F7F7F5]"
            />
          </div>

          <div className="relative">
            <ToolbarButton
              active={Boolean(minPrice || maxPrice)}
              onClick={() => setShowPriceFilter((v) => !v)}
            >
              ₹ Landing price
              {(minPrice || maxPrice) && (
                <span className="ml-1 text-[#2383E2]">
                  {minPrice || 0}–{maxPrice || "∞"}
                </span>
              )}
            </ToolbarButton>
            {showPriceFilter && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setShowPriceFilter(false)} />
                <div className="absolute right-0 z-20 mt-1 w-60 rounded-lg border border-[#E9E9E7] bg-white p-3 shadow-[0_0_0_1px_rgba(15,15,15,0.05),0_3px_6px_rgba(15,15,15,0.1),0_9px_24px_rgba(15,15,15,0.2)]">
                  <p className="mb-2 text-xs text-[#787774]">Landing price between</p>
                  <div className="flex items-center gap-2">
                    <NotionInput type="number" min="0" placeholder="Min" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} />
                    <span className="text-[#9B9A97]">–</span>
                    <NotionInput type="number" min="0" placeholder="Max" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} />
                  </div>
                  {(minPrice || maxPrice) && (
                    <button
                      onClick={() => { setMinPrice(""); setMaxPrice(""); }}
                      className="mt-2 text-xs text-[#787774] hover:text-[#37352F]"
                    >
                      Clear price filter
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="cursor-pointer rounded-md bg-transparent px-2 py-1.5 text-sm text-[#787774] outline-none hover:bg-[#F1F1EF]"
            aria-label="Sort"
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>

          {hasFilters && (
            <button onClick={clearFilters} className="rounded-md px-2 py-1.5 text-sm text-[#787774] hover:bg-[#F1F1EF]">
              Reset
            </button>
          )}

          <button
            onClick={() => setModal({ mode: "add" })}
            className="rounded-md bg-[#2383E2] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#0077D4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2383E2]"
          >
            New
          </button>
        </div>

        {/* Table */}
        <div className="overflow-x-auto border-t border-[#E9E9E7]">
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E9E9E7] text-left text-[#787774]">
                <Th icon="Aa">Name</Th>
                <Th icon="#" right>Landing price</Th>
                <Th icon="#" right>Selling</Th>
                <Th icon="%" right>Margin</Th>
                <Th icon="◉">Status</Th>
                <th className="w-20" />
              </tr>
            </thead>
            <tbody>
              {loading && items.length === 0 &&
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="border-b border-[#E9E9E7]">
                    {Array.from({ length: 6 }).map((__, j) => (
                      <td key={j} className="px-2 py-2.5">
                        <div className="h-3.5 w-3/4 animate-pulse rounded bg-[#F1F1EF]" />
                      </td>
                    ))}
                  </tr>
                ))}

              {!loading && loadError && (
                <tr>
                  <td colSpan={6} className="px-2 py-10 text-center text-[#787774]">
                    {loadError}.{" "}
                    <button onClick={load} className="underline hover:text-[#37352F]">Try again</button>
                  </td>
                </tr>
              )}

              {!loading && !loadError && items.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-2 py-12 text-center text-[#787774]">
                    {hasFilters ? (
                      <>No certifications match these filters. <button onClick={clearFilters} className="underline hover:text-[#37352F]">Reset filters</button></>
                    ) : (
                      "No certifications yet. Add your first one to get started."
                    )}
                  </td>
                </tr>
              )}

              {items.map((item) => (
                <tr
                  key={item.id}
                  className={`group border-b border-[#E9E9E7] hover:bg-[#F7F7F5] ${loading ? "opacity-60" : ""}`}
                >
                  <td className="px-2 py-2">
                    <button
                      onClick={() => setModal({ mode: "edit", item })}
                      className="text-left font-medium underline decoration-[#E9E9E7] underline-offset-4 hover:decoration-[#37352F]"
                    >
                      {item.name}
                    </button>
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">{inr(item.landingPrice)}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-[#787774] decoration-[#C7C6C4]">{inr(item.mrp)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">
                    {margin(item.landingPrice, item.mrp) > 0 ? `${margin(item.landingPrice, item.mrp)}%` : "—"}
                  </td>
                  <td className="px-2 py-2"><StatusPill status={item.status} /></td>
                  <td className="px-2 py-2">
                    <div className="flex justify-end gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                      <IconButton label="Edit" onClick={() => setModal({ mode: "edit", item })}><EditIcon /></IconButton>
                      <IconButton label="Delete" onClick={() => setToDelete(item)}><TrashIcon /></IconButton>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <button
          onClick={() => setModal({ mode: "add" })}
          className="flex w-full items-center gap-1.5 px-2 py-2 text-left text-sm text-[#9B9A97] hover:bg-[#F7F7F5]"
        >
          <span className="text-base leading-none">+</span> New
        </button>

        {/* Pagination */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-[#787774]">
          <div className="flex items-center gap-2">
            <span>
              {pagination.total === 0
                ? "0 results"
                : `${(pagination.page - 1) * limit + 1}–${Math.min(pagination.page * limit, pagination.total)} of ${pagination.total}`}
            </span>
            <select
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
              className="cursor-pointer rounded-md bg-transparent px-1 py-1 outline-none hover:bg-[#F1F1EF]"
              aria-label="Rows per page"
            >
              {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n} per page</option>)}
            </select>
          </div>
          <div className="flex items-center gap-1">
            <ToolbarButton disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</ToolbarButton>
            {pageNumbers(page, pagination.totalPages).map((p, i) =>
              p === "…" ? (
                <span key={`e${i}`} className="px-1">…</span>
              ) : (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  className={`min-w-[28px] rounded-md px-2 py-1 ${p === page ? "bg-[#F1F1EF] font-medium text-[#37352F]" : "hover:bg-[#F7F7F5]"}`}
                >
                  {p}
                </button>
              )
            )}
            <ToolbarButton disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)}>Next</ToolbarButton>
          </div>
        </div>
      </div>

      {modal && (
        <CertificationModal
          mode={modal.mode}
          item={modal.item}
          onClose={() => setModal(null)}
          onSaved={(msg) => {
            setModal(null);
            setToast(msg);
            load();
          }}
        />
      )}

      {toDelete && (
        <Overlay onClose={() => setToDelete(null)}>
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-2xl">
            <p className="mb-1 font-medium">Delete “{toDelete.name}”?</p>
            <p className="mb-5 text-sm text-[#787774]">This removes the certification permanently.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setToDelete(null)} className="rounded-md border border-[#E9E9E7] px-3 py-1.5 text-sm hover:bg-[#F7F7F5]">Cancel</button>
              <button onClick={handleDelete} className="rounded-md bg-[#EB5757] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#D94848]">Delete</button>
            </div>
          </div>
        </Overlay>
      )}

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-[#37352F] px-4 py-2 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

// ---------------- modal ----------------

function CertificationModal({ mode, item, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: item?.name ?? "",
    landingPrice: item?.landingPrice ?? "",
    mrp: item?.mrp ?? "",
    status: item?.status ?? "active",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const nameRef = useRef(null);

  useEffect(() => nameRef.current?.focus(), []);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const lp = Number(form.landingPrice);
  const mrp = Number(form.mrp);
  const priceError = form.landingPrice !== "" && form.mrp !== "" && lp > mrp
    ? "Landing price can't be higher than MRP"
    : "";

  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return setError("Add a certification name");
    if (form.landingPrice === "" || form.mrp === "") return setError("Add both landing price and MRP");
    if (priceError) return setError(priceError);

    setSaving(true);
    setError("");
    try {
      const res = await fetch(API, {
        method: mode === "add" ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(mode === "edit" && { id: item.id }),
          name: form.name.trim(),
          landingPrice: lp,
          mrp,
          status: form.status,
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message);
      onSaved(mode === "add" ? "Certification added" : "Changes saved");
    } catch (err) {
      setError(err.message || "Couldn't save. Check the fields and try again.");
      setSaving(false);
    }
  };

  return (
    <Overlay onClose={onClose}>
      <form
        onSubmit={submit}
        className="w-full max-w-lg rounded-xl bg-white shadow-[0_0_0_1px_rgba(15,15,15,0.05),0_5px_10px_rgba(15,15,15,0.1),0_15px_40px_rgba(15,15,15,0.2)]"
      >
        <div className="px-8 pb-2 pt-8">
          <input
            ref={nameRef}
            value={form.name}
            onChange={set("name")}
            placeholder="Untitled certification"
            maxLength={150}
            className="w-full bg-transparent text-[26px] font-bold leading-tight outline-none placeholder:text-[#D3D1CB]"
          />
        </div>

        <div className="space-y-0.5 px-6 py-2">
          <PropertyRow icon="#" label="Landing price">
            <NotionInput type="number" min="0" step="0.01" placeholder="Empty" value={form.landingPrice} onChange={set("landingPrice")} />
          </PropertyRow>
          <PropertyRow icon="#" label="MRP">
            <NotionInput type="number" min="0" step="0.01" placeholder="Empty" value={form.mrp} onChange={set("mrp")} />
          </PropertyRow>
          <PropertyRow icon="◉" label="Status">
            <div className="flex flex-wrap gap-1.5 py-1">
              {Object.keys(STATUS_META).map((s) => (
                <button
                  type="button"
                  key={s}
                  onClick={() => setForm((f) => ({ ...f, status: s }))}
                  className={`rounded-md ring-offset-1 ${form.status === s ? "ring-2 ring-[#2383E2]" : "opacity-60 hover:opacity-100"}`}
                  aria-pressed={form.status === s}
                >
                  <StatusPill status={s} />
                </button>
              ))}
            </div>
          </PropertyRow>
          {form.landingPrice !== "" && form.mrp !== "" && !priceError && mrp > 0 && (
            <PropertyRow icon="%" label="Margin">
              <span className="px-2 py-1.5 text-sm text-[#787774]">
                {margin(lp, mrp)}% Margin · Profit {inr(mrp - lp)}
              </span>
            </PropertyRow>
          )}
        </div>

        {(error || priceError) && (
          <p className="mx-8 mb-2 rounded-md bg-[#FDEBEC] px-3 py-2 text-sm text-[#9F2F2D]">{error || priceError}</p>
        )}

        <div className="flex justify-end gap-2 border-t border-[#E9E9E7] px-6 py-3">
          <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-sm text-[#787774] hover:bg-[#F1F1EF]">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-[#2383E2] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#0077D4] disabled:opacity-60"
          >
            {saving ? "Saving…" : mode === "add" ? "Add certification" : "Save changes"}
          </button>
        </div>
      </form>
    </Overlay>
  );
}

// ---------------- small components ----------------

function Overlay({ children, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center bg-[rgba(15,15,15,0.4)] px-4 pt-[12vh]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
    >
      {children}
    </div>
  );
}

function PropertyRow({ icon, label, children }) {
  return (
    <div className="flex items-start">
      <div className="flex w-36 shrink-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm text-[#787774]">
        <span className="w-4 text-center text-xs">{icon}</span>
        {label}
      </div>
      <div className="flex-1">{children}</div>
    </div>
  );
}

function NotionInput(props) {
  return (
    <input
      {...props}
      className="w-full rounded-md bg-transparent px-2 py-1.5 text-sm outline-none placeholder:text-[#9B9A97] hover:bg-[#F7F7F5] focus:bg-[#F7F7F5] focus:shadow-[inset_0_0_0_1px_rgba(35,131,226,0.57)]"
    />
  );
}

function StatusPill({ status }) {
  const m = STATUS_META[status] ?? STATUS_META.draft;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded px-1.5 py-0.5 text-xs ${m.pill}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${m.dot}`} />
      {m.label}
    </span>
  );
}

function Th({ icon, children, right }) {
  return (
    <th className={`px-2 py-2 font-normal ${right ? "text-right" : ""}`}>
      <span className="inline-flex items-center gap-1.5">
        <span className="text-xs text-[#9B9A97]">{icon}</span>
        {children}
      </span>
    </th>
  );
}

function ToolbarButton({ children, active, ...props }) {
  return (
    <button
      {...props}
      className={`rounded-md px-2 py-1.5 text-sm hover:bg-[#F1F1EF] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent ${
        active ? "text-[#37352F]" : "text-[#787774]"
      }`}
    >
      {children}
    </button>
  );
}

function IconButton({ label, children, ...props }) {
  return (
    <button
      {...props}
      aria-label={label}
      title={label}
      className="rounded p-1.5 text-[#9B9A97] hover:bg-[#E9E9E7] hover:text-[#37352F]"
    >
      {children}
    </button>
  );
}

function pageNumbers(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, total, current, current - 1, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const out = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push("…");
    out.push(p);
  });
  return out;
}

const SearchIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="7" cy="7" r="5" /><path d="m11 11 3.5 3.5" strokeLinecap="round" /></svg>
);
const EditIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M11.5 2.5 13.5 4.5 5.5 12.5 2.5 13.5 3.5 10.5Z" strokeLinejoin="round" /></svg>
);
const TrashIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
);