"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Bold,
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  CornerUpLeft,
  ExternalLink,
  Eye,
  FileText,
  Info,
  Italic,
  LayoutGrid,
  ListChecks,
  Loader2,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Send,
  Strikethrough,
  Ticket,
  Trash2,
  Upload,
  Video as VideoIcon,
  X,
} from "lucide-react";
import {
  LANGUAGES,
  LIMITS,
  buildMetaPayload,
  extractVariables,
  sanitizeName,
  validateTemplate,
} from "@/component/waTemplate";
import Image from "next/image";

/* ---------- design tokens (Notion palette + WhatsApp green accent) ---------- */
const ink = "text-[#37352f]";
const muted = "text-[#787774]";
const line = "border-[#e9e9e7]";
const hoverBg = "hover:bg-[#f7f6f3]";
const GREEN = "bg-[#22c55e] text-white";
const inputClass =
  "w-full rounded-md border border-[#e0dfdc] bg-white px-2.5 py-1.5 text-sm text-[#37352f] outline-none transition placeholder:text-[#b4b2ad] focus:border-[#22c55e] focus:ring-2 focus:ring-[#22c55e]/20 disabled:bg-[#f7f6f3] disabled:text-[#9b9a97]";

const newId = () => Math.random().toString(36).slice(2, 9);
const emptyBody = () => ({ text: "", examples: {} });
const emptyButton = (type = "QUICK_REPLY") => ({
  id: newId(),
  type,
  text: "",
  phone: "",
  url: "",
  urlExample: "",
  flowId: "",
});
const emptyCard = () => ({
  id: newId(),
  media: null,
  body: emptyBody(),
  buttons: [emptyButton("URL")],
});
const INITIAL = () => ({
  name: "",
  category: "MARKETING",
  language: "en",
  type: "standard", // standard | carousel | coupon
  header: { format: "NONE", text: "", textExample: "", media: null },
  body: emptyBody(),
  footer: "",
  buttons: [],
  couponCode: "",
  carousel: { mediaFormat: "IMAGE", cards: [emptyCard(), emptyCard()] },
});

const TYPES = [
  ["standard", "Standard", MessageSquare],
  ["carousel", "Carousel", LayoutGrid],
  ["coupon", "Offer with Coupon", Ticket],
];

const BUTTON_TYPES = {
  QUICK_REPLY: { label: "Quick Reply", icon: CornerUpLeft },
  URL: { label: "Visit Website", icon: ExternalLink },
  PHONE_NUMBER: { label: "Call Phone", icon: Phone },
  FLOW: { label: "WhatsApp Flow", icon: ListChecks },
};

const MEDIA = {
  IMAGE: { accept: ".jpg,.jpeg,.png", max: 5, label: "image", hint: "JPEG or PNG, max 5 MB" },
  VIDEO: { accept: ".mp4", max: 16, label: "video", hint: "MP4, max 16 MB" },
  DOCUMENT: { accept: ".pdf", max: 100, label: "document", hint: "PDF, max 100 MB" },
};

/* ---------- API helpers (talk to our own Next.js proxy, never to Greentick directly) ---------- */
async function uploadMedia(file) {
  const fd = new FormData();
  fd.append("image", file);
  const res = await fetch("/api/wa-templates/media", {
    method: "POST",
    credentials: "include",
    body: fd,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) throw new Error(json.message || "Upload failed");
  return json.data; // { handle, publicUrl, originalName, ... }
}

/* ---------- small building blocks ---------- */
function Badge({ children, tone = "gray" }) {
  const tones = {
    gray: "bg-[#e8f1fb] text-[#2b6cb0]",
    red: "bg-[#ef4444] text-white",
  };
  return (
    <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${tones[tone]}`}>
      {children}
    </span>
  );
}

function Section({ title, badge, hint, action, children }) {
  return (
    <section className="space-y-2">
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className={`text-sm font-semibold ${ink}`}>{title}</h3>
            {badge}
          </div>
          {hint && <p className={`text-xs ${muted}`}>{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Label({ children }) {
  return <span className={`mb-1 block text-xs font-medium ${ink}`}>{children}</span>;
}

function Btn({ children, variant = "ghost", className = "", ...props }) {
  const styles = {
    ghost: `${hoverBg} ${muted} hover:text-[#37352f]`,
    outline: `border ${line} ${ink} ${hoverBg}`,
    green: "bg-[#22c55e] text-white hover:bg-[#16a34a] disabled:opacity-50",
  };
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm transition disabled:cursor-not-allowed ${styles[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

function IconBtn({ danger, className = "", ...props }) {
  return (
    <button
      type="button"
      {...props}
      className={`rounded p-1.5 text-[#9b9a97] transition ${
        danger ? "hover:bg-[#ffe2dd] hover:text-[#eb5757]" : "hover:bg-[#efeeec] hover:text-[#37352f]"
      } ${className}`}
    />
  );
}

function Radio({ name, value, current, onChange, children }) {
  return (
    <label className="flex cursor-pointer items-center gap-1.5 text-sm">
      <input
        type="radio"
        name={name}
        checked={current === value}
        onChange={() => onChange(value)}
        className="h-3.5 w-3.5 accent-[#22c55e]"
      />
      {children}
    </label>
  );
}

/* ---------- text editor with WhatsApp formatting + {{variables}} ---------- */
function BodyEditor({ value, onChange, max, rows = 4, placeholder, showFormats = true, label }) {
  const ref = useRef(null);
  const vars = extractVariables(value.text);

  const setText = (text) => onChange({ ...value, text });

  const wrap = (l, r = l) => {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const t = value.text;
    const next = t.slice(0, a) + l + t.slice(a, b) + r + t.slice(b);
    if (next.length > max) return;
    setText(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + l.length, b + l.length);
    });
  };

  const addVariable = () => {
    const el = ref.current;
    const n = (vars.length ? Math.max(...vars) : 0) + 1;
    const token = `{{${n}}}`;
    const t = value.text;
    const pos = el ? el.selectionStart : t.length;
    const next = t.slice(0, pos) + token + t.slice(pos);
    if (next.length > max) return;
    setText(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(pos + token.length, pos + token.length);
    });
  };

  const fmtBtn = "rounded p-1.5 text-[#787774] transition hover:bg-[#efeeec] hover:text-[#37352f]";

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        {label ? <span className={`text-xs ${muted}`}>{label}</span> : <span />}
        <Btn variant="outline" className="!py-1 text-xs" onClick={addVariable}>
          <Plus size={13} className="text-[#22c55e]" /> Add variable {"{{n}}"}
        </Btn>
      </div>

      <div className={`overflow-hidden rounded-md border border-[#e0dfdc] focus-within:border-[#22c55e] focus-within:ring-2 focus-within:ring-[#22c55e]/20`}>
        {showFormats && (
          <div className={`flex items-center gap-0.5 border-b ${line} bg-[#fbfbfa] px-1.5 py-1`}>
            <button type="button" title="Bold" className={fmtBtn} onClick={() => wrap("*")}><Bold size={14} /></button>
            <button type="button" title="Italic" className={fmtBtn} onClick={() => wrap("_")}><Italic size={14} /></button>
            <button type="button" title="Strikethrough" className={fmtBtn} onClick={() => wrap("~")}><Strikethrough size={14} /></button>
            <button type="button" title="Monospace" className={fmtBtn} onClick={() => wrap("```")}><Code2 size={14} /></button>
            <span className={`ml-auto rounded border ${line} bg-white px-1.5 py-0.5 text-[11px] ${muted}`}>
              {value.text.length}/{max}
            </span>
          </div>
        )}
        <textarea
          ref={ref}
          rows={rows}
          maxLength={max}
          value={value.text}
          placeholder={placeholder}
          onChange={(e) => setText(e.target.value)}
          className="block w-full resize-y bg-white px-3 py-2 text-sm text-[#37352f] outline-none placeholder:text-[#b4b2ad]"
        />
      </div>

      {vars.length > 0 && (
        <div className={`space-y-1.5 rounded-md border ${line} bg-[#fbfbfa] p-2.5`}>
          <p className={`text-xs ${muted}`}>Sample values (required by Meta for review)</p>
          {vars.map((n) => (
            <div key={n} className="flex items-center gap-2">
              <code className="w-12 shrink-0 rounded bg-[#f1f0ee] px-1.5 py-0.5 text-center text-xs text-[#eb5757]">{`{{${n}}}`}</code>
              <input
                className={inputClass}
                placeholder={`Sample for {{${n}}}`}
                value={value.examples[n] || ""}
                onChange={(e) =>
                  onChange({ ...value, examples: { ...value.examples, [n]: e.target.value } })
                }
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- media upload (calls /api/wa-templates/media) ---------- */
function MediaUpload({ format, value, onChange }) {
  const cfg = MEDIA[format] || MEDIA.IMAGE;
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");

    if (file.size > cfg.max * 1024 * 1024) {
      setError(`File too large. Max ${cfg.max} MB.`);
      return;
    }
    setBusy(true);
    try {
      onChange(await uploadMedia(file));
    } catch (err) {
      setError(err.message || "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <input ref={inputRef} type="file" accept={cfg.accept} className="hidden" onChange={pick} />

      {value ? (
        <div className={`flex items-center gap-3 rounded-md border ${line} p-2`}>
          <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded bg-[#f1f0ee]">
            {format === "IMAGE" && value.publicUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={value.publicUrl} alt="" className="h-full w-full object-cover" />
            ) : format === "VIDEO" ? (
              <VideoIcon size={20} className={muted} />
            ) : (
              <FileText size={20} className={muted} />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{value.originalName || "Uploaded file"}</p>
            <p className="flex items-center gap-1 text-xs text-[#448361]">
              <Check size={12} /> Uploaded to WhatsApp
            </p>
          </div>
          <Btn variant="outline" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Pencil size={13} />} Replace
          </Btn>
          <IconBtn danger title="Remove" onClick={() => onChange(null)}>
            <Trash2 size={14} />
          </IconBtn>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="flex w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed border-[#c9c8c4] bg-[#fbfbfa] py-6 text-sm text-[#787774] transition hover:border-[#22c55e] hover:bg-[#f0fdf4] hover:text-[#16a34a] disabled:opacity-60"
        >
          {busy ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />}
          <span className="font-medium">{busy ? "Uploading..." : `Upload ${cfg.label}`}</span>
          <span className="text-xs text-[#9b9a97]">{cfg.hint}</span>
        </button>
      )}
      {error && (
        <p className="flex items-center gap-1 text-xs text-[#eb5757]">
          <AlertCircle size={12} /> {error}
        </p>
      )}
    </div>
  );
}

/* ---------- buttons editor ---------- */
function ButtonsEditor({ buttons, types, max, onAdd, onRemove, onChange }) {
  return (
    <div className="space-y-2">
      {buttons.map((b, i) => {
        const urlVars = extractVariables(b.url);
        return (
          <div key={b.id} className={`space-y-2 rounded-md border ${line} p-2.5`}>
            <div className="flex items-center gap-2">
              <select
                className={`${inputClass} !w-40 shrink-0`}
                value={b.type}
                onChange={(e) => onChange(i, { type: e.target.value })}
              >
                {types.map((t) => (
                  <option key={t} value={t}>{BUTTON_TYPES[t].label}</option>
                ))}
              </select>
              <input
                className={inputClass}
                maxLength={LIMITS.buttonText}
                placeholder="Button text"
                value={b.text}
                onChange={(e) => onChange(i, { text: e.target.value })}
              />
              <IconBtn danger title="Remove button" onClick={() => onRemove(i)}>
                <Trash2 size={14} />
              </IconBtn>
            </div>

            {b.type === "PHONE_NUMBER" && (
              <input
                className={inputClass}
                placeholder="Phone with country code, e.g. +919876543210"
                value={b.phone}
                onChange={(e) => onChange(i, { phone: e.target.value })}
              />
            )}

            {b.type === "URL" && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <input
                    className={inputClass}
                    placeholder="https://example.com/offer"
                    value={b.url}
                    onChange={(e) => onChange(i, { url: e.target.value })}
                  />
                  <Btn
                    variant="outline"
                    className="shrink-0 text-xs"
                    disabled={urlVars.length > 0}
                    onClick={() => onChange(i, { url: `${b.url}{{1}}` })}
                  >
                    <Plus size={13} className="text-[#22c55e]" /> {"{{1}}"}
                  </Btn>
                </div>
                {urlVars.length > 0 && (
                  <input
                    className={inputClass}
                    placeholder="Example full URL, e.g. https://example.com/offer/summer"
                    value={b.urlExample}
                    onChange={(e) => onChange(i, { urlExample: e.target.value })}
                  />
                )}
                <p className={`text-[11px] ${muted}`}>One variable allowed, at the end of the URL.</p>
              </div>
            )}

            {b.type === "FLOW" && (
              <input
                className={inputClass}
                placeholder="Flow ID"
                value={b.flowId}
                onChange={(e) => onChange(i, { flowId: e.target.value })}
              />
            )}
          </div>
        );
      })}

      {buttons.length < max && (
        <div className="flex flex-wrap gap-2">
          {types.map((t) => {
            const Icon = BUTTON_TYPES[t].icon;
            return (
              <button
                key={t}
                type="button"
                onClick={() => onAdd(t)}
                className="flex min-w-[130px] flex-1 items-center justify-center gap-1.5 rounded-md border border-dashed border-[#c9c8c4] bg-white px-3 py-2 text-sm text-[#37352f] transition hover:border-[#22c55e] hover:bg-[#f0fdf4]"
              >
                <Plus size={13} className="text-[#22c55e]" />
                <Icon size={13} className={muted} />
                {BUTTON_TYPES[t].label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ---------- live preview ---------- */
const escapeHtml = (v) =>
  String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function waHtml(text, examples = {}) {
  let out = escapeHtml(text);
  out = out
    .replace(/```([\s\S]+?)```/g, "<code>$1</code>")
    .replace(/\*([^*\n]+)\*/g, "<b>$1</b>")
    .replace(/_([^_\n]+)_/g, "<i>$1</i>")
    .replace(/~([^~\n]+)~/g, "<s>$1</s>");
  return out.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => {
    const sample = examples[n];
    return `<span class="rounded bg-[#e3f4ea] px-0.5 text-[#0b6b4d]">${
      sample ? escapeHtml(sample) : `{{${n}}}`
    }</span>`;
  });
}

function PreviewMedia({ format, media }) {
  if (format === "IMAGE")
    return media?.publicUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={media.publicUrl} alt="" className="h-28 w-full rounded object-cover" />
    ) : (
      <div className="flex h-28 w-full items-center justify-center rounded bg-[#e5e7eb] text-[11px] text-[#667781]">Image</div>
    );
  if (format === "VIDEO")
    return (
      <div className="flex h-28 w-full items-center justify-center rounded bg-[#d1d5db] text-[#667781]">
        <VideoIcon size={22} />
      </div>
    );
  return (
    <div className="flex items-center gap-2 rounded bg-[#f0f2f5] px-2 py-2.5 text-[11px] text-[#54656f]">
      <FileText size={16} /> {media?.originalName || "Document.pdf"}
    </div>
  );
}

function PreviewButtons({ buttons = [] }) {
  return buttons.map((b, i) => {
    const Icon =
      b.type === "URL" ? ExternalLink : b.type === "PHONE_NUMBER" ? Phone : b.type === "COPY_CODE" ? Copy : b.type === "FLOW" ? ListChecks : CornerUpLeft;
    return (
      <div key={i} className="mt-1 flex items-center justify-center gap-1.5 rounded-lg bg-white py-1.5 text-[12px] font-medium text-[#027eb5] shadow-[0_1px_0.5px_rgba(11,20,26,.13)]">
        <Icon size={12} />
        {b.type === "COPY_CODE" ? "Copy code" : b.text || "Button"}
      </div>
    );
  });
}

function PhonePreview({ form, payload, cardIndex, setCardIndex }) {
  const isCarousel = form.type === "carousel";
  const comp = (t) => payload.components.find((c) => c.type === t);
  const buttons = comp("BUTTONS")?.buttons || [];
  const footer = comp("FOOTER")?.text;
  const card = form.carousel.cards[Math.min(cardIndex, form.carousel.cards.length - 1)];
  const cardPayload = comp("CAROUSEL")?.cards?.[Math.min(cardIndex, form.carousel.cards.length - 1)];
  const cardButtons = cardPayload?.components?.find((c) => c.type === "BUTTONS")?.buttons || [];
  const empty = !form.body.text.trim() && form.header.format === "NONE" && !isCarousel;

  return (
    <div className="mx-auto w-full max-w-[290px] rounded-[34px] bg-[#1f1f1f] p-2 shadow-[0_12px_32px_rgba(15,15,15,.18)]">
      <div className="flex h-[520px] flex-col overflow-hidden rounded-[27px] bg-[#efeae2]">
        <div className="bg-[#075e54] text-white">
          <div className="flex items-center justify-between px-5 pt-2.5 text-[10px] font-semibold">
            <span>9:41</span>
            <span className="h-4 w-14 rounded-full bg-[#1f1f1f]" aria-hidden="true" />
            <span>100%</span>
          </div>
          <div className="flex items-center gap-2 px-3 pb-2.5 pt-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white"><Image src="/log.webp" height={18} width={18} alt="Grras Solutions Pvt Ltd" /></span>
            <div className="leading-tight">
              <p className="text-xs font-semibold">Grras Solutions Pvt Ltd</p>
              <p className="text-[10px] opacity-80">{isCarousel ? "Carousel Message" : "Template Message"}</p>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-3">
          {empty ? (
            <div className="flex h-full items-center justify-center text-center text-xs text-[#667781]">
              Start building your template
            </div>
          ) : (
            <div className="max-w-[94%] text-[#111b21]">
              <div className="rounded-lg rounded-tl-none bg-white p-1.5 text-[12.5px] leading-[1.45] shadow-[0_1px_0.5px_rgba(11,20,26,.13)]">
                {!isCarousel && form.header.format === "TEXT" && form.header.text && (
                  <p className="px-1 pb-1 font-semibold"
                     dangerouslySetInnerHTML={{ __html: waHtml(form.header.text, { 1: form.header.textExample }) }} />
                )}
                {!isCarousel && ["IMAGE", "VIDEO", "DOCUMENT"].includes(form.header.format) && (
                  <div className="mb-1"><PreviewMedia format={form.header.format} media={form.header.media} /></div>
                )}
                <p className="whitespace-pre-wrap px-1 pb-0.5"
                   dangerouslySetInnerHTML={{ __html: waHtml(form.body.text || "Your message…", form.body.examples) }} />
                {footer && <p className="px-1 pt-1 text-[11px] text-[#667781]">{footer}</p>}
                <p className="px-1 text-right text-[10px] text-[#667781]">9:41</p>
              </div>

              {isCarousel && card && (
                <div className="mt-2 rounded-lg bg-white p-1.5 shadow-[0_1px_0.5px_rgba(11,20,26,.13)]">
                  <PreviewMedia format={form.carousel.mediaFormat} media={card.media} />
                  {card.body.text && (
                    <p className="whitespace-pre-wrap px-1 pt-1.5 text-[12px]"
                       dangerouslySetInnerHTML={{ __html: waHtml(card.body.text, card.body.examples) }} />
                  )}
                  <PreviewButtons buttons={cardButtons} />
                  <div className="mt-2 flex items-center justify-between border-t border-[#eee] pt-1.5 text-[#667781]">
                    <button type="button" disabled={cardIndex === 0} onClick={() => setCardIndex(cardIndex - 1)} className="disabled:opacity-30"><ChevronLeft size={14} /></button>
                    <span className="text-[11px]">{Math.min(cardIndex, form.carousel.cards.length - 1) + 1}/{form.carousel.cards.length}</span>
                    <button type="button" disabled={cardIndex >= form.carousel.cards.length - 1} onClick={() => setCardIndex(cardIndex + 1)} className="disabled:opacity-30"><ChevronRight size={14} /></button>
                  </div>
                </div>
              )}

              {!isCarousel && <PreviewButtons buttons={buttons} />}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 bg-[#f0f2f5] px-3 py-2">
          <div className="h-7 flex-1 rounded-full bg-white" />
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#00a884]"><Send className="h-3 w-3 text-white" /></div>
        </div>
      </div>
    </div>
  );
}

/* ---------- main page ---------- */
export default function AddTemplate({ onBack, onCreated }) {
  const [form, setForm] = useState(INITIAL);
  const [errors, setErrors] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");
  const [cardIndex, setCardIndex] = useState(0);
  const [showPayload, setShowPayload] = useState(false);
  const [copied, setCopied] = useState(false);

  const payload = useMemo(() => buildMetaPayload(form), [form]);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setHeader = (patch) => setForm((f) => ({ ...f, header: { ...f.header, ...patch } }));

  const setType = (type) =>
    setForm((f) => ({ ...f, type, category: type === "standard" ? f.category : "MARKETING" }));

  /* standard / coupon buttons */
  const mainButtons = {
    onAdd: (type) => setForm((f) => ({ ...f, buttons: [...f.buttons, emptyButton(type)] })),
    onRemove: (i) => setForm((f) => ({ ...f, buttons: f.buttons.filter((_, x) => x !== i) })),
    onChange: (i, patch) =>
      setForm((f) => ({ ...f, buttons: f.buttons.map((b, x) => (x === i ? { ...b, ...patch } : b)) })),
  };

  /* carousel */
  const cards = form.carousel.cards;
  const safeIndex = Math.min(cardIndex, cards.length - 1);
  const card = cards[safeIndex];
  const setCarousel = (patch) => setForm((f) => ({ ...f, carousel: { ...f.carousel, ...patch } }));
  const patchCard = (index, patch) =>
    setCarousel({ cards: cards.map((c, i) => (i === index ? { ...c, ...patch } : c)) });

  const addCard = () => {
    if (cards.length >= LIMITS.cardsMax) return;
    // new card copies the button structure (types) of the first card
    const fresh = {
      ...emptyCard(),
      buttons: cards[0].buttons.map((b) => ({ ...emptyButton(b.type) })),
    };
    setCarousel({ cards: [...cards, fresh] });
    setCardIndex(cards.length);
  };
  const duplicateCard = () => {
    if (cards.length >= LIMITS.cardsMax) return;
    const copy = {
      ...card,
      id: newId(),
      body: { text: card.body.text, examples: { ...card.body.examples } },
      buttons: card.buttons.map((b) => ({ ...b, id: newId() })),
    };
    const next = [...cards];
    next.splice(safeIndex + 1, 0, copy);
    setCarousel({ cards: next });
    setCardIndex(safeIndex + 1);
  };
  const removeCard = (index) => {
    if (cards.length <= 1) return;
    setCarousel({ cards: cards.filter((_, i) => i !== index) });
    setCardIndex(Math.max(0, Math.min(cardIndex, cards.length - 2)));
  };

  // Button structure must match on every card: add/remove/type changes apply to all cards.
  const carouselButtons = {
    onAdd: (type) =>
      setCarousel({ cards: cards.map((c) => ({ ...c, buttons: [...c.buttons, emptyButton(type)] })) }),
    onRemove: (i) =>
      setCarousel({ cards: cards.map((c) => ({ ...c, buttons: c.buttons.filter((_, x) => x !== i) })) }),
    onChange: (i, patch) =>
      setCarousel({
        cards: cards.map((c, ci) => ({
          ...c,
          buttons: c.buttons.map((b, x) => {
            if (x !== i) return b;
            const { type, ...rest } = patch;
            return {
              ...b,
              ...(type ? { type } : {}),
              ...(ci === safeIndex ? rest : {}),
            };
          }),
        })),
      }),
  };

  const changeMediaFormat = (mediaFormat) =>
    setCarousel({ mediaFormat, cards: cards.map((c) => ({ ...c, media: null })) });

  const submit = async () => {
    const errs = validateTemplate(form);
    setErrors(errs);
    setNotice("");
    if (errs.length) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/wa-templates", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.message || "Template submission failed");

      setNotice(json.message || "Template submitted for approval");
      setForm(INITIAL());
      setCardIndex(0);
      onCreated?.(json.data);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setErrors([err.message || "Template submission failed"]);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSubmitting(false);
    }
  };

  const copyPayload = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  const isCoupon = form.type === "coupon";
  const isCarousel = form.type === "carousel";

  return (
    <div className={`min-h-screen bg-[#f7f8fa] ${ink}`}>
      {/* Top bar */}
      <div className={`sticky top-0 z-30 flex items-center justify-between border-b ${line} bg-white px-4 py-2`}>
        <div className={`flex items-center gap-1.5 text-sm ${muted}`}>
          {onBack && (
            <IconBtn onClick={onBack} title="Go back"><ArrowLeft size={16} /></IconBtn>
          )}
          <span>Template</span>
          <span>/</span>
          <span className={ink}>Create template</span>
        </div>
        <Btn variant="green" disabled={submitting} onClick={submit}>
          {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
          {submitting ? "Submitting..." : "Submit for approval"}
        </Btn>
      </div>

      <div className="mx-auto grid  gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* ============ Left: form ============ */}
        <div className={`space-y-7 rounded-xl border ${line} bg-white p-5`}>
          {notice && (
            <div className="flex items-center gap-2 rounded-md bg-[#dbeddb] px-3 py-2 text-sm text-[#1c3829]">
              <Check size={15} /> {notice}
              <button type="button" onClick={() => setNotice("")} className="ml-auto"><X size={14} /></button>
            </div>
          )}
          {errors.length > 0 && (
            <div className="rounded-md bg-[#ffe2dd] px-3 py-2.5 text-sm text-[#5d1715]">
              <p className="mb-1 flex items-center gap-1.5 font-medium">
                <AlertCircle size={14} /> Fix {errors.length === 1 ? "this" : `these ${errors.length} issues`} to continue
              </p>
              <ul className="list-disc space-y-0.5 pl-5 text-[13px]">
                {errors.slice(0, 8).map((e, i) => <li key={i}>{e}</li>)}
              </ul>
              {errors.length > 8 && <p className="mt-1 text-xs">…and {errors.length - 8} more</p>}
            </div>
          )}

          {/* Basics */}
          <div className="grid gap-3 sm:grid-cols-[1fr_170px_170px]">
            <label className="block">
              <Label>Template name *</Label>
              <input
                className={inputClass}
                placeholder="e.g., welcome_message"
                value={form.name}
                onChange={(e) => set({ name: sanitizeName(e.target.value) })}
              />
            </label>
            <label className="block">
              <Label>Category</Label>
              <select
                className={inputClass}
                value={isCarousel || isCoupon ? "MARKETING" : form.category}
                disabled={isCarousel || isCoupon}
                onChange={(e) => set({ category: e.target.value })}
              >
                <option value="MARKETING">MARKETING</option>
                <option value="UTILITY">UTILITY</option>
              </select>
            </label>
            <label className="block">
              <Label>Language</Label>
              <select className={inputClass} value={form.language} onChange={(e) => set({ language: e.target.value })}>
                {LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
              </select>
            </label>
          </div>

          {/* Type */}
          <Section title="Template type" hint="Choose the type of template you want to create">
            <div className="flex flex-wrap gap-2">
              {TYPES.map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setType(key)}
                  className={`flex items-center gap-1.5 rounded-md px-3.5 py-2 text-sm font-medium shadow-sm transition ${
                    form.type === key ? GREEN : `border ${line} bg-white ${ink} ${hoverBg}`
                  }`}
                >
                  <Icon size={14} /> {label}
                </button>
              ))}
            </div>
            {(isCarousel || isCoupon) && (
              <p className={`text-xs ${muted}`}>{isCarousel ? "Carousel" : "Coupon"} templates are always submitted as MARKETING.</p>
            )}
          </Section>

          {isCoupon && (
            <div className="flex items-start gap-2 rounded-md border border-[#bfdbfe] bg-[#eff6ff] px-3 py-2.5 text-[13px] text-[#1e40af]">
              <Info size={15} className="mt-0.5 shrink-0" />
              <div>
                <p className="font-medium">Coupon template</p>
                <p className="text-xs">Creates an offer template with a “Copy Code” button so customers can copy the coupon code.</p>
              </div>
            </div>
          )}

          {/* ---------- Carousel ---------- */}
          {isCarousel && (
            <>
              <Section
                title="Main message"
                badge={<Badge tone="red">Required</Badge>}
                hint="Text shown above the cards"
              >
                <BodyEditor
                  value={form.body}
                  onChange={(body) => set({ body })}
                  max={LIMITS.body}
                  rows={4}
                  placeholder="Rare succulents for sale! {{1}}, add these unique plants to your collection..."
                />
              </Section>

              <Section
                title={`Carousel cards (${cards.length}/${LIMITS.cardsMax})`}
                hint={`Display your products — ${LIMITS.cardsMin} to ${LIMITS.cardsMax} cards. All cards must use the same media type and button types.`}
                action={
                  <div className="flex items-center gap-3">
                    <Radio name="cmedia" value="IMAGE" current={form.carousel.mediaFormat} onChange={changeMediaFormat}>Image</Radio>
                    <Radio name="cmedia" value="VIDEO" current={form.carousel.mediaFormat} onChange={changeMediaFormat}>Video</Radio>
                  </div>
                }
              >
                <div className="flex flex-wrap gap-2.5">
                  {cards.map((c, i) => (
                    <div key={c.id} className="relative">
                      <button
                        type="button"
                        onClick={() => setCardIndex(i)}
                        className={`flex h-[96px] w-[96px] flex-col items-center justify-center gap-1 overflow-hidden rounded-lg border bg-white text-xs transition ${
                          i === safeIndex ? "border-[#22c55e] ring-2 ring-[#22c55e]/20" : `${line} hover:border-[#c9c8c4]`
                        }`}
                      >
                        {c.media?.publicUrl && form.carousel.mediaFormat === "IMAGE" ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={c.media.publicUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <>
                            <Upload size={16} className={muted} />
                            <span className={muted}>Card {i + 1}</span>
                            {c.media && <Check size={12} className="text-[#448361]" />}
                          </>
                        )}
                      </button>
                      {cards.length > 1 && (
                        <button
                          type="button"
                          title="Remove card"
                          onClick={() => removeCard(i)}
                          className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-[#e0dfdc] bg-white text-[#787774] shadow-sm hover:text-[#eb5757]"
                        >
                          <X size={11} />
                        </button>
                      )}
                    </div>
                  ))}
                  {cards.length < LIMITS.cardsMax && (
                    <button
                      type="button"
                      onClick={addCard}
                      className="flex h-[96px] w-[96px] flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-[#93c5fd] bg-[#eff6ff] text-xs text-[#2563eb] transition hover:bg-[#dbeafe]"
                    >
                      <Plus size={20} /> Add card
                    </button>
                  )}
                </div>
              </Section>

              {card && (
                <div className={`space-y-6 rounded-lg border ${line} bg-[#fdfdfc] p-4`}>
                  <div className="flex items-center justify-between">
                    <p className="flex items-center gap-2 text-sm font-semibold">
                      <Pencil size={14} className={muted} /> Edit card content — Card {safeIndex + 1}
                    </p>
                    <div className="flex gap-0.5">
                      <IconBtn title="Duplicate card" onClick={duplicateCard}><Copy size={14} /></IconBtn>
                      <IconBtn danger title="Delete card" onClick={() => removeCard(safeIndex)}><Trash2 size={14} /></IconBtn>
                    </div>
                  </div>

                  <Section title="Media" hint={`Upload ${MEDIA[form.carousel.mediaFormat].label} — ${MEDIA[form.carousel.mediaFormat].hint}`}>
                    <MediaUpload
                      key={`${card.id}-${form.carousel.mediaFormat}`}
                      format={form.carousel.mediaFormat}
                      value={card.media}
                      onChange={(media) => patchCard(safeIndex, { media })}
                    />
                  </Section>

                  <Section title="Card content" hint="Optional, but if one card has it every card must">
                    <BodyEditor
                      value={card.body}
                      onChange={(body) => patchCard(safeIndex, { body })}
                      max={LIMITS.cardBody}
                      rows={3}
                      placeholder="Add elegance with the beautiful {{1}} succulent..."
                    />
                  </Section>

                  <Section title="Buttons" hint="Button type must be the same across all carousel cards (1–2 per card).">
                    <ButtonsEditor
                      buttons={card.buttons}
                      types={["QUICK_REPLY", "URL", "PHONE_NUMBER"]}
                      max={LIMITS.cardButtons}
                      {...carouselButtons}
                    />
                  </Section>
                </div>
              )}
            </>
          )}

          {/* ---------- Standard / Coupon ---------- */}
          {!isCarousel && (
            <>
              <Section
                title="Header"
                badge={<Badge>Optional</Badge>}
                hint={isCoupon ? "Add media or text to make your offer stand out" : "Add media or text to make your message stand out"}
              >
                <div className="flex flex-wrap gap-4">
                  {[["NONE", "None"], ["TEXT", "Text"], ["IMAGE", "Image"], ["VIDEO", "Video"], ["DOCUMENT", "Document"]].map(([v, l]) => (
                    <Radio key={v} name="hformat" value={v} current={form.header.format} onChange={(format) => setHeader({ format, media: null })}>
                      {l}
                    </Radio>
                  ))}
                </div>

                {form.header.format === "TEXT" && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        className={inputClass}
                        maxLength={LIMITS.headerText}
                        placeholder="Header text"
                        value={form.header.text}
                        onChange={(e) => setHeader({ text: e.target.value })}
                      />
                      <Btn
                        variant="outline"
                        className="shrink-0 text-xs"
                        disabled={extractVariables(form.header.text).length > 0}
                        onClick={() => setHeader({ text: `${form.header.text} {{1}}`.trim() })}
                      >
                        <Plus size={13} className="text-[#22c55e]" /> {"{{1}}"}
                      </Btn>
                      <span className={`shrink-0 text-xs ${muted}`}>{form.header.text.length}/{LIMITS.headerText}</span>
                    </div>
                    {extractVariables(form.header.text).length > 0 && (
                      <input
                        className={inputClass}
                        placeholder="Sample value for {{1}}"
                        value={form.header.textExample}
                        onChange={(e) => setHeader({ textExample: e.target.value })}
                      />
                    )}
                  </div>
                )}

                {["IMAGE", "VIDEO", "DOCUMENT"].includes(form.header.format) && (
                  <MediaUpload
                    key={form.header.format}
                    format={form.header.format}
                    value={form.header.media}
                    onChange={(media) => setHeader({ media })}
                  />
                )}
              </Section>

              <Section
                title="Body"
                badge={<Badge tone="red">Required</Badge>}
                hint={isCoupon ? "Describe your offer and coupon details" : "Use *bold*, _italic_, ~strikethrough~ or ```monospace```"}
              >
                <BodyEditor
                  value={form.body}
                  onChange={(body) => set({ body })}
                  max={LIMITS.body}
                  rows={5}
                  placeholder={isCoupon ? "e.g., Get 20% off on your next purchase! Use code below at checkout. Offer valid until {{1}}." : "Enter your message body…"}
                />
              </Section>

              <Section title="Footer" badge={<Badge>Optional</Badge>} hint="A short line at the bottom of the message (no variables)">
                <input
                  className={inputClass}
                  maxLength={LIMITS.footer}
                  placeholder={isCoupon ? "e.g., Terms and conditions apply" : "Footer text (optional)"}
                  value={form.footer}
                  onChange={(e) => set({ footer: e.target.value })}
                />
                <p className={`text-right text-[11px] ${muted}`}>{form.footer.length}/{LIMITS.footer}</p>
              </Section>

              {isCoupon && (
                <div className="space-y-2 rounded-lg border border-[#bbf7d0] bg-[#f0fdf4] p-4">
                  <div className="flex items-center gap-2">
                    <Ticket size={15} className="text-[#16a34a]" />
                    <h3 className="text-sm font-semibold">Coupon code</h3>
                    <Badge tone="red">Required</Badge>
                  </div>
                  <p className="text-xs text-[#16a34a]">The code customers will copy. A “Copy Code” button is added automatically as the last button.</p>
                  <label className="block">
                    <Label>Code example</Label>
                    <input
                      className={inputClass}
                      maxLength={LIMITS.couponCode}
                      placeholder="e.g., SAVE20"
                      value={form.couponCode}
                      onChange={(e) => set({ couponCode: e.target.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase() })}
                    />
                  </label>
                  <p className={`text-[11px] ${muted}`}>Example only (letters/numbers, max {LIMITS.couponCode}). The real code is sent per message when you broadcast.</p>
                </div>
              )}

              <Section
                title="Buttons"
                badge={<Badge>Optional</Badge>}
                hint={`Add interactive buttons — up to ${isCoupon ? LIMITS.couponButtons : LIMITS.buttons}.${isCoupon ? " “Copy Code” is added automatically at the end." : ""} Quick replies are grouped before call-to-action buttons.`}
              >
                <ButtonsEditor
                  buttons={form.buttons}
                  types={["QUICK_REPLY", "PHONE_NUMBER", "URL", "FLOW"]}
                  max={isCoupon ? LIMITS.couponButtons : LIMITS.buttons}
                  {...mainButtons}
                />
              </Section>
            </>
          )}
        </div>

        {/* ============ Right: preview ============ */}
        <aside className="space-y-4 lg:sticky lg:top-14 lg:self-start">
          <div className={`rounded-xl border ${line} bg-white p-4`}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <Eye size={15} className="text-[#22c55e]" /> Live preview
              </h3>
              <span className={`rounded border ${line} px-1.5 py-0.5 text-[11px] ${muted}`}>{payload.category}</span>
            </div>
            <PhonePreview form={form} payload={payload} cardIndex={safeIndex} setCardIndex={setCardIndex} />
          </div>

          <div className={`rounded-xl border ${line} bg-white p-4 text-sm`}>
            <p className={`mb-2 flex items-center gap-1.5 text-xs font-medium ${muted}`}><Info size={13} /> Template info</p>
            {[
              ["Name", payload.name || "Untitled"],
              ["Type", TYPES.find((t) => t[0] === form.type)[1]],
              ["Language", form.language],
              ...(isCarousel ? [["Cards", cards.length]] : []),
              ["Components", payload.components.length],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between py-0.5 text-xs">
                <span className={muted}>{k}</span>
                <span className="max-w-[170px] truncate font-medium">{v}</span>
              </div>
            ))}
          </div>

        </aside>
      </div>
    </div>
  );
}