/* Formula engine + helpers for the batch planner sheet. Pure JS, no React. */

export const MAX_ROWS = 5000;
export const MAX_COLS = 78;

/* ----------------------------- addresses ----------------------------- */

const labelCache = [];
export function colLabel(i) {
  if (labelCache[i]) return labelCache[i];
  let s = "";
  let n = i + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return (labelCache[i] = s);
}
export function colIndex(label) {
  let n = 0;
  for (const ch of label.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
}
export const addr = (r, c) => colLabel(c) + (r + 1);
const ADDR_RE = /^([A-Za-z]{1,3})(\d+)$/;
export function parseAddr(a) {
  const m = ADDR_RE.exec(String(a).trim());
  if (!m) return null;
  const r = Number(m[2]) - 1;
  if (r < 0) return null;
  return { r, c: colIndex(m[1]) };
}

/* ------------------------------ errors ------------------------------- */

export class SheetError {
  constructor(code) { this.code = code; }
  toString() { return this.code; }
}
const err = (c) => new SheetError(c);

/* ------------------------- literals & dates -------------------------- */

const NUM_RE = /^[-+]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
const THOU_RE = /^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/;
const PCT_RE = /^[-+]?(\d+\.?\d*|\.\d+)%$/;
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function literal(raw, st) {
  if (typeof raw === "number" || typeof raw === "boolean") return raw;
  raw = String(raw);
  if (st && st.nf === "text") return raw;
  const t = raw.trim();
  if (t === "") return raw;
  if (NUM_RE.test(t)) return Number(t);
  if (THOU_RE.test(t)) return Number(t.replace(/,/g, ""));
  if (PCT_RE.test(t)) return Number(t.slice(0, -1)) / 100;
  const u = t.toUpperCase();
  if (u === "TRUE") return true;
  if (u === "FALSE") return false;
  return raw;
}

const EPOCH = Date.UTC(1899, 11, 30);
export const dateToSerial = (y, m, d) => Math.round((Date.UTC(y, m - 1, d) - EPOCH) / 86400000);
export const serialToParts = (n) => {
  const d = new Date(EPOCH + Math.floor(n) * 86400000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), wd: d.getUTCDay() };
};
const pad = (n, l = 2) => String(n).padStart(l, "0");
export function serialToISO(n) {
  const p = serialToParts(n);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}
function todaySerial() {
  const t = new Date();
  return dateToSerial(t.getFullYear(), t.getMonth() + 1, t.getDate());
}

/* ----------------------------- coercion ------------------------------ */

const generalNum = (v) => String(parseFloat(v.toPrecision(12)));

function toNum(v) {
  if (v === null || v === undefined) return 0;
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v instanceof SheetError) throw v;
  if (typeof v === "string") {
    const t = v.trim();
    if (t === "") return 0;
    const l = literal(v);
    if (typeof l === "number") return l;
    const m = ISO_RE.exec(t);
    if (m) return dateToSerial(+m[1], +m[2], +m[3]);
    throw err("#VALUE!");
  }
  throw err("#VALUE!");
}
function toStr(v) {
  if (v === null || v === undefined) return "";
  if (v instanceof SheetError) throw v;
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (typeof v === "number") return generalNum(v);
  return String(v);
}
function toBool(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (v instanceof SheetError) throw v;
  const u = String(v).trim().toUpperCase();
  if (u === "TRUE") return true;
  if (u === "FALSE") return false;
  throw err("#VALUE!");
}
function cmp(a, b) {
  const rank = (v) => (v === null ? 0 : typeof v === "number" ? 1 : typeof v === "string" ? 2 : 3);
  if (a === null) a = typeof b === "string" ? "" : typeof b === "boolean" ? false : 0;
  if (b === null) b = typeof a === "string" ? "" : typeof a === "boolean" ? false : 0;
  const ra = rank(a), rb = rank(b);
  if (ra !== rb) return ra < rb ? -1 : 1;
  if (typeof a === "string") { a = a.toLowerCase(); b = b.toLowerCase(); }
  return a < b ? -1 : a > b ? 1 : 0;
}

/* ------------------------------ tokenizer ---------------------------- */

function tokenize(src) {
  const toks = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '"') {
      let j = i + 1, s = "";
      while (j < n) {
        if (src[j] === '"') { if (src[j + 1] === '"') { s += '"'; j += 2; continue; } break; }
        s += src[j++];
      }
      if (j >= n) throw new Error("unterminated string");
      toks.push({ t: "str", v: s });
      i = j + 1;
      continue;
    }
    let rest = src.slice(i);
    let m;
    if (/[0-9.]/.test(ch)) {
      m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(rest);
      if (m) { toks.push({ t: "num", v: parseFloat(m[0]) }); i += m[0].length; continue; }
    }
    if (ch === "#") {
      m = /^#(REF!|DIV\/0!|VALUE!|NAME\?|N\/A|NUM!)/i.exec(rest);
      if (m) { toks.push({ t: "err", v: m[0].toUpperCase() }); i += m[0].length; continue; }
      throw new Error("bad token");
    }
    let sheet = null;
    m = /^('(?:[^']|'')+'|[A-Za-z_][A-Za-z0-9_.]*)!/.exec(rest);
    if (m) {
      sheet = m[1].startsWith("'") ? m[1].slice(1, -1).replace(/''/g, "'") : m[1];
      i += m[0].length;
      rest = src.slice(i);
    }
    m = /^\$?([A-Za-z]{1,3}):\$?([A-Za-z]{1,3})(?![A-Za-z0-9_(])/.exec(rest);
    if (m) {
      toks.push({ t: "colrng", sheet, c1: colIndex(m[1]), c2: colIndex(m[2]) });
      i += m[0].length;
      continue;
    }
    m = /^(\$?)([A-Za-z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_(])/.exec(rest);
    if (m) {
      toks.push({ t: "ref", sheet, c: colIndex(m[2]), r: Number(m[4]) - 1 });
      i += m[0].length;
      continue;
    }
    if (sheet) throw new Error("bad sheet ref");
    m = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(rest);
    if (m) {
      i += m[0].length;
      toks.push({ t: src[i] === "(" ? "func" : "id", v: m[0].toUpperCase() });
      continue;
    }
    const two = src.slice(i, i + 2);
    if (two === "<>" || two === "<=" || two === ">=") { toks.push({ t: "op", v: two }); i += 2; continue; }
    if ("+-*/^&=<>(),;:%".includes(ch)) { toks.push({ t: "op", v: ch }); i++; continue; }
    throw new Error("bad token");
  }
  return toks;
}

/* ------------------------------- parser ------------------------------ */

function parse(tokens) {
  let p = 0;
  const peek = () => tokens[p];
  const isOp = (v) => tokens[p] && tokens[p].t === "op" && tokens[p].v === v;
  const CMP = ["=", "<>", "<", ">", "<=", ">="];

  function parseCompare() {
    let a = parseConcat();
    while (peek() && peek().t === "op" && CMP.includes(peek().v)) {
      const op = tokens[p++].v;
      a = { k: "bin", op, a, b: parseConcat() };
    }
    return a;
  }
  function parseConcat() {
    let a = parseAdd();
    while (isOp("&")) { p++; a = { k: "bin", op: "&", a, b: parseAdd() }; }
    return a;
  }
  function parseAdd() {
    let a = parseMul();
    while (isOp("+") || isOp("-")) { const op = tokens[p++].v; a = { k: "bin", op, a, b: parseMul() }; }
    return a;
  }
  function parseMul() {
    let a = parsePow();
    while (isOp("*") || isOp("/")) { const op = tokens[p++].v; a = { k: "bin", op, a, b: parsePow() }; }
    return a;
  }
  function parsePow() {
    let a = parseUnary();
    while (isOp("^")) { p++; a = { k: "bin", op: "^", a, b: parseUnary() }; }
    return a;
  }
  function parseUnary() {
    if (isOp("-") || isOp("+")) { const op = tokens[p++].v; return { k: "un", op, a: parseUnary() }; }
    return parsePostfix();
  }
  function parsePostfix() {
    let a = parsePrimary();
    while (isOp("%")) { p++; a = { k: "pct", a }; }
    return a;
  }
  function parsePrimary() {
    const tok = tokens[p++];
    if (!tok) throw new Error("unexpected end");
    switch (tok.t) {
      case "num": return { k: "num", v: tok.v };
      case "str": return { k: "str", v: tok.v };
      case "err": return { k: "err", v: tok.v };
      case "id":
        if (tok.v === "TRUE") return { k: "bool", v: true };
        if (tok.v === "FALSE") return { k: "bool", v: false };
        return { k: "err", v: "#NAME?" };
      case "func": {
        if (!isOp("(")) throw new Error("expected (");
        p++;
        const args = [];
        if (isOp(")")) { p++; return { k: "call", name: tok.v, args }; }
        for (;;) {
          if (isOp(",") || isOp(";") || isOp(")")) args.push({ k: "blank" });
          else args.push(parseCompare());
          if (isOp(",") || isOp(";")) { p++; continue; }
          if (isOp(")")) { p++; break; }
          throw new Error("expected , or )");
        }
        return { k: "call", name: tok.v, args };
      }
      case "ref": {
        if (isOp(":")) {
          p++;
          const t2 = tokens[p++];
          if (!t2 || t2.t !== "ref") throw new Error("bad range");
          return { k: "rng", sheet: tok.sheet, r1: Math.min(tok.r, t2.r), r2: Math.max(tok.r, t2.r), c1: Math.min(tok.c, t2.c), c2: Math.max(tok.c, t2.c) };
        }
        return { k: "ref", sheet: tok.sheet, r: tok.r, c: tok.c };
      }
      case "colrng":
        return { k: "rng", sheet: tok.sheet, r1: 0, r2: Infinity, c1: Math.min(tok.c1, tok.c2), c2: Math.max(tok.c1, tok.c2) };
      case "op":
        if (tok.v === "(") {
          const e = parseCompare();
          if (!isOp(")")) throw new Error("expected )");
          p++;
          return e;
        }
      // fallthrough
      default:
        throw new Error("unexpected token");
    }
  }
  const ast = parseCompare();
  if (p < tokens.length) throw new Error("unexpected token");
  return ast;
}

const astCache = new Map();
function compile(src) {
  let c = astCache.get(src);
  if (c === undefined) {
    try { c = parse(tokenize(src)); } catch (e) { c = e instanceof Error ? e : new Error("parse"); }
    if (astCache.size > 5000) astCache.clear();
    astCache.set(src, c);
  }
  if (c instanceof Error) throw err("#ERROR!");
  return c;
}

/* ---------------------------- evaluation ----------------------------- */

const isRange = (v) => v && v.isRange === true;

function scalar(v, ctx) {
  if (isRange(v)) {
    if (v.r1 === v.r2 && v.c1 === v.c2) {
      const x = ctx.get(v.sheet, v.r1, v.c1);
      if (x instanceof SheetError) throw x;
      return x;
    }
    throw err("#VALUE!");
  }
  return v;
}

function bounds(rg) {
  return {
    r1: rg.r1,
    r2: Math.min(rg.r2, rg.sheet.rows - 1),
    c1: rg.c1,
    c2: Math.min(rg.c2, rg.sheet.cols - 1),
  };
}
function rangeGrid(rg, ctx) {
  const b = bounds(rg);
  const out = [];
  for (let r = b.r1; r <= b.r2; r++) {
    const row = [];
    for (let c = b.c1; c <= b.c2; c++) row.push(ctx.get(rg.sheet, r, c));
    out.push(row);
  }
  return out;
}
const flatRange = (rg, ctx) => rangeGrid(rg, ctx).flat();

function flat(args, ctx) {
  const out = [];
  for (const a of args) {
    if (isRange(a)) out.push(...flatRange(a, ctx));
    else out.push(a);
  }
  return out;
}
function nums(args, ctx) {
  const out = [];
  for (const a of args) {
    if (isRange(a)) {
      for (const v of flatRange(a, ctx)) {
        if (v instanceof SheetError) throw v;
        if (typeof v === "number") out.push(v);
      }
    } else out.push(toNum(a));
  }
  return out;
}
const arg = (a, i, ctx) => toNum(scalar(a[i], ctx));
const argS = (a, i, ctx) => toStr(scalar(a[i], ctx));

function makeCrit(crit) {
  if (typeof crit === "number" || typeof crit === "boolean") return (v) => v !== null && cmp(v, crit) === 0;
  let s = String(crit ?? "");
  let op = "=";
  const m = /^(<=|>=|<>|<|>|=)/.exec(s);
  if (m) { op = m[1]; s = s.slice(op.length); }
  const num = s.trim() !== "" && NUM_RE.test(s.trim()) ? Number(s) : null;
  const wild = /[*?]/.test(s);
  const rx = wild ? new RegExp("^" + s.toLowerCase().replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$") : null;
  return (v) => {
    if (v instanceof SheetError) return false;
    if (num !== null) {
      if (typeof v !== "number") return op === "<>";
      switch (op) {
        case "=": return v === num; case "<>": return v !== num;
        case "<": return v < num; case ">": return v > num;
        case "<=": return v <= num; default: return v >= num;
      }
    }
    if (s === "") {
      if (op === "=") return v === null || v === "";
      if (op === "<>") return !(v === null || v === "");
    }
    const t = v === null ? "" : typeof v === "string" ? v : toStr(v);
    const a = t.toLowerCase(), b = s.toLowerCase();
    switch (op) {
      case "=": return rx ? rx.test(a) : a === b;
      case "<>": return rx ? !rx.test(a) : a !== b;
      case "<": return a < b; case ">": return a > b;
      case "<=": return a <= b; default: return a >= b;
    }
  };
}

function fixedFmt(n, dp, thousands) {
  const s = Math.abs(n).toFixed(dp);
  let [i, f] = s.split(".");
  if (thousands) i = i.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (n < 0 && Number(s) !== 0 ? "-" : "") + i + (f ? "." + f : "");
}
function textFmt(v, fmt) {
  if (typeof v === "string" && !NUM_RE.test(v.trim()) && !ISO_RE.test(v.trim())) return v;
  const n = toNum(v);
  const f = String(fmt);
  if (/[ymd]/i.test(f) && !/[0#]/.test(f)) {
    const p = serialToParts(n);
    return f.replace(/yyyy/gi, p.y).replace(/yy/gi, String(p.y).slice(-2)).replace(/mm/gi, pad(p.m)).replace(/dd/gi, pad(p.d));
  }
  const dp = (f.split(".")[1] || "").replace(/[^0#]/g, "").length;
  if (f.includes("%")) return fixedFmt(n * 100, dp, false) + "%";
  return fixedFmt(n, dp, f.includes(","));
}

function lookupTable(args, i, ctx) {
  const rg = args[i];
  if (!isRange(rg)) throw err("#VALUE!");
  return rangeGrid(rg, ctx);
}

const FN = {
  SUM: (a, ctx) => nums(a, ctx).reduce((x, y) => x + y, 0),
  AVERAGE: (a, ctx) => { const n = nums(a, ctx); if (!n.length) throw err("#DIV/0!"); return n.reduce((x, y) => x + y, 0) / n.length; },
  MIN: (a, ctx) => { const n = nums(a, ctx); return n.length ? Math.min(...n) : 0; },
  MAX: (a, ctx) => { const n = nums(a, ctx); return n.length ? Math.max(...n) : 0; },
  PRODUCT: (a, ctx) => nums(a, ctx).reduce((x, y) => x * y, 1),
  MEDIAN: (a, ctx) => {
    const n = nums(a, ctx).sort((x, y) => x - y);
    if (!n.length) throw err("#NUM!");
    const m = n.length >> 1;
    return n.length % 2 ? n[m] : (n[m - 1] + n[m]) / 2;
  },
  LARGE: (a, ctx) => { const n = nums([a[0]], ctx).sort((x, y) => y - x); const k = arg(a, 1, ctx); if (k < 1 || k > n.length) throw err("#NUM!"); return n[k - 1]; },
  SMALL: (a, ctx) => { const n = nums([a[0]], ctx).sort((x, y) => x - y); const k = arg(a, 1, ctx); if (k < 1 || k > n.length) throw err("#NUM!"); return n[k - 1]; },
  COUNT: (a, ctx) => {
    let k = 0;
    for (const x of a) {
      if (isRange(x)) { for (const v of flatRange(x, ctx)) if (typeof v === "number") k++; }
      else { try { toNum(x); if (x !== null) k++; } catch { /* not numeric */ } }
    }
    return k;
  },
  COUNTA: (a, ctx) => flat(a, ctx).filter((v) => v !== null).length,
  COUNTBLANK: (a, ctx) => flat(a, ctx).filter((v) => v === null || v === "").length,
  ABS: (a, ctx) => Math.abs(arg(a, 0, ctx)),
  SIGN: (a, ctx) => Math.sign(arg(a, 0, ctx)),
  INT: (a, ctx) => Math.floor(arg(a, 0, ctx)),
  TRUNC: (a, ctx) => { const d = a[1] === undefined ? 0 : arg(a, 1, ctx); const f = 10 ** d; return Math.trunc(arg(a, 0, ctx) * f) / f; },
  ROUND: (a, ctx) => { const d = a[1] === undefined ? 0 : arg(a, 1, ctx); const f = 10 ** d; const x = arg(a, 0, ctx); return (Math.sign(x) * Math.round(Math.abs(x) * f + 1e-9)) / f; },
  ROUNDUP: (a, ctx) => { const d = a[1] === undefined ? 0 : arg(a, 1, ctx); const f = 10 ** d; const x = arg(a, 0, ctx); return (Math.sign(x) * Math.ceil(Math.abs(x) * f - 1e-9)) / f; },
  ROUNDDOWN: (a, ctx) => { const d = a[1] === undefined ? 0 : arg(a, 1, ctx); const f = 10 ** d; const x = arg(a, 0, ctx); return (Math.sign(x) * Math.floor(Math.abs(x) * f + 1e-9)) / f; },
  CEILING: (a, ctx) => { const s = arg(a, 1, ctx) || 1; return Math.ceil(arg(a, 0, ctx) / s) * s; },
  FLOOR: (a, ctx) => { const s = arg(a, 1, ctx) || 1; return Math.floor(arg(a, 0, ctx) / s) * s; },
  MOD: (a, ctx) => { const d = arg(a, 1, ctx); if (d === 0) throw err("#DIV/0!"); const x = arg(a, 0, ctx); return x - d * Math.floor(x / d); },
  POWER: (a, ctx) => Math.pow(arg(a, 0, ctx), arg(a, 1, ctx)),
  SQRT: (a, ctx) => { const x = arg(a, 0, ctx); if (x < 0) throw err("#NUM!"); return Math.sqrt(x); },
  EXP: (a, ctx) => Math.exp(arg(a, 0, ctx)),
  LN: (a, ctx) => { const x = arg(a, 0, ctx); if (x <= 0) throw err("#NUM!"); return Math.log(x); },
  LOG: (a, ctx) => { const x = arg(a, 0, ctx); if (x <= 0) throw err("#NUM!"); return Math.log(x) / Math.log(a[1] === undefined ? 10 : arg(a, 1, ctx)); },
  LOG10: (a, ctx) => { const x = arg(a, 0, ctx); if (x <= 0) throw err("#NUM!"); return Math.log10(x); },
  PI: () => Math.PI,
  RAND: () => Math.random(),
  RANDBETWEEN: (a, ctx) => { const lo = Math.ceil(arg(a, 0, ctx)), hi = Math.floor(arg(a, 1, ctx)); return lo + Math.floor(Math.random() * (hi - lo + 1)); },
  SUMPRODUCT: (a, ctx) => {
    const arrs = a.map((x) => flat([x], ctx).map((v) => (typeof v === "number" ? v : 0)));
    const len = arrs[0]?.length || 0;
    if (arrs.some((x) => x.length !== len)) throw err("#VALUE!");
    let s = 0;
    for (let i = 0; i < len; i++) s += arrs.reduce((p, x) => p * x[i], 1);
    return s;
  },
  SUMIF: (a, ctx) => {
    const test = makeCrit(scalar(a[1], ctx));
    const rng = flat([a[0]], ctx), sum = a[2] ? flat([a[2]], ctx) : rng;
    let s = 0;
    rng.forEach((v, i) => { if (test(v) && typeof sum[i] === "number") s += sum[i]; });
    return s;
  },
  COUNTIF: (a, ctx) => { const test = makeCrit(scalar(a[1], ctx)); return flat([a[0]], ctx).filter(test).length; },
  AVERAGEIF: (a, ctx) => {
    const test = makeCrit(scalar(a[1], ctx));
    const rng = flat([a[0]], ctx), avg = a[2] ? flat([a[2]], ctx) : rng;
    const hits = [];
    rng.forEach((v, i) => { if (test(v) && typeof avg[i] === "number") hits.push(avg[i]); });
    if (!hits.length) throw err("#DIV/0!");
    return hits.reduce((x, y) => x + y, 0) / hits.length;
  },
  COUNTIFS: (a, ctx) => {
    const sets = [];
    for (let i = 0; i + 1 < a.length; i += 2) sets.push([flat([a[i]], ctx), makeCrit(scalar(a[i + 1], ctx))]);
    const len = sets[0]?.[0].length || 0;
    let k = 0;
    for (let i = 0; i < len; i++) if (sets.every(([r, t]) => t(r[i]))) k++;
    return k;
  },
  SUMIFS: (a, ctx) => {
    const sum = flat([a[0]], ctx);
    const sets = [];
    for (let i = 1; i + 1 < a.length; i += 2) sets.push([flat([a[i]], ctx), makeCrit(scalar(a[i + 1], ctx))]);
    let s = 0;
    sum.forEach((v, i) => { if (typeof v === "number" && sets.every(([r, t]) => t(r[i]))) s += v; });
    return s;
  },
  AND: (a, ctx) => flat(a, ctx).filter((v) => v !== null && v !== "").every((v) => toBool(v)),
  OR: (a, ctx) => flat(a, ctx).filter((v) => v !== null && v !== "").some((v) => toBool(v)),
  NOT: (a, ctx) => !toBool(scalar(a[0], ctx)),
  TRUE: () => true,
  FALSE: () => false,
  CHOOSE: (a, ctx) => { const i = Math.floor(arg(a, 0, ctx)); if (i < 1 || i >= a.length) throw err("#VALUE!"); return scalar(a[i], ctx); },
  CONCAT: (a, ctx) => flat(a, ctx).map(toStr).join(""),
  CONCATENATE: (a, ctx) => flat(a, ctx).map(toStr).join(""),
  TEXTJOIN: (a, ctx) => {
    const d = argS(a, 0, ctx), skip = toBool(scalar(a[1], ctx));
    return flat(a.slice(2), ctx).filter((v) => !(skip && (v === null || v === ""))).map(toStr).join(d);
  },
  LEN: (a, ctx) => argS(a, 0, ctx).length,
  UPPER: (a, ctx) => argS(a, 0, ctx).toUpperCase(),
  LOWER: (a, ctx) => argS(a, 0, ctx).toLowerCase(),
  PROPER: (a, ctx) => argS(a, 0, ctx).toLowerCase().replace(/(^|[^a-z0-9])([a-z])/g, (_, p, ch) => p + ch.toUpperCase()),
  TRIM: (a, ctx) => argS(a, 0, ctx).trim().replace(/\s+/g, " "),
  LEFT: (a, ctx) => argS(a, 0, ctx).slice(0, a[1] === undefined ? 1 : Math.max(0, arg(a, 1, ctx))),
  RIGHT: (a, ctx) => { const s = argS(a, 0, ctx); const n = a[1] === undefined ? 1 : Math.max(0, arg(a, 1, ctx)); return n === 0 ? "" : s.slice(-n); },
  MID: (a, ctx) => { const s = argS(a, 0, ctx); const st = arg(a, 1, ctx); if (st < 1) throw err("#VALUE!"); return s.substr(st - 1, Math.max(0, arg(a, 2, ctx))); },
  FIND: (a, ctx) => { const i = argS(a, 1, ctx).indexOf(argS(a, 0, ctx), a[2] === undefined ? 0 : arg(a, 2, ctx) - 1); if (i < 0) throw err("#VALUE!"); return i + 1; },
  SEARCH: (a, ctx) => { const i = argS(a, 1, ctx).toLowerCase().indexOf(argS(a, 0, ctx).toLowerCase(), a[2] === undefined ? 0 : arg(a, 2, ctx) - 1); if (i < 0) throw err("#VALUE!"); return i + 1; },
  SUBSTITUTE: (a, ctx) => { const s = argS(a, 0, ctx), f = argS(a, 1, ctx), t = argS(a, 2, ctx); return f === "" ? s : s.split(f).join(t); },
  REPT: (a, ctx) => argS(a, 0, ctx).repeat(Math.max(0, arg(a, 1, ctx))),
  EXACT: (a, ctx) => argS(a, 0, ctx) === argS(a, 1, ctx),
  VALUE: (a, ctx) => toNum(scalar(a[0], ctx)),
  TEXT: (a, ctx) => textFmt(scalar(a[0], ctx), argS(a, 1, ctx)),
  TODAY: () => todaySerial(),
  NOW: () => { const t = new Date(); return todaySerial() + (t.getHours() * 3600 + t.getMinutes() * 60 + t.getSeconds()) / 86400; },
  DATE: (a, ctx) => dateToSerial(arg(a, 0, ctx), arg(a, 1, ctx), arg(a, 2, ctx)),
  YEAR: (a, ctx) => serialToParts(arg(a, 0, ctx)).y,
  MONTH: (a, ctx) => serialToParts(arg(a, 0, ctx)).m,
  DAY: (a, ctx) => serialToParts(arg(a, 0, ctx)).d,
  WEEKDAY: (a, ctx) => serialToParts(arg(a, 0, ctx)).wd + 1,
  DATEVALUE: (a, ctx) => { const m = ISO_RE.exec(argS(a, 0, ctx).trim()); if (!m) throw err("#VALUE!"); return dateToSerial(+m[1], +m[2], +m[3]); },
  DAYS: (a, ctx) => arg(a, 0, ctx) - arg(a, 1, ctx),
  ISBLANK: (a, ctx) => { const v = isRange(a[0]) ? ctx.get(a[0].sheet, a[0].r1, a[0].c1) : a[0]; return v === null; },
  ISNUMBER: (a, ctx) => typeof scalar(a[0], ctx) === "number",
  ISTEXT: (a, ctx) => { const v = scalar(a[0], ctx); return typeof v === "string"; },
  ROW: (a, ctx) => (a[0] ? (isRange(a[0]) ? a[0].r1 + 1 : 1) : ctx.cur.r + 1),
  COLUMN: (a, ctx) => (a[0] ? (isRange(a[0]) ? a[0].c1 + 1 : 1) : ctx.cur.c + 1),
  ROWS: (a) => { const b = bounds(a[0]); return b.r2 - b.r1 + 1; },
  COLUMNS: (a) => { const b = bounds(a[0]); return b.c2 - b.c1 + 1; },
  VLOOKUP: (a, ctx) => {
    const key = scalar(a[0], ctx), grid = lookupTable(a, 1, ctx), col = arg(a, 2, ctx);
    const approx = a[3] === undefined ? true : toBool(scalar(a[3], ctx));
    if (col < 1 || col > (grid[0]?.length || 0)) throw err("#REF!");
    if (!approx) {
      const row = grid.find((r) => r[0] !== null && cmp(r[0], key) === 0);
      if (!row) throw err("#N/A");
      if (row[col - 1] instanceof SheetError) throw row[col - 1];
      return row[col - 1];
    }
    let best = null;
    for (const r of grid) if (r[0] !== null && cmp(r[0], key) <= 0) best = r; else if (r[0] !== null) break;
    if (!best) throw err("#N/A");
    return best[col - 1];
  },
  HLOOKUP: (a, ctx) => {
    const key = scalar(a[0], ctx), grid = lookupTable(a, 1, ctx), row = arg(a, 2, ctx);
    if (row < 1 || row > grid.length) throw err("#REF!");
    const ci = (grid[0] || []).findIndex((v) => v !== null && cmp(v, key) === 0);
    if (ci < 0) throw err("#N/A");
    return grid[row - 1][ci];
  },
  INDEX: (a, ctx) => {
    const grid = lookupTable(a, 0, ctx);
    let r = a[1] === undefined ? 1 : arg(a, 1, ctx);
    let c = a[2] === undefined ? 1 : arg(a, 2, ctx);
    if (grid.length === 1 && a[2] === undefined) { c = r; r = 1; }
    if (r < 1 || c < 1 || r > grid.length || c > (grid[0]?.length || 0)) throw err("#REF!");
    return grid[r - 1][c - 1];
  },
  MATCH: (a, ctx) => {
    const key = scalar(a[0], ctx), list = flat([a[1]], ctx);
    const type = a[2] === undefined ? 1 : arg(a, 2, ctx);
    if (type === 0) {
      const i = list.findIndex((v) => v !== null && (typeof key === "string" && /[*?]/.test(key) ? makeCrit(key)(v) : cmp(v, key) === 0));
      if (i < 0) throw err("#N/A");
      return i + 1;
    }
    let best = -1;
    list.forEach((v, i) => { if (v !== null && (type > 0 ? cmp(v, key) <= 0 : cmp(v, key) >= 0)) best = i; });
    if (best < 0) throw err("#N/A");
    return best + 1;
  },
  XLOOKUP: (a, ctx) => {
    const key = scalar(a[0], ctx), look = flat([a[1]], ctx), ret = flat([a[2]], ctx);
    const i = look.findIndex((v) => v !== null && cmp(v, key) === 0);
    if (i < 0) { if (a[3] !== undefined) return scalar(a[3], ctx); throw err("#N/A"); }
    return ret[i] ?? null;
  },
};

function callFn(n, ctx) {
  const name = n.name;
  if (name === "IF") {
    const c = toBool(scalar(evalNode(n.args[0], ctx), ctx));
    const branch = c ? n.args[1] : n.args[2];
    if (!branch) return c;
    return evalNode(branch, ctx);
  }
  if (name === "IFERROR" || name === "IFNA") {
    try { return scalar(evalNode(n.args[0], ctx), ctx); }
    catch (e) {
      if (e instanceof SheetError) return n.args[1] ? scalar(evalNode(n.args[1], ctx), ctx) : "";
      throw e;
    }
  }
  if (name === "IFS") {
    for (let i = 0; i + 1 < n.args.length; i += 2) {
      if (toBool(scalar(evalNode(n.args[i], ctx), ctx))) return evalNode(n.args[i + 1], ctx);
    }
    throw err("#N/A");
  }
  if (name === "ISERROR" || name === "ISERR") {
    try { scalar(evalNode(n.args[0], ctx), ctx); return false; }
    catch (e) { if (e instanceof SheetError) return true; throw e; }
  }
  const fn = FN[name];
  if (!fn) throw err("#NAME?");
  const args = n.args.map((x) => (x.k === "blank" ? undefined : evalNode(x, ctx)));
  if (["VLOOKUP", "HLOOKUP", "INDEX", "MATCH", "ROWS", "COLUMNS", "ROW", "COLUMN", "ISBLANK"].includes(name)) {
    // these inspect the range object itself; fine
  }
  const out = fn(args, ctx);
  if (typeof out === "number" && !Number.isFinite(out)) throw err("#NUM!");
  return out;
}

function evalNode(n, ctx) {
  switch (n.k) {
    case "num": case "str": case "bool": return n.v;
    case "blank": return null;
    case "err": throw err(n.v);
    case "ref": {
      const sh = n.sheet ? ctx.byName(n.sheet) : ctx.sheet;
      if (!sh || n.r < 0 || n.c < 0) throw err("#REF!");
      const v = ctx.get(sh, n.r, n.c);
      if (v instanceof SheetError) throw v;
      return v;
    }
    case "rng": {
      const sh = n.sheet ? ctx.byName(n.sheet) : ctx.sheet;
      if (!sh) throw err("#REF!");
      return { isRange: true, sheet: sh, r1: n.r1, r2: n.r2, c1: n.c1, c2: n.c2 };
    }
    case "un": {
      const v = scalar(evalNode(n.a, ctx), ctx);
      const x = toNum(v);
      return n.op === "-" ? -x : x;
    }
    case "pct": return toNum(scalar(evalNode(n.a, ctx), ctx)) / 100;
    case "bin": {
      const a = scalar(evalNode(n.a, ctx), ctx);
      const b = scalar(evalNode(n.b, ctx), ctx);
      switch (n.op) {
        case "+": return toNum(a) + toNum(b);
        case "-": return toNum(a) - toNum(b);
        case "*": return toNum(a) * toNum(b);
        case "/": { const d = toNum(b); if (d === 0) throw err("#DIV/0!"); return toNum(a) / d; }
        case "^": { const x = Math.pow(toNum(a), toNum(b)); if (!Number.isFinite(x)) throw err("#NUM!"); return x; }
        case "&": return toStr(a) + toStr(b);
        case "=": return cmp(a, b) === 0;
        case "<>": return cmp(a, b) !== 0;
        case "<": return cmp(a, b) < 0;
        case ">": return cmp(a, b) > 0;
        case "<=": return cmp(a, b) <= 0;
        default: return cmp(a, b) >= 0;
      }
    }
    case "call": return callFn(n, ctx);
    default: throw err("#ERROR!");
  }
}

/* Creates an evaluator over a snapshot of sheets. Values are computed lazily and cached. */
export function createEvaluator(sheets) {
  const byNameMap = new Map();
  for (const s of sheets) byNameMap.set(s.name.toLowerCase(), s);
  const cache = new Map();
  const stack = new Set();
  const ctxBase = { byName: (n) => byNameMap.get(String(n).toLowerCase()) };

  function get(sheet, r, c) {
    const a = addr(r, c);
    const raw = sheet.cells[a];
    if (raw === undefined || raw === null) return null;
    if (typeof raw !== "string") return raw;
    if (raw.length < 2 || raw.charCodeAt(0) !== 61) return literal(raw, sheet.styles && sheet.styles[a]);
    const key = sheet.id + "|" + a;
    if (cache.has(key)) return cache.get(key);
    if (stack.has(key)) return err("#CYCLE!");
    stack.add(key);
    let val;
    try {
      const ast = compile(raw.slice(1));
      const ctx = { ...ctxBase, sheet, cur: { r, c }, get };
      val = evalNode(ast, ctx);
      if (isRange(val)) val = scalar(val, ctx);
      if (val === undefined) val = null;
    } catch (e) {
      val = e instanceof SheetError ? e : err("#ERROR!");
    } finally {
      stack.delete(key);
    }
    cache.set(key, val);
    return val;
  }
  return { get };
}

/* ------------------------------ display ------------------------------ */

const fmtCache = new Map();
function nf(locale, dp) {
  const k = locale + dp;
  let f = fmtCache.get(k);
  if (!f) { f = new Intl.NumberFormat(locale, { minimumFractionDigits: dp, maximumFractionDigits: dp }); fmtCache.set(k, f); }
  return f;
}

export function effectiveStyle(raw, st) {
  if (!st?.nf && typeof raw === "string" && /^=\s*(TODAY|NOW)\s*\(\s*\)\s*$/i.test(raw)) return { ...(st || {}), nf: "date" };
  return st;
}

export function displayText(v, st, raw) {
  if (v === null || v === undefined) return "";
  if (v instanceof SheetError) return v.code;
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (typeof v === "string") return v;
  st = effectiveStyle(raw, st);
  if (!Number.isFinite(v)) return "#NUM!";
  const format = st && st.nf;
  const dp = st && Number.isInteger(st.dp) ? st.dp : null;
  switch (format) {
    case "num": return nf("en-US", dp ?? 2).format(v);
    case "int": return nf("en-US", dp ?? 0).format(v);
    case "cur_inr": return "₹" + nf("en-IN", dp ?? 2).format(v);
    case "cur_usd": return (v < 0 ? "-$" : "$") + nf("en-US", dp ?? 2).format(Math.abs(v));
    case "pct": return nf("en-US", dp ?? 2).format(v * 100) + "%";
    case "date": return serialToISO(v);
    case "text": return generalNum(v);
    default:
      if (dp !== null) return nf("en-US", dp).format(v).replace(/,/g, "");
      if (typeof raw === "string" && PCT_RE.test(raw.trim())) return raw.trim();
      return generalNum(v);
  }
}

export function decimalsOf(text) {
  const m = /\.(\d+)/.exec(text);
  return m ? m[1].length : 0;
}

/* --------------------- reference rewriting (shift / insert / delete) --------------------- */

const REF_RE = /(?<![A-Za-z0-9_.$])((?:'(?:[^']|'')+'|[A-Za-z_][A-Za-z0-9_.]*)!)?(\$?)([A-Za-z]{1,3})(\$?)(\d+)(?::(\$?)([A-Za-z]{1,3})(\$?)(\d+))?(?![A-Za-z0-9_(])/g;

const quoteSheet = (n) => (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(n) ? n : `'${n.replace(/'/g, "''")}'`);

/*
 cb({sheet, r1,c1,r2,c2, abs:{r1,c1,r2,c2}, isRange}) → {sheet?, r1,c1,r2,c2} | null (→ #REF!) | undefined (keep)
*/
export function rewriteRefs(formula, cb) {
  return formula
    .split(/("(?:[^"]|"")*")/)
    .map((seg, idx) => {
      if (idx % 2) return seg;
      return seg.replace(REF_RE, (match, pre, a1, l1, a2, n1, a3, l2, a4, n2) => {
        const isRangeRef = l2 !== undefined;
        const sheet = pre ? (pre.startsWith("'") ? pre.slice(1, -2).replace(/''/g, "'") : pre.slice(0, -1)) : null;
        const ref = {
          sheet,
          r1: Number(n1) - 1, c1: colIndex(l1),
          r2: isRangeRef ? Number(n2) - 1 : Number(n1) - 1,
          c2: isRangeRef ? colIndex(l2) : colIndex(l1),
          abs: { c1: !!a1, r1: !!a2, c2: !!a3, r2: !!a4 },
          isRange: isRangeRef,
        };
        const res = cb(ref);
        if (res === undefined) return match;
        if (res === null) return "#REF!";
        const bad = (x, y) => x < 0 || y < 0 || y >= MAX_COLS;
        if (bad(res.r1, res.c1) || bad(res.r2, res.c2)) return "#REF!";
        const sh = res.sheet !== undefined ? res.sheet : sheet;
        const prefix = sh ? quoteSheet(sh) + "!" : "";
        const one = (r, c, ar, ac) => `${ac ? "$" : ""}${colLabel(c)}${ar ? "$" : ""}${r + 1}`;
        const s1 = one(res.r1, res.c1, ref.abs.r1, ref.abs.c1);
        return prefix + (isRangeRef ? s1 + ":" + one(res.r2, res.c2, ref.abs.r2, ref.abs.c2) : s1);
      });
    })
    .join("");
}

/* Shift relative references, as when copy-pasting or filling a formula. */
export function shiftFormula(formula, dr, dc) {
  if (typeof formula !== "string" || formula[0] !== "=" || (dr === 0 && dc === 0)) return formula;
  return rewriteRefs(formula, (ref) => {
    const r1 = ref.abs.r1 ? ref.r1 : ref.r1 + dr;
    const c1 = ref.abs.c1 ? ref.c1 : ref.c1 + dc;
    const r2 = ref.abs.r2 ? ref.r2 : ref.r2 + dr;
    const c2 = ref.abs.c2 ? ref.c2 : ref.c2 + dc;
    return { r1, c1, r2, c2 };
  });
}

/* Adjust formulas in every sheet after rows/columns are inserted (n>0) or deleted (n<0) in `target`. */
export function adjustForStructure(sheets, target, axis, at, n) {
  const key1 = axis === "row" ? "r1" : "c1";
  const key2 = axis === "row" ? "r2" : "c2";
  const k = -n;
  return sheets.map((sh) => {
    let changed = false;
    const cells = {};
    for (const [a, raw] of Object.entries(sh.cells)) {
      if (typeof raw === "string" && raw[0] === "=") {
        const next = rewriteRefs(raw, (ref) => {
          const applies = ref.sheet ? ref.sheet.toLowerCase() === target.name.toLowerCase() : sh.id === target.id;
          if (!applies) return undefined;
          let s = ref[key1], e = ref[key2];
          if (n > 0) {
            if (s >= at) s += n;
            if (e >= at) e += n;
          } else {
            const inDel = (x) => x >= at && x < at + k;
            if (!ref.isRange) {
              if (inDel(s)) return null;
              if (s >= at + k) s -= k;
              e = s;
            } else {
              s = inDel(s) ? at : s >= at + k ? s - k : s;
              e = inDel(e) ? at - 1 : e >= at + k ? e - k : e;
              if (e < s) return null;
            }
          }
          return { ...ref, [key1]: s, [key2]: e };
        });
        if (next !== raw) changed = true;
        cells[a] = next;
      } else cells[a] = raw;
    }
    return changed ? { ...sh, cells } : sh;
  });
}

/* Update formulas when a sheet is renamed. */
export function renameSheetInFormulas(sheets, oldName, newName) {
  return sheets.map((sh) => {
    let changed = false;
    const cells = {};
    for (const [a, raw] of Object.entries(sh.cells)) {
      if (typeof raw === "string" && raw[0] === "=" && raw.includes("!")) {
        const next = rewriteRefs(raw, (ref) =>
          ref.sheet && ref.sheet.toLowerCase() === oldName.toLowerCase() ? { ...ref, sheet: newName } : undefined
        );
        if (next !== raw) changed = true;
        cells[a] = next;
      } else cells[a] = raw;
    }
    return changed ? { ...sh, cells } : sh;
  });
}