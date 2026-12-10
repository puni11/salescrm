"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const API = "/api/admin/vendors";
const TRAINERS_API = "/api/trainers?status=active";

const STATUS_META = {
  active: { label: "Active", pill: "bg-[#DBEDDB] text-[#1C3829]", dot: "bg-[#6C9B7D]" },
  inactive: { label: "Inactive", pill: "bg-[#FFE2DD] text-[#5D1715]", dot: "bg-[#E16F64]" },
};

const TYPE_META = {
  trainer: { label: "Trainer", pill: "bg-[#D3E5EF] text-[#183347]" },
  external: { label: "External", pill: "bg-[#E8DEEE] text-[#412454]" },
};

const TABS = [
  { key: "", label: "All" },
  { key: "trainer", label: "Trainers" },
  { key: "external", label: "External" },
];

const SORTS = [
  { value: "createdAt:desc", label: "Newest first" },
  { value: "createdAt:asc", label: "Oldest first" },
  { value: "name:asc", label: "Name A–Z" },
  { value: "name:desc", label: "Name Z–A" },
  { value: "percentage:desc", label: "Percentage, high to low" },
  { value: "percentage:asc", label: "Percentage, low to high" },
];

function useDebounced(value, delay = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

const initials = (name = "") =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

// ---------------- page ----------------

export default function VendorsPage() {
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({ all: 0, trainer: 0, external: 0 });
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [trainers, setTrainers] = useState([]);
  const [trainersError, setTrainersError] = useState("");

  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [minPct, setMinPct] = useState("");
  const [maxPct, setMaxPct] = useState("");
  const [sort, setSort] = useState("createdAt:desc");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [showPctFilter, setShowPctFilter] = useState(false);

  const [modal, setModal] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [toast, setToast] = useState("");

  const dSearch = useDebounced(search);
  const dMin = useDebounced(minPct);
  const dMax = useDebounced(maxPct);

  useEffect(() => setPage(1), [dSearch, type, status, dMin, dMax, sort, limit]);

  // Trainers for the name picker
  useEffect(() => {
    fetch(TRAINERS_API)
      .then((r) => r.json())
      .then((json) => {
        if (!json.success) throw new Error(json.message);
        setTrainers(json.data.map((t) => ({ ...t, id: t._id?.toString?.() ?? t.id })));
      })
      .catch(() => setTrainersError("Couldn't load trainers. You can still add external vendors."));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    const [sortBy, sortOrder] = sort.split(":");
    const params = new URLSearchParams({ page, limit, sortBy, sortOrder });
    if (dSearch) params.set("search", dSearch);
    if (type) params.set("type", type);
    if (status) params.set("status", status);
    if (dMin) params.set("minPercent", dMin);
    if (dMax) params.set("maxPercent", dMax);

    try {
      const res = await fetch(`${API}?${params}`);
      const json = await res.json();
      if (!json.success) throw new Error(json.message);
      setItems(json.data);
      setCounts(json.typeCounts);
      setPagination(json.pagination);
    } catch (e) {
      setLoadError(e.message || "Couldn't load vendors");
    } finally {
      setLoading(false);
    }
  }, [page, limit, sort, dSearch, type, status, dMin, dMax]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  const hasFilters = search || type || status || minPct || maxPct;
  const clearFilters = () => {
    setSearch("");
    setType("");
    setStatus("");
    setMinPct("");
    setMaxPct("");
  };

  const handleDelete = async () => {
    const res = await fetch(`${API}?id=${toDelete.id}`, { method: "DELETE" });
    const json = await res.json();
    setToDelete(null);
    setToast(json.success ? "Vendor deleted" : json.message);
    if (json.success) {
      if (items.length === 1 && page > 1) setPage(page - 1);
      else load();
    }
  };

  return (
    <div className="min-h-screen bg-white text-[#37352F] ">
      <div className=" px-6 py-8 sm:px-8">
        <h1 className="mb-1 text-[32px] font-bold leading-tight">Vendors</h1>
        <p className="mb-8 text-sm text-[#787774]">
          Vendors and their revenue share. Pick an existing trainer or add anyone else by name.
        </p>

        {/* Tabs */}
        <div className="flex gap-1 overflow-x-auto border-b border-[#E9E9E7]">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setType(t.key)}
              className={`-mb-px whitespace-nowrap border-b-2 px-2 pb-2 pt-1 text-sm transition-colors ${
                type === t.key
                  ? "border-[#37352F] font-medium text-[#37352F]"
                  : "border-transparent text-[#787774] hover:text-[#37352F]"
              }`}
            >
              {t.label}
              <span className="ml-1.5 text-xs text-[#9B9A97]">{counts[t.key || "all"] ?? 0}</span>
            </button>
          ))}
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2 py-2">
          <div className="relative min-w-[180px] flex-1">
            <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[#9B9A97]">
              <SearchIcon />
            </span>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search vendors"
              className="w-full rounded-md bg-transparent py-1.5 pl-8 pr-2 text-sm outline-none placeholder:text-[#9B9A97] hover:bg-[#F7F7F5] focus:bg-[#F7F7F5]"
            />
          </div>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="cursor-pointer rounded-md bg-transparent px-2 py-1.5 text-sm text-[#787774] outline-none hover:bg-[#F1F1EF]"
            aria-label="Status"
          >
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>

          <div className="relative">
            <ToolbarButton active={Boolean(minPct || maxPct)} onClick={() => setShowPctFilter((v) => !v)}>
              % Share
              {(minPct || maxPct) && (
                <span className="ml-1 text-[#2383E2]">{minPct || 0}–{maxPct || 100}%</span>
              )}
            </ToolbarButton>
            {showPctFilter && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setShowPctFilter(false)} />
                <div className="absolute right-0 z-20 mt-1 w-60 rounded-lg border border-[#E9E9E7] bg-white p-3 shadow-[0_0_0_1px_rgba(15,15,15,0.05),0_3px_6px_rgba(15,15,15,0.1),0_9px_24px_rgba(15,15,15,0.2)]">
                  <p className="mb-2 text-xs text-[#787774]">Percentage between</p>
                  <div className="flex items-center gap-2">
                    <NotionInput type="number" min="0" max="100" placeholder="Min" value={minPct} onChange={(e) => setMinPct(e.target.value)} />
                    <span className="text-[#9B9A97]">–</span>
                    <NotionInput type="number" min="0" max="100" placeholder="Max" value={maxPct} onChange={(e) => setMaxPct(e.target.value)} />
                  </div>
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
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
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
          <table className="w-full min-w-[620px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E9E9E7] text-left text-[#787774]">
                <Th icon="Aa">Name</Th>
                <Th icon="%">Share</Th>
                <Th icon="≡">Type</Th>
                <Th icon="◉">Status</Th>
                <th className="w-20" />
              </tr>
            </thead>
            <tbody>
              {loading && items.length === 0 &&
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="border-b border-[#E9E9E7]">
                    {Array.from({ length: 5 }).map((__, j) => (
                      <td key={j} className="px-2 py-2.5"><div className="h-3.5 w-3/4 animate-pulse rounded bg-[#F1F1EF]" /></td>
                    ))}
                  </tr>
                ))}

              {!loading && loadError && (
                <tr>
                  <td colSpan={5} className="px-2 py-10 text-center text-[#787774]">
                    {loadError}. <button onClick={load} className="underline hover:text-[#37352F]">Try again</button>
                  </td>
                </tr>
              )}

              {!loading && !loadError && items.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-2 py-12 text-center text-[#787774]">
                    {hasFilters ? (
                      <>No vendors match these filters. <button onClick={clearFilters} className="underline hover:text-[#37352F]">Reset filters</button></>
                    ) : (
                      "No vendors yet. Add a trainer or an external vendor to get started."
                    )}
                  </td>
                </tr>
              )}

              {items.map((v) => (
                <tr key={v.id} className={`group border-b border-[#E9E9E7] hover:bg-[#F7F7F5] ${loading ? "opacity-60" : ""}`}>
                  <td className="px-2 py-2">
                    <button
                      onClick={() => setModal({ mode: "edit", item: v })}
                      className="flex items-center gap-2 text-left font-medium"
                    >
                      <Avatar name={v.name} trainer={v.type === "trainer"} />
                      <span className="underline decoration-[#E9E9E7] underline-offset-4 hover:decoration-[#37352F]">{v.name}</span>
                    </button>
                  </td>
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-2">
                      <span className="w-14 tabular-nums">{v.percentage}%</span>
                      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[#F1F1EF]">
                        <div className="h-full rounded-full bg-[#2383E2]" style={{ width: `${v.percentage}%` }} />
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-2"><Pill meta={TYPE_META[v.type]} /></td>
                  <td className="px-2 py-2"><Pill meta={STATUS_META[v.status]} /></td>
                  <td className="px-2 py-2">
                    <div className="flex justify-end gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                      <IconButton label="Edit" onClick={() => setModal({ mode: "edit", item: v })}><EditIcon /></IconButton>
                      <IconButton label="Delete" onClick={() => setToDelete(v)}><TrashIcon /></IconButton>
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
        <VendorModal
          mode={modal.mode}
          item={modal.item}
          trainers={trainers}
          trainersError={trainersError}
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
            <p className="mb-1 font-medium">Remove “{toDelete.name}” as a vendor?</p>
            <p className="mb-5 text-sm text-[#787774]">
              {toDelete.type === "trainer"
                ? "The trainer’s own profile stays as it is."
                : "This removes the vendor permanently."}
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setToDelete(null)} className="rounded-md border border-[#E9E9E7] px-3 py-1.5 text-sm hover:bg-[#F7F7F5]">Cancel</button>
              <button onClick={handleDelete} className="rounded-md bg-[#EB5757] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#D94848]">Remove vendor</button>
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

function VendorModal({ mode, item, trainers, trainersError, onClose, onSaved }) {
  const [trainer, setTrainer] = useState(
    item?.trainerId ? { id: item.trainerId, name: item.name } : null
  );
  const [name, setName] = useState(item?.trainerId ? "" : item?.name ?? "");
  const [percentage, setPercentage] = useState(item?.percentage ?? "");
  const [status, setStatus] = useState(item?.status ?? "active");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!trainer && !name.trim()) return setError("Pick a trainer or type a vendor name");
    const pct = Number(percentage);
    if (percentage === "" || !(pct > 0 && pct <= 100)) return setError("Percentage must be more than 0 and at most 100");

    setSaving(true);
    setError("");
    try {
      const res = await fetch(API, {
        method: mode === "add" ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(mode === "edit" && { id: item.id }),
          trainerId: trainer ? trainer.id : null,
          name: trainer ? undefined : name.trim(),
          percentage: pct,
          status,
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message);
      onSaved(mode === "add" ? "Vendor added" : "Changes saved");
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
        <div className="px-8 pb-3 pt-8">
          <VendorNamePicker
            trainers={trainers}
            trainer={trainer}
            name={name}
            onPickTrainer={(t) => { setTrainer(t); setName(""); setError(""); }}
            onCustomName={(n) => { setTrainer(null); setName(n); setError(""); }}
          />
          {trainersError && <p className="mt-1 text-xs text-[#9B9A97]">{trainersError}</p>}
        </div>

        <div className="space-y-0.5 px-6 py-2">
          <PropertyRow icon="≡" label="Type">
            <div className="px-2 py-1.5">
              <Pill meta={TYPE_META[trainer ? "trainer" : "external"]} />
            </div>
          </PropertyRow>
          <PropertyRow icon="%" label="Share">
            <div className="relative">
              <NotionInput
                type="number"
                min="0"
                max="100"
                step="0.01"
                placeholder="Empty"
                value={percentage}
                onChange={(e) => setPercentage(e.target.value)}
              />
              {percentage !== "" && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-[#9B9A97]">%</span>}
            </div>
          </PropertyRow>
          <PropertyRow icon="◉" label="Status">
            <div className="flex gap-1.5 py-1">
              {Object.keys(STATUS_META).map((s) => (
                <button
                  type="button"
                  key={s}
                  onClick={() => setStatus(s)}
                  aria-pressed={status === s}
                  className={`rounded-md ring-offset-1 ${status === s ? "ring-2 ring-[#2383E2]" : "opacity-60 hover:opacity-100"}`}
                >
                  <Pill meta={STATUS_META[s]} />
                </button>
              ))}
            </div>
          </PropertyRow>
        </div>

        {error && <p className="mx-8 mb-2 rounded-md bg-[#FDEBEC] px-3 py-2 text-sm text-[#9F2F2D]">{error}</p>}

        <div className="flex justify-end gap-2 border-t border-[#E9E9E7] px-6 py-3">
          <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-sm text-[#787774] hover:bg-[#F1F1EF]">Cancel</button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-[#2383E2] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#0077D4] disabled:opacity-60"
          >
            {saving ? "Saving…" : mode === "add" ? "Add vendor" : "Save changes"}
          </button>
        </div>
      </form>
    </Overlay>
  );
}

/**
 * Title-style input that searches trainers as you type.
 * - Choose a trainer → linked vendor (shown as a chip)
 * - Or keep the typed text → external vendor
 */
function VendorNamePicker({ trainers, trainer, name, onPickTrainer, onCustomName }) {
  const [query, setQuery] = useState(name);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!trainer) inputRef.current?.focus();
  }, [trainer]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? trainers.filter((t) => t.name.toLowerCase().includes(q) || t.username?.toLowerCase().includes(q))
      : trainers;
    return list.slice(0, 8);
  }, [query, trainers]);

  const exactTrainer = trainers.some((t) => t.name.toLowerCase() === query.trim().toLowerCase());
  const showCustom = query.trim() && !exactTrainer;
  const optionCount = matches.length + (showCustom ? 1 : 0);

  const choose = (index) => {
    if (index < matches.length) {
      onPickTrainer({ id: matches[index].id, name: matches[index].name });
    } else if (showCustom) {
      onCustomName(query.trim());
    }
    setOpen(false);
  };

  const onKeyDown = (e) => {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) return setOpen(true);
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % Math.max(optionCount, 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a - 1 + optionCount) % Math.max(optionCount, 1)); }
    else if (e.key === "Enter" && open && optionCount) { e.preventDefault(); choose(active); }
    else if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); }
  };

  // Linked trainer → show as a chip
  if (trainer) {
    return (
      <div className="flex items-center gap-3">
        <Avatar name={trainer.name} trainer size="lg" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[26px] font-bold leading-tight">{trainer.name}</p>
          <button
            type="button"
            onClick={() => { setQuery(""); onCustomName(""); }}
            className="text-xs text-[#787774] hover:text-[#37352F]"
          >
            Change vendor
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative">
      <input
        ref={inputRef}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          onCustomName(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
        placeholder="Search a trainer or type a name"
        maxLength={150}
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        className="w-full bg-transparent text-[26px] font-bold leading-tight outline-none placeholder:text-[#D3D1CB]"
      />

      {open && optionCount > 0 && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 z-10 mt-2 max-h-72 overflow-y-auto rounded-lg border border-[#E9E9E7] bg-white py-1 shadow-[0_0_0_1px_rgba(15,15,15,0.05),0_3px_6px_rgba(15,15,15,0.1),0_9px_24px_rgba(15,15,15,0.2)]"
        >
          {matches.length > 0 && <li className="px-3 pb-1 pt-1.5 text-xs text-[#9B9A97]">Trainers</li>}
          {matches.map((t, i) => (
            <li
              key={t.id}
              role="option"
              aria-selected={active === i}
              onMouseDown={(e) => { e.preventDefault(); choose(i); }}
              onMouseEnter={() => setActive(i)}
              className={`mx-1 flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm ${active === i ? "bg-[#F1F1EF]" : ""}`}
            >
              <Avatar name={t.name} trainer />
              <span className="flex-1 truncate">{t.name}</span>
              <span className="text-xs text-[#9B9A97]">
                {t.experience} yr{t.experience === 1 ? "" : "s"}
              </span>
            </li>
          ))}
          {showCustom && (
            <>
              {matches.length > 0 && <li className="my-1 border-t border-[#E9E9E7]" />}
              <li
                role="option"
                aria-selected={active === matches.length}
                onMouseDown={(e) => { e.preventDefault(); choose(matches.length); }}
                onMouseEnter={() => setActive(matches.length)}
                className={`mx-1 flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm ${active === matches.length ? "bg-[#F1F1EF]" : ""}`}
              >
                <span className="flex h-6 w-6 items-center justify-center rounded text-[#9B9A97]">+</span>
                <span className="truncate">
                  Add “<span className="font-medium">{query.trim()}</span>” as an external vendor
                </span>
              </li>
            </>
          )}
        </ul>
      )}
    </div>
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

function Avatar({ name, trainer, size }) {
  const dims = size === "lg" ? "h-11 w-11 text-base" : "h-6 w-6 text-[11px]";
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-medium ${dims} ${
        trainer ? "bg-[#D3E5EF] text-[#183347]" : "bg-[#E8DEEE] text-[#412454]"
      }`}
    >
      {initials(name) || "?"}
    </span>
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

function Pill({ meta }) {
  if (!meta) return null;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded px-1.5 py-0.5 text-xs ${meta.pill}`}>
      {meta.dot && <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />}
      {meta.label}
    </span>
  );
}

function Th({ icon, children }) {
  return (
    <th className="px-2 py-2 font-normal">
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
  const sorted = [...new Set([1, total, current - 1, current, current + 1])]
    .filter((p) => p >= 1 && p <= total)
    .sort((a, b) => a - b);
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