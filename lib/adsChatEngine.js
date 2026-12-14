const WON = ["Registered", "Converted"];
const WARM = ["Interested", "Course Interested", "Demo Requested", "Follow Up", "Registered", "Converted"];
const PENDING = ["New Lead", "Call Back"];

/* ------------------------------ formatting ------------------------------ */

export const num = (v) => (Number(v) || 0).toLocaleString("en-IN");
const pct = (a, b) => (b ? (Number(a || 0) / Number(b)) * 100 : 0);
const p1 = (a, b) => `${pct(a, b).toFixed(1)}%`;
const money = (v) => `₹${Math.round(Number(v) / 100).toLocaleString("en-IN")}`;
const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const sumKeys = (obj, keys) => keys.reduce((t, k) => t + (Number(obj?.[k]) || 0), 0);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function timeAgo(value) {
  const t = new Date(value).getTime();
  if (!value || Number.isNaN(t)) return "—";
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/* ------------------------------ ad helpers ------------------------------ */

const stateOfValue = (v) => (v === true ? "active" : v === false ? "inactive" : "unknown");
const runState = (a) => stateOfValue(a?.adIsActive);
const adTitle = (a) => a.adName || `Ad ${a.adId}`;

export function metrics(a) {
  const s = a.statuses || {};
  const total = Number(a.totalLeads) || 0;
  const won = sumKeys(s, WON);
  const warm = sumKeys(s, WARM);
  const pending = sumKeys(s, PENDING);
  const invalid = Number(s.Invalid) || 0;
  return {
    total, won, warm, pending, invalid,
    lost: Number(s["Not Interested"]) || 0,
    wonRate: pct(won, total),
    warmRate: pct(warm, total),
    invalidRate: pct(invalid, total),
    stale: Number(a.staleNew) || 0,
    today: Number(a.leadsToday) || 0,
    d7: Number(a.leads7d) || 0,
  };
}

const statusKeys = (status) => (status === "Interested" ? ["Interested", "Course Interested"] : [status]);
const countStatuses = (a, statuses) => statuses.reduce((t, st) => t + sumKeys(a.statuses, statusKeys(st)), 0);

function dailyBudget(a) {
  const s = Number(a.adSetDailyBudget) || 0;
  if (s > 0) return s;
  return Number(a.campaignDailyBudget) || 0;
}
const budgetLabel = (a) => {
  const d = dailyBudget(a);
  if (d > 0) return `${money(d)}/day`;
  const l = Number(a.adSetLifetimeBudget) || Number(a.campaignLifetimeBudget) || 0;
  return l > 0 ? `${money(l)} total` : "no budget data";
};

function budgetUnits(ads) {
  const map = new Map();
  for (const a of ads) {
    const m = metrics(a);
    const sb = Number(a.adSetDailyBudget) || 0;
    const cb = Number(a.campaignDailyBudget) || 0;
    let key, name, kind, daily, state;
    if (sb > 0 && a.adSetId) {
      key = `s:${a.adSetId}`; name = a.adSetName || `Ad set ${a.adSetId}`; kind = "Ad set"; daily = sb; state = stateOfValue(a.adSetIsActive);
    } else if (cb > 0 && a.campaignId) {
      key = `c:${a.campaignId}`; name = a.campaignName || `Campaign ${a.campaignId}`; kind = "Campaign"; daily = cb; state = stateOfValue(a.campaignIsActive);
    } else continue;
    const u = map.get(key) || { key, name, kind, daily, state, leads: 0, won: 0, invalid: 0, ads: 0, best: a, bestLeads: -1 };
    u.leads += m.total; u.won += m.won; u.invalid += m.invalid; u.ads += 1;
    if (m.total > u.bestLeads) { u.best = a; u.bestLeads = m.total; }
    map.set(key, u);
  }
  return [...map.values()];
}

/* ------------------------------ tag scoping ------------------------------ */

export function scopeToTag(ads, tag) {
  if (!tag || tag === "all") return ads;
  return ads
    .map((a) => {
      const st = a.tagStatuses?.[tag];
      if (!st) return null;
      const total = Object.values(st).reduce((t, v) => t + v, 0);
      return { ...a, statuses: st, totalLeads: total, tags: { [tag]: total }, tagStatuses: { [tag]: st }, staleNew: 0, leadsToday: 0, leads7d: 0 };
    })
    .filter(Boolean);
}

function mergeAds(list, name) {
  const out = { adId: `group:${name}`, adName: name, statuses: {}, tags: {}, tagStatuses: {}, courses: {}, counsellors: {}, totalLeads: 0, staleNew: 0, leadsToday: 0, leads7d: 0, untagged: 0, adIsActive: null };
  for (const a of list) {
    out.totalLeads += Number(a.totalLeads) || 0;
    out.staleNew += a.staleNew || 0; out.leadsToday += a.leadsToday || 0; out.leads7d += a.leads7d || 0; out.untagged += a.untagged || 0;
    for (const k of ["statuses", "tags", "courses"]) for (const [x, v] of Object.entries(a[k] || {})) out[k][x] = (out[k][x] || 0) + v;
    for (const [x, v] of Object.entries(a.counsellors || {})) {
      const c = (out.counsellors[x] ||= { total: 0, pending: 0 });
      c.total += v.total; c.pending += v.pending;
    }
    for (const [t, st] of Object.entries(a.tagStatuses || {})) for (const [x, v] of Object.entries(st)) {
      out.tagStatuses[t] ||= {}; out.tagStatuses[t][x] = (out.tagStatuses[t][x] || 0) + v;
    }
  }
  const states = list.map(runState);
  out.adIsActive = states.includes("active") ? true : states.every((s) => s === "inactive") ? false : null;
  return out;
}

/* ------------------------------ language parsing ------------------------------ */

const norm = (s) =>
  String(s || "").toLowerCase().replace(/[’']/g, "").replace(/[-_/]/g, " ").replace(/[^a-z0-9₹ ]+/g, " ").replace(/\s+/g, " ").trim();

const STATUS_PHRASES = [
  ["Not Interested", ["not interested", "uninterested", "lost leads", "lost"]],
  ["New Lead", ["new leads", "new lead", "untouched", "fresh leads"]],
  ["Call Back", ["call backs", "call back", "callbacks", "callback"]],
  ["Follow Up", ["follow ups", "follow up", "followup"]],
  ["Demo Requested", ["demo requested", "demo requests", "demo"]],
  ["Interested", ["course interested", "interested"]],
  ["Registered", ["registered", "registrations", "registration"]],
  ["Converted", ["converted", "conversions", "conversion"]],
  ["Invalid", ["invalid", "spam", "fake", "junk"]],
].flatMap(([status, list]) => list.map((p) => [p, status])).sort((a, b) => b[0].length - a[0].length);

const STOP = new Set(
  "the a an of in on for to and or is are was were be do does did how many much what which who whom show me tell give list ads ad campaign campaigns lead leads with from by my our all any have has had there this that these those about it its your please can could would should i we us you vs versus compare than more most less least top best worst latest recent today yesterday week status statuses tag tags tagged budget budgets daily active inactive running paused live stopped number count total details detail info information performing performance now first right need needs want see get got into over under per ok okay hey hello hi".split(" ")
);

function detectStatuses(q) {
  const found = [];
  let rest = q;
  for (const [phrase, status] of STATUS_PHRASES) {
    const re = new RegExp(`\\b${esc(phrase)}\\b`);
    if (re.test(rest)) {
      if (!found.includes(status)) found.push(status);
      rest = rest.replace(new RegExp(`\\b${esc(phrase)}\\b`, "g"), " ");
    }
  }
  return { statuses: found, rest: rest.replace(/\s+/g, " ").trim() };
}

function detectTag(q, ads) {
  const tags = new Set();
  for (const a of ads) for (const t of Object.keys(a.tags || {})) tags.add(t);
  const sorted = [...tags].sort((a, b) => b.length - a.length);
  for (const t of sorted) {
    const n = norm(t);
    if (n.length >= 2 && new RegExp(`\\b${esc(n)}\\b`).test(q)) return { tag: t, all: sorted };
  }
  return { tag: null, all: sorted };
}

function entityCandidates(rest, ads, tag) {
  let text = rest;
  if (tag) text = text.replace(new RegExp(`\\b${esc(norm(tag))}\\b`, "g"), " ");
  const qTokens = text.split(" ").filter((w) => w.length > 1 && !STOP.has(w));
  const ids = text.match(/\d{8,}/g) || [];
  const score = (label) => {
    const name = norm(label);
    if (!name) return 0;
    const nTokens = new Set(name.split(" ").filter((w) => w.length > 1));
    if (name.length > 3 && text.includes(name)) return 10 + name.length / 100;
    if (!qTokens.length) return 0;
    const hit = qTokens.filter((w) => nTokens.has(w)).length;
    if (!hit || hit / qTokens.length < 0.6) return 0;
    return (hit / qTokens.length) * 5 + hit / Math.max(nTokens.size, 1);
  };

  const adHits = [];
  for (const a of ads) {
    let s = Math.max(score(a.adName), score(a.adSetName) * 0.8);
    if (ids.some((id) => String(a.adId).includes(id))) s = 20;
    if (s > 0) adHits.push({ a, s });
  }
  const campaigns = new Map();
  for (const a of ads) if (a.campaignName) (campaigns.get(a.campaignName) || campaigns.set(a.campaignName, []).get(a.campaignName)).push(a);
  const campHits = [];
  for (const [name, list] of campaigns) {
    const s = score(name);
    if (s > 0) campHits.push({ name, list, s });
  }
  adHits.sort((x, y) => y.s - x.s);
  campHits.sort((x, y) => y.s - x.s);
  return { adHits, campHits };
}

/* ------------------------------ response builders ------------------------------ */

const row = (a, value, sub) => ({ adId: a.adId, title: adTitle(a), value, sub, state: runState(a) });
const reply = (text, extra = {}) => ({ text, ...extra });
const scopeNote = (c) =>
  [c.tag && `tagged “${c.tag}”`, c.state && `${c.state} ads only`, c.focusLabel && `in ${c.focusLabel}`].filter(Boolean).join(", ");
const withNote = (c) => (scopeNote(c) ? ` (${scopeNote(c)})` : "");

function totalsOf(ads) {
  return ads.reduce(
    (t, a) => {
      const m = metrics(a);
      for (const k of ["total", "won", "warm", "pending", "invalid", "stale", "today", "d7"]) t[k] += m[k];
      return t;
    },
    { total: 0, won: 0, warm: 0, pending: 0, invalid: 0, stale: 0, today: 0, d7: 0 }
  );
} 
function sumMap(ads, key) {
  const out = {};
  for (const a of ads) for (const [k, v] of Object.entries(a[key] || {})) out[k] = (out[k] || 0) + (typeof v === "number" ? v : 0);
  return out;
}
const topEntry = (obj) => Object.entries(obj).sort((a, b) => b[1] - a[1])[0];

function overview(c) {
  const ads = c.scope;
  const t = totalsOf(ads);
  const units = budgetUnits(c.all);
  const running = units.filter((u) => u.state === "active").reduce((s, u) => s + u.daily, 0);
  const status = topEntry(sumMap(ads, "statuses"));
  const tag = topEntry(sumMap(ads, "tags"));
  const active = ads.filter((a) => runState(a) === "active").length;
  const best = [...ads].sort((a, b) => metrics(b).won - metrics(a).won).filter((a) => metrics(a).won > 0).slice(0, 3);
  return reply(`Here’s the picture across **${plural(ads.length, "ad")}**${withNote(c)}.`, {
    facts: [
      ["Total leads", num(t.total)],
      ["Won (registered + converted)", `${num(t.won)} · ${p1(t.won, t.total)}`],
      ["Waiting for contact", `${num(t.pending)}${t.stale ? ` · ${num(t.stale)} new >24h` : ""}`],
      ["Invalid", `${num(t.invalid)} · ${p1(t.invalid, t.total)}`],
      ["Running ads", `${num(active)} of ${num(ads.length)}`],
      ["Running daily budget", units.length ? `${money(running)}/day` : "not loaded"],
      ["Largest status", status ? `${status[0]} (${num(status[1])})` : "—"],
      ["Top tag", tag ? `${tag[0]} (${num(tag[1])})` : "no tags yet"],
    ],
    rows: best.map((a) => row(a, `${num(metrics(a).won)} won`, `${num(metrics(a).total)} leads · ${budgetLabel(a)}`)),
    followUps: ["Which leads are waiting for follow-up?", "Which ads are wasting budget?", "Show me tag performance"],
  });
}

function detail(a, c) {
  const m = metrics(a);
  const st = Object.entries(a.statuses || {}).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([k, v]) => `${k} ${num(v)}`).join(" · ");
  const tg = Object.entries(a.tags || {}).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([k, v]) => `${k} ${num(v)}`).join(" · ");
  const owners = Object.entries(a.counsellors || {}).sort((x, y) => y[1].pending - x[1].pending)[0];
  const isGroup = String(a.adId).startsWith("group:");
  return reply(`**${a.adName || adTitle(a)}**${a.campaignName && !isGroup ? ` · ${a.campaignName}` : ""}`, {
    facts: [
      ["Running", isGroup ? (runState(a) === "active" ? "Some ads active" : "Inactive / unknown") : runState(a)],
      ...(isGroup ? [] : [["Budget", budgetLabel(a)]]),
      ["Leads", `${num(m.total)} (${num(m.today)} today · ${num(m.d7)} in 7d)`],
      ["Won", `${num(m.won)} · ${m.wonRate.toFixed(1)}%`],
      ["Warm", `${num(m.warm)} · ${m.warmRate.toFixed(1)}%`],
      ["Waiting", `${num(m.pending)}${m.stale ? ` · ${num(m.stale)} new >24h` : ""}`],
      ["Invalid", `${num(m.invalid)} · ${m.invalidRate.toFixed(1)}%`],
      ["Status mix", st || "—"],
      ["Tags", tg || "none"],
      ...(a.latestLead ? [["Latest lead", `${a.latestLead.status} · ${timeAgo(a.latestLead.createdAt)}`]] : []),
      ...(owners && owners[1].pending ? [["Most pending with", `${owners[0]} (${num(owners[1].pending)})`]] : []),
    ],
    adId: isGroup ? undefined : a.adId,
    followUps: [`Which tags does ${a.adName || "this ad"} have?`, "Which ads are waiting for follow-up?"],
  });
}

function bestAnswer(c) {
  const list = c.scope.map((a) => ({ a, m: metrics(a) })).filter((x) => x.m.total > 0);
  const winners = list.filter((x) => x.m.won > 0).sort((x, y) => y.m.won - x.m.won || y.m.wonRate - x.m.wonRate).slice(0, c.n);
  if (!winners.length) {
    const warm = list.filter((x) => x.m.total >= 10).sort((x, y) => y.m.warmRate - x.m.warmRate).slice(0, c.n);
    return reply(`No registered or converted leads yet${withNote(c)}. Closest by warm-lead rate:`, {
      rows: warm.map(({ a, m }) => row(a, `${m.warmRate.toFixed(0)}% warm`, `${num(m.total)} leads · ${budgetLabel(a)}`)),
      followUps: ["Which leads are waiting for follow-up?"],
    });
  }
  const top = winners[0];
  const note = runState(top.a) === "inactive" ? ` It is not running now — check why it was paused.` : runState(top.a) === "active" ? ` It is running now, so it’s a good candidate for more budget.` : "";
  return reply(`Top ${plural(winners.length, "ad")} by wins${withNote(c)}. **${adTitle(top.a)}** leads with ${num(top.m.won)} won (${top.m.wonRate.toFixed(1)}%).${note}`, {
    rows: winners.map(({ a, m }) => row(a, `${num(m.won)} won`, `${num(m.total)} leads · ${m.wonRate.toFixed(1)}% won · ${budgetLabel(a)}`)),
    followUps: ["Which ads are wasting budget?", "Which ads have the most invalid leads?"],
  });
}

function worstAnswer(c) {
  const list = c.scope.map((a) => ({ a, m: metrics(a) })).filter((x) => x.m.total >= 10)
    .sort((x, y) => (y.m.invalidRate - y.m.wonRate) - (x.m.invalidRate - x.m.wonRate)).slice(0, c.n);
  if (!list.length) return reply(`No ad has 10+ leads yet${withNote(c)}, so there isn’t enough data to call anything weak.`);
  return reply(`Weakest ads by invalid rate versus win rate${withNote(c)} (10+ leads only):`, {
    rows: list.map(({ a, m }) => row(a, `${m.invalidRate.toFixed(0)}% invalid`, `${num(m.won)} won · ${num(m.total)} leads · ${budgetLabel(a)}`)),
    followUps: ["Which ads are wasting budget?", "Which ads have the most invalid leads?"],
  });
}

function pendingAnswer(c, staleOnly) {
  const list = c.scope.map((a) => ({ a, m: metrics(a) })).filter((x) => (staleOnly ? x.m.stale : x.m.pending) > 0)
    .sort((x, y) => (staleOnly ? y.m.stale - x.m.stale : y.m.pending - x.m.pending)).slice(0, c.n);
  const t = totalsOf(c.scope);
  if (!list.length) return reply(`Nothing is waiting${withNote(c)}. Every lead has been contacted.`);
  const owners = {};
  for (const a of c.scope) for (const [n, v] of Object.entries(a.counsellors || {})) owners[n] = (owners[n] || 0) + v.pending;
  const worstOwner = topEntry(owners);
  return reply(
    `**${num(t.pending)}** leads are waiting (New Lead + Call Back)${withNote(c)}, and **${num(t.stale)}** of the new ones are older than 24 hours.${worstOwner && worstOwner[1] ? ` Most pending sits with ${worstOwner[0]} (${num(worstOwner[1])}).` : ""}`,
    {
      rows: list.map(({ a, m }) => row(a, staleOnly ? `${num(m.stale)} stale` : `${num(m.pending)} pending`, `${num(m.stale)} new >24h · ${num(m.total)} leads`)),
      followUps: ["Which counsellor has the most pending leads?", "What happened today?"],
    }
  );
}

function statusAnswer(c) {
  const label = c.statuses.join(" + ");
  const list = c.scope.map((a) => ({ a, n: countStatuses(a, c.statuses), m: metrics(a) })).filter((x) => x.n > 0).sort((x, y) => y.n - x.n);
  const total = list.reduce((t, x) => t + x.n, 0);
  const all = totalsOf(c.scope).total;
  if (!total) return reply(`No leads with status **${label}**${withNote(c)}.`);
  return reply(`**${num(total)}** leads are **${label}**${withNote(c)} — ${p1(total, all)} of ${num(all)} leads. Top ads:`, {
    rows: list.slice(0, c.n).map(({ a, n, m }) => row(a, num(n), `${p1(n, m.total)} of its ${num(m.total)} leads`)),
    followUps: ["Show me tag performance", "Give me an overview"],
  });
}

function tagAnswer(c) {
  const base = c.noTag;
  if (c.tag) {
    const scoped = scopeToTag(base, c.tag);
    const t = totalsOf(scoped);
    if (!t.total) return reply(`No leads carry the tag “${c.tag}”${c.state ? ` in ${c.state} ads` : ""}.`);
    const st = Object.entries(sumMap(scoped, "statuses")).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k} ${num(v)}`).join(" · ");
    return reply(`**${num(t.total)}** leads are tagged “${c.tag}”${c.state ? ` (${c.state} ads)` : ""}.`, {
      facts: [
        ["Won", `${num(t.won)} · ${p1(t.won, t.total)}`],
        ["Warm", `${num(t.warm)} · ${p1(t.warm, t.total)}`],
        ["Waiting", num(t.pending)],
        ["Invalid", `${num(t.invalid)} · ${p1(t.invalid, t.total)}`],
        ["Status mix", st],
      ],
      rows: scoped.sort((x, y) => y.totalLeads - x.totalLeads).slice(0, c.n).map((a) => row(a, `${num(a.totalLeads)} leads`, `${num(metrics(a).won)} won · ${num(metrics(a).pending)} waiting`)),
      followUps: ["Show me tag performance", `Which ads have the most “${c.tag}” leads that are still pending?`],
    });
  }
  const tags = sumMap(base, "tags");
  const names = Object.keys(tags);
  if (!names.length) return reply("No leads have tags yet, so there’s nothing to break down. Tags set in the contacts list will show up here.");
  const rows = names.sort((a, b) => tags[b] - tags[a]).slice(0, Math.max(c.n, 8)).map((name) => {
    const t = totalsOf(scopeToTag(base, name));
    return { title: name, value: `${num(t.total)} leads`, sub: `${p1(t.won, t.total)} won · ${num(t.pending)} waiting · ${p1(t.invalid, t.total)} invalid` };
  });
  const untagged = base.reduce((t, a) => t + (a.untagged || 0), 0);
  return reply(`Tag performance across ${plural(names.length, "tag")}${untagged ? ` (${num(untagged)} leads have no tag)` : ""}:`, {
    rows,
    followUps: [`Show leads tagged ${names[0]}`, "Which leads are waiting for follow-up?"],
  });
}

function counsellorAnswer(c) {
  const owners = {};
  for (const a of c.scope) for (const [n, v] of Object.entries(a.counsellors || {})) {
    const o = (owners[n] ||= { total: 0, pending: 0 });
    o.total += v.total; o.pending += v.pending;
  }
  const list = Object.entries(owners).sort((a, b) => b[1].pending - a[1].pending || b[1].total - a[1].total).slice(0, Math.max(c.n, 6));
  if (!list.length) return reply("No assignment data is available for these leads.");
  return reply(`Lead ownership${withNote(c)}, sorted by pending leads:`, {
    rows: list.map(([n, v]) => ({ title: n, value: `${num(v.pending)} pending`, sub: `${num(v.total)} leads assigned` })),
    followUps: ["Which leads are waiting for follow-up?"],
  });
}

function courseAnswer(c) {
  const courses = sumMap(c.scope, "courses");
  const list = Object.entries(courses).sort((a, b) => b[1] - a[1]).slice(0, Math.max(c.n, 6));
  if (!list.length) return reply("No course data is available for these leads.");
  const total = Object.values(courses).reduce((t, v) => t + v, 0);
  return reply(`Leads by course${withNote(c)}:`, {
    rows: list.map(([n, v]) => ({ title: n, value: `${num(v)} leads`, sub: `${p1(v, total)} of total` })),
  });
}

function latestAnswer(c) {
  const t = totalsOf(c.scope);
  const head = `**${num(t.today)}** leads came in today and **${num(t.d7)}** in the last 7 days${withNote(c)}.`;
  const key = c.wantsWeek ? "d7" : "today";
  if (c.wantsToday || c.wantsWeek) {
    const list = c.scope.map((a) => ({ a, m: metrics(a) })).filter((x) => x.m[key] > 0).sort((x, y) => y.m[key] - x.m[key]).slice(0, c.n);
    return reply(head, {
      rows: list.map(({ a, m }) => row(a, `${num(m[key])} ${key === "today" ? "today" : "this week"}`, `${num(m.total)} total · latest: ${a.latestLead?.status || "—"}`)),
      followUps: ["Which leads are waiting for follow-up?", "Give me an overview"],
    });
  }
  const list = c.scope.filter((a) => a.latestLead?.createdAt).sort((x, y) => new Date(y.latestLead.createdAt) - new Date(x.latestLead.createdAt)).slice(0, c.n);
  return reply(`Most recent lead on each ad${withNote(c)}. ${head}`, {
    rows: list.map((a) => row(a, a.latestLead.status, `${a.latestLead.name || "Unnamed"} · ${timeAgo(a.latestLead.createdAt)}${a.latestLead.tags?.length ? ` · ${a.latestLead.tags.slice(0, 2).join(", ")}` : ""}`)),
    followUps: ["What happened today?", "Which leads are waiting for follow-up?"],
  });
}
function budgetAnswer(c) {
  const units = budgetUnits(c.all);
  if (!units.length) return reply("No budget data is loaded yet. Press Refresh on the dashboard so Meta budgets can be fetched.");
  const sumD = (l) => l.reduce((s, u) => s + u.daily, 0);
  const active = units.filter((u) => u.state === "active");
  const paused = units.filter((u) => u.state === "inactive");
  const waste = active.filter((u) => u.leads >= 10 && u.won === 0).sort((a, b) => b.daily - a.daily);
  const mk = (u) => ({ adId: u.best.adId, title: u.name, value: `${money(u.daily)}/day`, sub: `${u.kind} · ${num(u.leads)} leads · ${num(u.won)} won · ${pct(u.invalid, u.leads).toFixed(0)}% invalid`, state: u.state });
  if (c.wantsWaste) {
    if (!waste.length) return reply("Good news: every running budget with 10+ leads has at least one win.", { followUps: ["Where is my budget going?"] });
    return reply(`**${money(sumD(waste))}/day** of running budget sits on ${plural(waste.length, "budget")} with 10+ leads and no wins. This page has no spend data, so that’s budget set, not cost per lead.`, {
      rows: waste.slice(0, c.n).map(mk),
      followUps: ["Which ads are winning?", "Which ads have the most invalid leads?"],
    });
  }
  return reply(`**${money(sumD(active))}/day** is running across ${plural(active.length, "budget")}; ${money(sumD(paused))}/day is paused. Each ad set or campaign budget is counted once.`, {
    facts: [["Going to ads with wins", money(sumD(active.filter((u) => u.leads >= 10 && u.won > 0)))], ["Going to zero-win ads", money(sumD(waste))], ["Too early (<10 leads)", money(sumD(active.filter((u) => u.leads < 10)))]],
    rows: [...units].sort((a, b) => b.daily - a.daily).slice(0, c.n).map(mk),
    followUps: ["Which ads are wasting budget?"],
  });
}

function stateAnswer(c) {
  const counts = { active: 0, inactive: 0, unknown: 0 };
  for (const a of c.all) counts[runState(a)] += 1;
  const list = [...c.scope].sort((a, b) => metrics(b).total - metrics(a).total).slice(0, c.n);
  const head = `${plural(counts.active, "ad")} active, ${num(counts.inactive)} inactive and ${num(counts.unknown)} unknown (status not fetched yet).`;
  return reply(`${head}${c.state ? ` Showing ${c.state} ads${c.tag ? ` tagged “${c.tag}”` : ""} by lead volume:` : ""}`, {
    rows: c.state ? list.map((a) => row(a, `${num(metrics(a).total)} leads`, `${num(metrics(a).won)} won · ${budgetLabel(a)}`)) : undefined,
    followUps: ["Which paused ads were winning?", "Where is my budget going?"],
  });
}

function campaignAnswer(c) {
  const map = new Map();
  for (const a of c.scope) (map.get(a.campaignName || "Unknown campaign") || map.set(a.campaignName || "Unknown campaign", []).get(a.campaignName || "Unknown campaign")).push(a);
  const list = [...map.entries()].map(([name, ads]) => ({ name, ads, t: totalsOf(ads) })).sort((a, b) => b.t.won - a.t.won || b.t.total - a.t.total).slice(0, c.n);
  return reply(`Campaigns ranked by wins${withNote(c)}:`, {
    rows: list.map(({ name, ads, t }) => ({
      adId: [...ads].sort((x, y) => metrics(y).total - metrics(x).total)[0].adId,
      title: name, value: `${num(t.won)} won`, sub: `${plural(ads.length, "ad")} · ${num(t.total)} leads · ${p1(t.won, t.total)} won`,
      state: ads.some((a) => runState(a) === "active") ? "active" : "inactive",
    })),
  });
}

function compareAnswer(c) {
  const items = c.compareItems;
  const rows = items.map(({ label, ad }) => {
    const m = metrics(ad);
    return { adId: String(ad.adId).startsWith("group:") ? undefined : ad.adId, title: label, value: `${m.wonRate.toFixed(1)}% won`, sub: `${num(m.total)} leads · ${num(m.won)} won · ${m.warmRate.toFixed(0)}% warm · ${m.invalidRate.toFixed(0)}% invalid`, state: runState(ad) };
  });
  const [x, y] = items.map((i) => metrics(i.ad));
  const small = Math.min(x.total, y.total) < 10;
  const winner = x.wonRate === y.wonRate ? null : x.wonRate > y.wonRate ? items[0].label : items[1].label;
  return reply(winner ? `**${winner}** converts better.${small ? " Treat this cautiously: one side has fewer than 10 leads." : ""}` : "They convert at the same rate.", { rows });
}

/* ------------------------------ compositional ranking ------------------------------ */

const RANK_TERMS = {
  total: /\b(total leads?|all leads?|lead volume|lead count|number of leads|most leads|highest leads?)\b/,
  waiting: /\b(waiting|pending|awaiting|not contacted|uncontacted)\b/,
  warm: /\b(warm|interested group|warm leads?)\b/,
  won: /\b(won|successful|registered|registrations|converted|conversions)\b/,
  invalid: /\b(invalid|fake|spam|junk)\b/,
  lost: /\b(lost|not interested|uninterested)\b/,
};

function rankMetricFromQuery(q, statuses) {
  if (/\b(conversion rate|won rate|registration rate|highest converting|best converting)\b/.test(q)) {
    return { type: "rate", key: "wonRate", label: "conversion rate", suffix: "%" };
  }
  if (/\b(warm rate|interested rate)\b/.test(q)) {
    return { type: "rate", key: "warmRate", label: "warm lead rate", suffix: "%" };
  }
  if (/\b(invalid rate|spam rate)\b/.test(q)) {
    return { type: "rate", key: "invalidRate", label: "invalid lead rate", suffix: "%" };
  }
  if (statuses?.length) return { type: "statuses", statuses, label: statuses.join(" + ") };
  if (RANK_TERMS.waiting.test(q)) return { type: "group", key: "waiting", label: "waiting leads" };
  if (RANK_TERMS.warm.test(q)) return { type: "group", key: "warm", label: "warm leads" };
  if (RANK_TERMS.won.test(q)) return { type: "group", key: "won", label: "won leads" };
  if (RANK_TERMS.invalid.test(q)) return { type: "group", key: "invalid", label: "invalid leads" };
  if (RANK_TERMS.lost.test(q)) return { type: "group", key: "lost", label: "not interested leads" };
  if (RANK_TERMS.total.test(q) || /\b(leads?)\b/.test(q)) return { type: "group", key: "total", label: "total leads" };
  return null;
}

function valueForMetric(ad, metric) {
  if (metric.type === "statuses") return countStatuses(ad, metric.statuses);
  const m = metrics(ad);
  return Number(m[metric.key]) || 0;
}

function rankedLeadAnswer(c, metric, direction = "desc", groupByCampaign = false) {
  let source = c.scope;
  let items;

  if (groupByCampaign) {
    const groups = new Map();
    for (const ad of source) {
      const name = ad.campaignName || "Unknown campaign";
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(ad);
    }
    items = [...groups.entries()].map(([name, ads]) => ({
      a: mergeAds(ads, name),
      label: name,
      count: valueForMetric(mergeAds(ads, name), metric),
      ads,
    }));
  } else {
    items = source.map((a) => ({ a, label: adTitle(a), count: valueForMetric(a, metric) }));
  }

  items = items
    .filter((x) => x.count > 0)
    .sort((a, b) => direction === "asc" ? a.count - b.count : b.count - a.count)
    .slice(0, c.n);

  const scope = groupByCampaign ? "campaigns" : "ads";
  const directionLabel = direction === "asc" ? "fewest" : "most";
  if (!items.length) {
    return reply(`No ${scope} have ${metric.label}${withNote(c)}.`);
  }

  const rows = items.map(({ a, label, count }) => {
    const m = metrics(a);
    return {
      ...(String(a.adId).startsWith("group:") ? {} : { adId: a.adId }),
      title: label,
      value: metric.type === "rate" ? `${count.toFixed(1)}${metric.suffix || "%"} ${metric.label}` : `${num(count)} ${metric.label}`,
      sub: `${num(m.total)} total leads · ${num(m.won)} won · ${m.wonRate.toFixed(1)}% conversion${groupByCampaign ? ` · ${plural(aCount(a, c.scope), "ad")}` : ` · ${budgetLabel(a)}`}`,
      state: runState(a),
    };
  });

  const total = items.reduce((sum, item) => sum + item.count, 0);
  const summary = metric.type === "rate" ? `${items[0].count.toFixed(1)}% highest result` : `${num(total)} ${metric.label} across the results`;
  return reply(
    `Top ${plural(items.length, groupByCampaign ? "campaign" : "ad")} by ${directionLabel} ${metric.label}${withNote(c)}. ${summary}:`,
    {
      rows,
      followUps: [
        "Which active ads have the most leads?",
        "Which paused ads have the most New Leads?",
        "Which ads have the most Interested and Call Back leads combined?",
      ],
    }
  );
}
function aCount(_merged, source) {
  return source.filter((a) => a.campaignName === _merged.adName).length;
}

function isRankingQuestion(q) {
  return /\b(most|highest|maximum|largest|top|best|more|least|lowest|minimum|smallest|fewest|bottom)\b/.test(q);
}

const HELP = reply("I answer from the ads data on this page. Try asking things like:", {
  facts: [
    ["Performance", "Which ads are winning? · top 3 ads · worst ads"],
    ["Follow-up", "Leads waiting for follow-up · stale new leads · who has the most pending?"],
    ["Status", "How many interested leads? · converted in paused ads"],
    ["Tags", "Tag performance · show leads tagged hot"],
    ["Budget", "Where is my budget going? · which ads are wasting budget?"],
    ["One ad", "Type part of an ad or campaign name or its ID"],
    ["Compare", "Compare ad A vs ad B"],
    ["Timing", "What happened today? · latest leads"],
  ],
});

/* ------------------------------ main entry ------------------------------ */

export function answerQuestion(question, ads) {
  if (!ads?.length) return reply("There’s no ad data loaded yet. Press Refresh on the dashboard and ask again.");
  const raw = norm(question);
  if (!raw) return HELP;

  const action = /\b(follow up (now|first|today|needed)|needs? (a )?follow up|to follow up|for follow up|followup)\b/.test(raw) &&
    !/\bstatus\b/.test(raw);
  const q = action ? raw.replace(/follow up|followup/g, " followact ") : raw;

  if (/^(help|what can you do|how do i use|examples?)\b|\bwhat can (you|i) (do|ask)\b/.test(q)) return HELP;

  const { statuses, rest } = detectStatuses(q);
  const { tag } = detectTag(q, ads);

  const state = /\b(inactive|paused|stopped|switched off|turned off|not running)\b/.test(q) ? "inactive" : /\b(active|running|live)\b/.test(q) ? "active" : null;
  const nMatch = q.match(/\b(?:top|best|worst|first|bottom)\s+(\d{1,2})\b/) || q.match(/\b(\d{1,2})\s+(?:best|worst|top|ads|campaigns)\b/);
  const n = Math.max(1, Math.min(15, nMatch ? +nMatch[1] : 5));

  const byState = state ? ads.filter((a) => runState(a) === state) : ads;
  const { adHits, campHits } = entityCandidates(rest, ads, tag);

  if (/\b(vs|versus|compare|against|better than)\b/.test(q)) {
    const items = [];
    const parts = rest.split(/\b(?:vs|versus|compare|against|better than|and)\b/).map((s) => s.trim()).filter(Boolean);
    for (const part of parts) {
      const hit = entityCandidates(part, ads, null);
      const cm = /campaign/.test(q) ? hit.campHits[0] : null;
      if (cm) items.push({ label: cm.name, ad: mergeAds(cm.list, cm.name) });
      else if (hit.adHits[0]) items.push({ label: adTitle(hit.adHits[0].a), ad: hit.adHits[0].a });
      else if (hit.campHits[0]) items.push({ label: hit.campHits[0].name, ad: mergeAds(hit.campHits[0].list, hit.campHits[0].name) });
    }
    if (items.length >= 2) return compareAnswer({ compareItems: items.slice(0, 2) });
    return reply("I couldn’t match two ads or campaigns to compare. Try “compare <ad name> vs <ad name>”.");
  }

  const wantsCampaign = /\bcampaigns?\b/.test(q);
  let focus = null;
  if (campHits.length && (wantsCampaign || !adHits.length)) {
    const hit = campHits[0];
    if (campHits.length === 1 || hit.s - (campHits[1]?.s || 0) >= 0.3) focus = { ads: hit.list, label: hit.name, group: mergeAds(hit.list, hit.name) };
  } else if (adHits.length) {
    const top = adHits[0];
    if (adHits.length === 1 || top.s - adHits[1].s >= 0.3) focus = { ads: [top.a], label: adTitle(top.a), single: top.a };
    else if (!statuses.length && !tag && adHits.length > 1) {
      return reply(`I found ${adHits.length} ads that match. Pick one to open it:`, {
        rows: adHits.slice(0, 6).map(({ a }) => row(a, `${num(metrics(a).total)} leads`, `${a.campaignName || "—"} · ${budgetLabel(a)}`)),
      });
    }
  }

  const base = focus ? focus.ads.filter((a) => (state ? runState(a) === state : true)) : byState;
  const scope = scopeToTag(base, tag);

  const c = {
    all: ads, noTag: base, scope, tag, state, statuses, n,
    focusLabel: focus && !focus.single ? focus.label : null,
    wantsToday: /\b(today|todays)\b/.test(q),
    wantsWeek: /\b(week|7 days|seven days|last 7)\b/.test(q),
    wantsWaste: /\b(wast\w*|no wins|zero wins|burning|not converting)\b/.test(q),
  };

  const has = (re) => re.test(q);

  const wantsRank = isRankingQuestion(q);
  const rankMetric = rankMetricFromQuery(q, statuses);
  const groupByCampaign = /\bcampaigns?\b/.test(q);

  if (focus && !statuses.length && !tag && !has(/\b(pending|stale|waiting|today|latest|budget|leads|most|least|top|bottom)\b/)) {
    return detail(focus.single || focus.group, c);
  }

  if (wantsRank && rankMetric) {
    return rankedLeadAnswer(
      c,
      rankMetric,
      /\b(least|lowest|minimum|smallest|fewest|bottom)\b/.test(q) ? "asc" : "desc",
      groupByCampaign
    );
  }

  if (statuses.length) return statusAnswer(c);
  if (has(/\b(budget|spend|spending|money|rupees|cost|where is my)\b/) || c.wantsWaste) return budgetAnswer(c);
  if (has(/\b(counsellors?|counselors?|assigned|owners?|who has|team)\b/)) return counsellorAnswer(c);
  if (has(/\b(stale|overdue|neglected|older than)\b/)) return pendingAnswer(c, true);
  if (action || has(/\b(pending|waiting|not contacted|uncontacted|needs attention|urgent|priority)\b/)) return pendingAnswer(c, false);
  if (tag || has(/\b(tags?|tagged|labels?)\b/)) return tagAnswer(c);
  if (has(/\b(courses?)\b/)) return courseAnswer(c);
  if (c.wantsToday || c.wantsWeek || has(/\b(latest|recent|newest|just came|happened)\b/)) return latestAnswer(c);
  if (has(/\b(worst|lowest|poor|underperform\w*|losing|weak|bad)\b/)) return worstAnswer(c);
  if (has(/\b(best|top|winning|winner|winners|scale|most wins|highest|leading|performing|converting)\b/)) return bestAnswer(c);
  if (has(/\bcampaigns?\b/)) return campaignAnswer(c);
  if (state || has(/\bhow many (ads|campaigns)\b/)) return stateAnswer(c);
  if (has(/\b(summary|overview|overall|snapshot|report|how (are|is)|performance)\b/) || !focus) return overview(c);
  return detail(focus.single || focus.group, c);
}

/* Starter chips that reflect the data currently on screen. */
export function suggestionsFor(ads) {
  const list = ads || [];
  const out = [
    "Give me an overview",
    "Which ads have the most leads?",
    "Which ads have the most New Leads and Call Backs combined?",
    "Which ads have the highest conversion rate?",
  ];
  const tags = sumMap(list, "tags");
  const topTag = topEntry(tags);
  if (topTag) out.push(`Which ads have the most ${topTag[0]} tagged leads?`);
  if (list.some((a) => runState(a) === "inactive")) {
    out.push("Which paused ads have the most leads?");
  }
  if (list.some((a) => runState(a) === "active")) {
    out.push("Which active ads have the most Interested leads?");
  }
  return [...new Set(out)].slice(0, 7);
}