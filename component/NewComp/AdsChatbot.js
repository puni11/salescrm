"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { answerQuestion, suggestionsFor } from "@/lib/adsChatEngine";

const DOT = { active: "bg-emerald-500", inactive: "bg-slate-400", unknown: "bg-amber-400" };

// Renders **bold** only. Everything else stays plain text.
function RichText({ text }) {
  return (
    <>
      {String(text || "")
        .split(/(\*\*[^*]+\*\*)/g)
        .map((part, i) =>
          part.startsWith("**") && part.endsWith("**") ? (
            <strong key={i} className="font-semibold text-slate-900">{part.slice(2, -2)}</strong>
          ) : (
            <span key={i}>{part}</span>
          )
        )}
    </>
  );
}

function BotMessage({ msg, onOpenAd, onAsk }) {
  return (
    <div className="max-w-[92%] space-y-2">
      <div className="rounded-2xl rounded-tl-md bg-slate-100 px-3.5 py-2.5 text-[13px] leading-5 text-slate-700">
        <RichText text={msg.text} />
      </div>

      {msg.facts?.length > 0 && (
        <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-xs">
          {msg.facts.map(([label, value]) => (
            <div key={label} className="flex items-start justify-between gap-3 px-3 py-1.5">
              <dt className="shrink-0 text-slate-500">{label}</dt>
              <dd className="text-right font-medium tabular-nums text-slate-800">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {msg.rows?.length > 0 && (
        <ul className="space-y-1">
          {msg.rows.map((r, i) => {
            const clickable = Boolean(r.adId);
            const Tag = clickable ? "button" : "div";
            return (
              <li key={`${r.title}-${i}`}>
                <Tag
                  {...(clickable ? { onClick: () => onOpenAd(String(r.adId)), type: "button" } : {})}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left ${clickable ? "transition hover:border-indigo-300 hover:bg-indigo-50/50" : ""}`}
                >
                  <span className="flex min-w-0 items-start gap-2">
                    {r.state && <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[r.state] || DOT.unknown}`} title={r.state} />}
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-medium text-slate-800" title={r.title}>{r.title}</span>
                      {r.sub && <span className="block truncate text-[11px] text-slate-500" title={r.sub}>{r.sub}</span>}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs font-semibold tabular-nums text-slate-900">{r.value}</span>
                </Tag>
              </li>
            );
          })}
        </ul>
      )}

      {msg.followUps?.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {msg.followUps.map((f) => (
            <button key={f} onClick={() => onAsk(f)} className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-600 transition hover:border-indigo-300 hover:text-indigo-700">
              {f}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdsChatbot({ ads = [], loading = false, onOpenAd = () => {} }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [messages, setMessages] = useState([]);
  const endRef = useRef(null);
  const inputRef = useRef(null);
  const adsRef = useRef(ads); 
  adsRef.current = ads; // always answer from the freshest data

  const chips = useMemo(() => suggestionsFor(ads), [ads]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, thinking, open]);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 50);
  }, [open]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const ask = (question) => {
    const text = String(question || "").trim();
    if (!text || thinking) return;
    setMessages((m) => [...m, { role: "user", text }]);
    setInput("");
    setThinking(true);
    // Tiny delay so the answer feels like a reply, not a flash.
    setTimeout(() => {
      let answer;
      try {
        answer = answerQuestion(text, adsRef.current);
      } catch (err) {
        console.error("[AdsChatbot]", err);
        answer = { text: "Something went wrong while reading the ad data. Try rephrasing the question." };
      }
      setMessages((m) => [...m, { role: "bot", ...answer }]);
      setThinking(false);
    }, 220);
  };

  const openAd = (id) => {
    onOpenAd(id);
    if (typeof window !== "undefined" && window.innerWidth < 640) setOpen(false);
  };

  return (
    <>
      {!open && (
        <button
          onClick={() => setOpen(true)}
          aria-label="Open ads assistant"
          className="fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full bg-black px-4 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-gray-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/40"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />
          </svg>
          Ask about ads
        </button>
      )}

      {open && (
        <section
          role="dialog"
          aria-label="Ads assistant"
          className="fixed inset-x-3 bottom-3 z-40 flex h-[min(620px,calc(100vh-24px))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_60px_-20px_rgba(15,23,42,0.45)] sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[400px]"
        >
          <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900">Ads assistant</h2>
              <p className="truncate text-[11px] text-slate-500">
                {loading ? "Refreshing data…" : `Reading ${ads.length} ads · statuses, tags & budgets`}
              </p>
            </div>
            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button onClick={() => setMessages([])} className="rounded-lg px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-100">Clear</button>
              )}
              <button onClick={() => setOpen(false)} aria-label="Close assistant" className="rounded-lg px-2 py-1 text-base leading-none text-slate-500 hover:bg-slate-100">×</button>
            </div>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {messages.length === 0 && (
              <div className="space-y-3">
                <div className="max-w-[92%] rounded-2xl rounded-tl-md bg-slate-100 px-3.5 py-2.5 text-[13px] leading-5 text-slate-700">
                  Ask me about lead status, tags, follow-ups, budget or any ad or campaign by name.
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {chips.map((c) => (
                    <button key={c} onClick={() => ask(c)} className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 transition hover:border-indigo-300 hover:text-indigo-700">
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m, i) =>
              m.role === "user" ? (
                <div key={i} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-tr-md bg-black px-3.5 py-2 text-[13px] leading-5 text-white">{m.text}</div>
                </div>
              ) : (
                <BotMessage key={i} msg={m} onOpenAd={openAd} onAsk={ask} />
              )
            )}

            {thinking && (
              <div className="flex w-14 items-center justify-center gap-1 rounded-2xl rounded-tl-md bg-slate-100 py-3" aria-label="Assistant is typing">
                {[0, 1, 2].map((d) => (
                  <span key={d} className="h-1.5 w-1.5 animate-pulse rounded-full bg-slate-400" style={{ animationDelay: `${d * 150}ms` }} />
                ))}
              </div>
            )}
            <div ref={endRef} />
          </div>

          <div className="border-t border-slate-100 p-3">
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && ask(input)}
                placeholder="e.g. interested leads in paused ads"
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/15"
              />
              <button
                onClick={() => ask(input)}
                disabled={!input.trim() || thinking}
                className="rounded-xl bg-black px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-gray-900 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Send
              </button>
            </div>
            <p className="mt-1.5 text-[10px] text-slate-400">Answers come from the dashboard data, not live Meta spend. Type “help” for examples.</p>
          </div>
        </section>
      )}
    </>
  );
}