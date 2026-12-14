"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Menu, User2, User2Icon,
  LogOutIcon, BriefcaseBusiness, X, Settings2Icon, LayoutDashboardIcon,
  HistoryIcon, Monitor, Handshake, ChartBar, BarChart, Search, ArrowUpDown,
  PanelLeft, PanelRight, GripVertical,
} from "lucide-react";
import { signOut } from "next-auth/react";
import Image from "next/image";

export function FacebookIcon({ size = 20, className = "" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  );
}

const WhatsAppIcon = ({ size = 20, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M20.5 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20l1.2-4.7A8.5 8.5 0 1 1 20.5 11.5Z" />
    <path d="M8.5 8.5c.3-.6.6-.6.9-.6h.5c.2 0 .4.1.5.4l.8 1.8c.1.2.1.4-.1.6l-.6.7c-.2.2-.2.4 0 .7.5.8 1.2 1.5 2 2 .3.2.5.2.7 0l.7-.8c.2-.2.4-.2.6-.1l1.7.8c.3.1.4.3.4.5 0 .3-.1 1-.6 1.4-.5.5-1.2.7-2 .5-1-.2-2.3-.8-3.6-2.1-1.3-1.3-2-2.6-2.2-3.6-.2-.8 0-1.6.4-2.2Z" />
  </svg>
);

/* ------------------------------- Menu config -------------------------------- */
// `key` is the shortcut: press G, then this key.
function buildMenu({ role, userId }) {
  const isAdmin = role === "admin";
  const isTrainer = role === "trainer";
  const isTrainerManager = role === "trainerManager";
  const isCounsellor = role === "counsellor" || role === "manager";
  const isStaff = isAdmin || isCounsellor;
  const anyTrainer = isTrainer || isTrainerManager;
  const item = (show, label, href, key, icon) => show && { id: href, label, href, key, icon };
  const group = (id, label, icon, children) => {
    const list = children.filter(Boolean);
    return list.length > 0 && { id, label, icon, children: list };
  };

  return [
    item(true, "Dashboard", anyTrainer ? "/trainer" : "/dashboard", "d", LayoutDashboardIcon),
    item(isStaff, "Leads", "/leads", "l", User2),
    group("financial", "Financial", BarChart, [
      item(isAdmin, "Monthly Report", "/financial/report", "r"),
      item(isAdmin, "Target Config", "/financial/monthly-targets", "j"),
      item(isAdmin, "Certification Pricing", "/certification", "p"),
      item(isAdmin, "Vendors Management", "/vendors", "v"),
    ]),
    item(isCounsellor, "Monthly Report", `/financial/report/${userId}`, "r", ChartBar),
    group("engagement", "Engagement", HistoryIcon, [
      item(isStaff, "Lead Interaction", isAdmin ? "/dashboard/interaction" : `/counsellor/${userId}/interaction`, "i"),
      item(isStaff, "Call Activity", isAdmin ? "/call-logs" : `/counsellor/${userId}/call-logs`, "c"),
      item(isStaff, "Wait Time", isAdmin ? "/waiting-time" : `/counsellor/${userId}/wait-time`, "q"),
    ]),
    item(isAdmin, "Ad Performance", "/facebook-ads", "a", FacebookIcon),
    item(!isTrainer, "Our Offerings", "/offerings", "o", Handshake),
    group("whatsapp", "WhatsApp", WhatsAppIcon, [
      item(isStaff, "Message", "/whatsapp", "w"),
      item(isStaff, "Campaign", "/whatapp-campaign", "k"),
      item(isStaff, "Template", "/template", "e"),
    ]),
    group("learning", "Learning", Monitor, [
      item(true, anyTrainer ? "Your Batches" : "Batches", anyTrainer ? "/trainer/batches" : "/batches", "b"),
      item(true, "Learning Sessions", anyTrainer ? "/trainer/learning-sessions" : "/learning-sessions", "n"),
      item(isTrainerManager, "Batch", "/batches", "m"),
      item(isStaff || isTrainerManager, "Students", "/students", "s"),
      item(isStaff || isTrainerManager, "Batch Planner", "/batch-planner", "h"),
      item(isStaff || isTrainerManager, "Course", "/course", "u"),
      item(isStaff || isTrainerManager, "Trainers", "/trainers", "t"),
      item(isStaff || isTrainerManager, "Categories", "/categories", "y"),
      item(isStaff || isTrainerManager, "Tools", "/tools", "x"),
    ]),
    item(isAdmin, "Staff", "/staff", "f", BriefcaseBusiness),
    item(isAdmin, "Integrations", "/settings/integrations", "z", Settings2Icon),
  ].filter(Boolean);
}

// Apply the saved order. Items added later keep their place at the end.
const sortBy = (list, ids = []) => {
  const rank = (x) => (ids.includes(x.id) ? ids.indexOf(x.id) : ids.length);
  return [...list].sort((a, b) => rank(a) - rank(b));
};

/* ---------------------------------- Sidebar --------------------------------- */
export default function Sidebar({ session, collapsed, setCollapsed }) {
  const pathname = usePathname();
  const router = useRouter();
  const role = session?.user?.role;
  const userId = session?.user?.id;
  const isAdmin = role === "admin";
  const storageKey = `sidebar-prefs:${userId || "guest"}`;

  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [selected, setSelected] = useState(0);
  const [editing, setEditing] = useState(false);
  const [openGroups, setOpenGroups] = useState({});
  const [prefs, setPrefs] = useState({ order: {}, side: "left" });
  const dragRef = useRef(null);

  const right = prefs.side === "right";

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      setPrefs({ order: saved?.order || {}, side: saved?.side || "left" });
    } catch {
      setPrefs({ order: {}, side: "left" });
    }
  }, [storageKey]);

  const savePrefs = (next) => {
    setPrefs(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {}
  };

  const menu = sortBy(buildMenu({ role, userId }), prefs.order.top).map((m) =>
    m.children ? { ...m, children: sortBy(m.children, prefs.order[m.id]) } : m
  );
  const links = menu.flatMap((m) => m.children || [m]);

  const isActive = (href) =>
    href === "/dashboard" || href === "/trainer"
      ? pathname === href
      : pathname === href || pathname.startsWith(`${href}/`);

  // Search modal: every link, matched by name, group or path
  const q = query.trim().toLowerCase();
  const results = menu
    .flatMap((m) => (m.children || [m]).map((l) => ({ ...l, group: m.children ? m.label : "" })))
    .filter((l) => `${l.group} ${l.label} ${l.href}`.toLowerCase().includes(q));

  const openSearch = () => {
    setQuery("");
    setSelected(0);
    setIsMobileOpen(false);
    setSearchOpen(true);
  };

  const goTo = (href) => {
    setSearchOpen(false);
    router.push(href);
  };

  const onSearchKey = (e) => {
    if (e.key === "Escape") setSearchOpen(false);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      const next = (selected + step + results.length) % (results.length || 1);
      setSelected(next);
      document.getElementById(`search-result-${next}`)?.scrollIntoView({ block: "nearest" });
    }
    if (e.key === "Enter" && results[selected]) {
      e.preventDefault();
      goTo(results[selected].href);
    }
  };

  // Ctrl/Cmd + K searches. G then a letter jumps to a page.
  const handlerRef = useRef(null);
  const pendingG = useRef(0);
  handlerRef.current = (e) => {
    const key = e.key?.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && key === "k") {
      e.preventDefault();
      searchOpen ? setSearchOpen(false) : openSearch();
      return;
    }
    if (searchOpen) {
      if (key === "escape") setSearchOpen(false);
      return;
    }
    const typing = e.target.closest?.("input, textarea, select, [contenteditable='true']");
    if (typing || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (Date.now() - pendingG.current < 1500) {
      pendingG.current = 0;
      const target = links.find((l) => l.key === key);
      if (target) {
        e.preventDefault();
        router.push(target.href);
      }
    } else if (key === "g") {
      pendingG.current = Date.now();
    }
  };

  useEffect(() => {
    const onKey = (e) => handlerRef.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    setIsMobileOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  /* ----- Reordering ----- */
  const move = (listId, list, from, to) => {
    if (to < 0 || to >= list.length || from === to) return;
    const ids = list.map((x) => x.id);
    ids.splice(to, 0, ...ids.splice(from, 1));
    savePrefs({ ...prefs, order: { ...prefs.order, [listId]: ids } });
  };

  const dragProps = (listId, list, index) =>
    editing
      ? {
          draggable: true,
          onDragStart: (e) => {
            e.stopPropagation();
            e.dataTransfer.setData("text/plain", list[index].id);
            dragRef.current = { listId, index };
          },
          onDragOver: (e) => e.preventDefault(),
          onDrop: (e) => {
            e.preventDefault();
            e.stopPropagation();
            const from = dragRef.current;
            if (from?.listId === listId) move(listId, list, from.index, index);
            dragRef.current = null;
          },
        }
      : {};

  const hideWhenCollapsed = collapsed ? "md:hidden" : "";

  const renderItem = (m, index, list, listId) => {
    const Icon = m.icon;
    const nested = listId !== "top";
    const active = m.children ? m.children.some((c) => isActive(c.href)) : isActive(m.href);
    const open = editing ? true : openGroups[m.id] ?? active;
    const rowClass = `flex-1 min-w-0 flex items-center gap-3 px-3 ${nested ? "py-2" : "py-2.5"} rounded-lg text-[13px] font-medium transition-colors border ${
      active
        ? "bg-gray-50/10 text-gray-50 border-gray-300/20"
        : "text-gray-300 border-transparent hover:bg-gray-50 hover:text-gray-900"
    }`;
    const content = (
      <>
        {editing && <GripVertical size={14} className="shrink-0 cursor-grab" />}
        {Icon && <Icon size={17} className="shrink-0" />}
        <span className={`flex-1 text-left truncate ${nested ? "" : hideWhenCollapsed}`}>{m.label}</span>
        {m.key && !editing && (
          <kbd className={`shrink-0 text-[10px] uppercase opacity-50 ${hideWhenCollapsed}`}>g {m.key}</kbd>
        )}
        {m.children && (
          <ChevronDown size={16} className={`shrink-0 ${open ? "rotate-180" : ""} ${hideWhenCollapsed}`} />
        )}
      </>
    );

    return (
      <div key={m.id} {...dragProps(listId, list, index)}>
        <div className="flex items-center gap-1">
          {m.children ? (
            <button
              type="button"
              aria-expanded={open}
              title={collapsed ? m.label : undefined}
              className={rowClass}
              onClick={() => {
                if (collapsed && window.matchMedia("(min-width: 768px)").matches) {
                  setCollapsed(false);
                  setOpenGroups((o) => ({ ...o, [m.id]: true }));
                } else {
                  setOpenGroups((o) => ({ ...o, [m.id]: !open }));
                }
              }}
            >
              {content}
            </button>
          ) : editing ? (
            <div className={rowClass}>{content}</div>
          ) : (
            <Link href={m.href} title={collapsed ? m.label : undefined} className={rowClass}>
              {content}
            </Link>
          )}
          {editing && (
            <div className="flex flex-col text-gray-300">
              <button type="button" aria-label={`Move ${m.label} up`} disabled={index === 0} onClick={() => move(listId, list, index, index - 1)} className="disabled:opacity-20 hover:text-white">
                <ChevronUp size={14} />
              </button>
              <button type="button" aria-label={`Move ${m.label} down`} disabled={index === list.length - 1} onClick={() => move(listId, list, index, index + 1)} className="disabled:opacity-20 hover:text-white">
                <ChevronDown size={14} />
              </button>
            </div>
          )}
        </div>
        {m.children && open && (
          <div className={`ml-6 mt-1 pl-2 border-l border-gray-300/20 space-y-1 ${hideWhenCollapsed}`}>
            {m.children.map((c, i) => renderItem(c, i, m.children, m.id))}
          </div>
        )}
      </div>
    );
  };

  const toolButton = "p-2 rounded-lg text-gray-300 hover:bg-white/10 hover:text-white transition-colors";
  const CollapseIcon = collapsed !== right ? ChevronRight : ChevronLeft;

  return (
    <>
      <button
        onClick={() => setIsMobileOpen(true)}
        aria-label="Open menu"
        className={`md:hidden fixed top-4 ${right ? "right-4" : "left-4"} z-40 p-2 bg-[#05335c] text-white rounded-lg shadow-lg`}
      >
        <Menu size={24} />
      </button>

      {isMobileOpen && (
        <div className="md:hidden fixed inset-0 bg-gray-900/40 backdrop-blur-sm z-40" onClick={() => setIsMobileOpen(false)} />
      )}

      <div
        className={`fixed inset-y-0 z-50 h-screen bg-[#05335c] border-gray-200 flex flex-col transition-all duration-300 md:relative md:translate-x-0 w-64
          ${right ? "right-0 border-l md:order-last" : "left-0 border-r"}
          ${isMobileOpen ? "translate-x-0" : right ? "translate-x-full" : "-translate-x-full"}
          ${collapsed ? "md:w-20" : "md:w-64"}`}
      >
        {/* Header */}
        <div className={`h-16 flex items-center p-4 border-b border-gray-100 justify-between ${collapsed ? "md:justify-center" : ""}`}>
          <div className={`pl-2 overflow-hidden ${hideWhenCollapsed}`}>
            <Image src="https://openshift.grras.com/frontassets/img/logo.png" width={170} height={70} alt="logo" className="w-auto h-10 brightness-0 invert" />
          </div>
          <button onClick={() => setIsMobileOpen(false)} aria-label="Close menu" className={`md:hidden ${toolButton}`}>
            <X size={20} />
          </button>
          <button
            onClick={() => {
              setEditing(false);
              setCollapsed(!collapsed);
            }}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={`hidden md:block ${toolButton}`}
          >
            <CollapseIcon size={20} />
          </button>
        </div>

        {/* Search trigger */}
        <div className="px-3 pt-3">
          <button
            type="button"
            onClick={openSearch}
            title="Search (Ctrl/⌘ K)"
            aria-label="Search pages"
            className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-white/10 text-gray-300 text-xs hover:bg-white/20 ${collapsed ? "md:justify-center md:px-0" : ""}`}
          >
            <Search size={15} className="shrink-0" />
            <span className={`flex-1 text-left ${hideWhenCollapsed}`}>Search pages</span>
            <kbd className={`text-[10px] opacity-60 ${hideWhenCollapsed}`}>Ctrl K</kbd>
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-3 space-y-1.5 overflow-y-auto overflow-x-hidden scrollbar-hide">
          {menu.map((m, i) => renderItem(m, i, menu, "top"))}
        </nav>

        {/* Position controls */}
        <div className={`flex items-center justify-between px-3 pb-2 ${hideWhenCollapsed}`}>
          <button
            onClick={() => {
              setEditing(!editing);
            }}
            className={`flex items-center gap-2 text-xs ${toolButton}`}
          >
            <ArrowUpDown size={16} />
            {editing ? "Done" : "Reorder"}
          </button>
          {editing && (
            <button onClick={() => savePrefs({ ...prefs, order: {} })} className={`text-xs ${toolButton}`}>
              Reset
            </button>
          )}
          <button
            onClick={() => savePrefs({ ...prefs, side: right ? "left" : "right" })}
            title={right ? "Move sidebar to the left" : "Move sidebar to the right"}
            aria-label={right ? "Move sidebar to the left" : "Move sidebar to the right"}
            className={toolButton}
          >
            {right ? <PanelLeft size={18} /> : <PanelRight size={18} />}
          </button>
        </div>

        {/* Profile */}
        <div className="p-4 border-t border-gray-100 bg-gray-50">
          <Link href="/profile" className={`flex items-center gap-3 mb-3 ${collapsed ? "md:justify-center" : ""}`}>
            <div className="w-10 h-10 shrink-0 rounded-full bg-[#05335c] flex items-center justify-center text-white font-bold">
              {isAdmin ? <User2Icon size={20} /> : session?.user?.name?.charAt(0).toUpperCase() || "A"}
            </div>
            <div className={`min-w-0 ${hideWhenCollapsed}`}>
              <p className="text-[13px] font-bold text-gray-900 truncate">{session?.user?.name || "Admin"}</p>
              <p className="text-[11px] font-medium text-gray-500 truncate capitalize">{role || "Administrator"}</p>
            </div>
          </Link>
          <button
            onClick={() => signOut()}
            title={collapsed ? "Log out" : undefined}
            className="flex items-center justify-center gap-2 w-full p-2.5 rounded-lg font-medium text-gray-600 bg-white border border-gray-200 hover:text-red-600 hover:bg-red-50"
          >
            <LogOutIcon size={18} />
            <span className={`text-[13px] ${hideWhenCollapsed}`}>Log out</span>
          </button>
        </div>
      </div>

      {/* Search modal */}
      {searchOpen && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[10vh] bg-gray-900/50 backdrop-blur-sm" onClick={() => setSearchOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="Search pages" onClick={(e) => e.stopPropagation()} className="w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-2xl">
            <div className="flex items-center gap-2 px-4 border-b border-gray-200">
              <Search size={16} className="shrink-0 text-gray-400" />
              <input
                autoFocus
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelected(0);
                }}
                onKeyDown={onSearchKey}
                placeholder="Search by page name or link"
                aria-label="Search by page name or link"
                className="w-full min-w-0 py-3 text-[13px] text-gray-900 outline-none"
              />
              <button type="button" onClick={() => setSearchOpen(false)} aria-label="Close search" className="text-[10px] text-gray-500 border border-gray-200 rounded px-1.5 py-0.5">
                Esc
              </button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto p-2">
              {results.map((l, i) => (
                <Link
                  key={l.id}
                  id={`search-result-${i}`}
                  href={l.href}
                  onClick={() => setSearchOpen(false)}
                  onMouseEnter={() => setSelected(i)}
                  className={`flex items-center justify-between gap-3 px-3 py-2 rounded-lg ${i === selected ? "bg-[#05335c]/10" : ""}`}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-medium text-gray-900">
                      {l.group ? `${l.group} / ${l.label}` : l.label}
                    </span>
                    <span className="block truncate text-[11px] text-gray-500">{l.href}</span>
                  </span>
                  <span className="flex shrink-0 gap-1">
                    {["g", l.key].map((k, n) => (
                      <kbd key={n} className="min-w-5 text-center rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-[10px] uppercase text-gray-600">{k}</kbd>
                    ))}
                  </span>
                </Link>
              ))}
              {results.length === 0 && <p className="px-3 py-6 text-center text-[13px] text-gray-500">No page matches “{query}”. Try another name.</p>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}