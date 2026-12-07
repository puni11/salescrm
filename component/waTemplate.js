// Shared by the Add Template UI (build + validate) and the API route (re-validate).
// Output follows Meta's WhatsApp Business "message_templates" payload:
// { name, category, language, components: [HEADER, BODY, FOOTER, BUTTONS | CAROUSEL] }

export const LIMITS = {
  name: 512,
  body: 1024,
  footer: 60,
  headerText: 60,
  buttonText: 25,
  cardBody: 160,
  url: 2000,
  buttons: 10,
  couponButtons: 9, // + the auto-added COPY_CODE = 10
  couponCode: 15,
  cardsMin: 2,
  cardsMax: 10,
  cardButtons: 2,
};

export const LANGUAGES = [
  ["en", "English"],
  ["en_US", "English (US)"],
  ["en_GB", "English (UK)"],
  ["hi", "Hindi"],
  ["gu", "Gujarati"],
  ["mr", "Marathi"],
  ["ta", "Tamil"],
  ["te", "Telugu"],
  ["kn", "Kannada"],
  ["ml", "Malayalam"],
  ["bn", "Bengali"],
  ["pa", "Punjabi"],
  ["ur", "Urdu"],
  ["ar", "Arabic"],
  ["es", "Spanish"],
  ["fr", "French"],
  ["pt_BR", "Portuguese (BR)"],
  ["id", "Indonesian"],
];

export const VAR_RE = /\{\{\s*(\d+)\s*\}\}/g;

export const extractVariables = (text = "") =>
  [...new Set([...String(text).matchAll(VAR_RE)].map((m) => Number(m[1])))].sort(
    (a, b) => a - b
  );

// "{{ 1 }}" -> "{{1}}"
export const normalizeVars = (text = "") =>
  String(text).replace(VAR_RE, (_, n) => `{{${n}}}`);

export const sanitizeName = (value = "") =>
  String(value)
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, LIMITS.name);

const s = (v) => (v == null ? "" : String(v));
const hasVar = (text) => extractVariables(text).length > 0;

// Meta wants quick replies grouped together and CTA buttons grouped together.
// Quick replies first, then call-to-action buttons.
export function orderButtons(list = []) {
  const quick = list.filter((b) => b.type === "QUICK_REPLY");
  const cta = list.filter((b) => b.type !== "QUICK_REPLY");
  return [...quick, ...cta];
}

function buildButton(b) {
  const text = s(b.text).trim();
  switch (b.type) {
    case "QUICK_REPLY":
      return { type: "QUICK_REPLY", text };
    case "PHONE_NUMBER":
      return {
        type: "PHONE_NUMBER",
        text,
        phone_number: s(b.phone).replace(/[^\d+]/g, ""),
      };
    case "URL": {
      const url = normalizeVars(s(b.url).trim());
      const out = { type: "URL", text, url };
      if (hasVar(url)) out.example = [s(b.urlExample).trim()];
      return out;
    }
    case "FLOW": {
      const out = {
        type: "FLOW",
        text,
        flow_id: s(b.flowId).trim(),
        flow_action: "navigate",
      };
      return out;
    }
    default:
      return { type: b.type, text };
  }
}

const bodyExample = (text, examples = {}) => {
  const vars = extractVariables(text);
  if (!vars.length) return undefined;
  return { body_text: [vars.map((n) => s(examples[n]).trim())] };
};

function buildHeader(h) {
  if (!h || h.format === "NONE") return null;
  if (h.format === "TEXT") {
    const text = normalizeVars(s(h.text).trim());
    const out = { type: "HEADER", format: "TEXT", text };
    if (hasVar(text)) out.example = { header_text: [s(h.textExample).trim()] };
    return out;
  }
  return {
    type: "HEADER",
    format: h.format,
    example: { header_handle: [s(h.media?.handle)] },
  };
}

function buildBody(b) {
  const text = normalizeVars(s(b.text).trim());
  const out = { type: "BODY", text };
  const ex = bodyExample(text, b.examples);
  if (ex) out.example = ex;
  return out;
}

export function buildMetaPayload(form) {
  const components = [];

  if (form.type === "carousel") {
    components.push(buildBody(form.body));
    components.push({
      type: "CAROUSEL",
      cards: form.carousel.cards.map((card) => {
        const comps = [
          {
            type: "HEADER",
            format: form.carousel.mediaFormat,
            example: { header_handle: [s(card.media?.handle)] },
          },
        ];
        if (s(card.body.text).trim()) comps.push(buildBody(card.body));
        comps.push({
          type: "BUTTONS",
          buttons: orderButtons(card.buttons).map(buildButton),
        });
        return { components: comps };
      }),
    });
  } else {
    const header = buildHeader(form.header);
    if (header) components.push(header);
    components.push(buildBody(form.body));
    if (s(form.footer).trim()) {
      components.push({ type: "FOOTER", text: s(form.footer).trim() });
    }
    const buttons = orderButtons(form.buttons).map(buildButton);
    if (form.type === "coupon") {
      buttons.push({ type: "COPY_CODE", example: s(form.couponCode).trim() });
    }
    if (buttons.length) components.push({ type: "BUTTONS", buttons });
  }

  return {
    name: s(form.name).trim(),
    category: form.type === "standard" ? form.category : "MARKETING",
    language: form.language,
    components,
  };
}

/* ------------------------- UI-state validation ------------------------- */

function variableErrors(label, text, examples = {}) {
  const errs = [];
  const t = s(text).trim();
  const vars = extractVariables(t);
  if (!vars.length) return errs;

  if (!vars.every((v, i) => v === i + 1)) {
    errs.push(`${label}: variables must be numbered {{1}}, {{2}}… with no gaps.`);
  }
  if (/^\{\{\s*\d+\s*\}\}/.test(t) || /\{\{\s*\d+\s*\}\}$/.test(t)) {
    errs.push(`${label}: text cannot start or end with a variable.`);
  }
  vars.forEach((n) => {
    if (!s(examples[n]).trim()) errs.push(`${label}: add a sample value for {{${n}}}.`);
  });
  return errs;
}

function buttonErrors(label, list, { max, allowed }) {
  const errs = [];
  if (list.length > max) errs.push(`${label}: at most ${max} buttons allowed.`);

  list.forEach((b, i) => {
    const n = `${label} #${i + 1}`;
    if (!allowed.includes(b.type)) errs.push(`${n}: button type not allowed here.`);
    const text = s(b.text).trim();
    if (!text) errs.push(`${n}: button text is required.`);
    if (text.length > LIMITS.buttonText)
      errs.push(`${n}: button text max ${LIMITS.buttonText} characters.`);

    if (b.type === "PHONE_NUMBER") {
      const digits = s(b.phone).replace(/[^\d+]/g, "");
      if (!/^\+?\d{7,15}$/.test(digits))
        errs.push(`${n}: enter a valid phone number with country code.`);
    }
    if (b.type === "URL") {
      const url = normalizeVars(s(b.url).trim());
      const vars = extractVariables(url);
      if (!url) errs.push(`${n}: URL is required.`);
      else {
        try {
          const u = new URL(url.replace(/\{\{1\}\}/g, "x"));
          if (!/^https?:$/.test(u.protocol)) throw new Error();
        } catch {
          errs.push(`${n}: enter a valid http(s) URL.`);
        }
      }
      if (url.length > LIMITS.url) errs.push(`${n}: URL is too long.`);
      if (vars.length > 1 || (vars.length === 1 && vars[0] !== 1))
        errs.push(`${n}: URL supports a single {{1}} variable.`);
      if (vars.length === 1 && !url.endsWith("{{1}}"))
        errs.push(`${n}: the {{1}} variable must be at the end of the URL.`);
      if (vars.length === 1 && !s(b.urlExample).trim())
        errs.push(`${n}: add an example URL for the variable.`);
    }
    if (b.type === "FLOW" && !s(b.flowId).trim())
      errs.push(`${n}: Flow ID is required.`);
  });

  if (list.filter((b) => b.type === "PHONE_NUMBER").length > 1)
    errs.push(`${label}: only one phone number button allowed.`);
  if (list.filter((b) => b.type === "URL").length > 2)
    errs.push(`${label}: at most two URL buttons allowed.`);
  if (list.filter((b) => b.type === "FLOW").length > 1)
    errs.push(`${label}: only one Flow button allowed.`);
  return errs;
}

export function validateTemplate(form) {
  const errs = [];
  const name = s(form.name).trim();

  if (!name) errs.push("Template name is required.");
  else if (!/^[a-z0-9_]+$/.test(name))
    errs.push("Template name can only use lowercase letters, numbers and underscores.");

  if (form.type === "carousel") {
    const c = form.carousel;
    const main = form.body;
    if (!s(main.text).trim()) errs.push("Main message is required.");
    if (s(main.text).length > LIMITS.body)
      errs.push(`Main message max ${LIMITS.body} characters.`);
    errs.push(...variableErrors("Main message", main.text, main.examples));

    if (c.cards.length < LIMITS.cardsMin || c.cards.length > LIMITS.cardsMax)
      errs.push(`Carousel needs ${LIMITS.cardsMin}–${LIMITS.cardsMax} cards.`);

    const anyBody = c.cards.some((x) => s(x.body.text).trim());
    c.cards.forEach((card, i) => {
      const label = `Card ${i + 1}`;
      if (!card.media?.handle) errs.push(`${label}: upload an ${c.mediaFormat.toLowerCase()}.`);
      if (anyBody && !s(card.body.text).trim())
        errs.push(`${label}: card content is required (all cards must have it).`);
      if (s(card.body.text).length > LIMITS.cardBody)
        errs.push(`${label}: content max ${LIMITS.cardBody} characters.`);
      errs.push(...variableErrors(`${label} content`, card.body.text, card.body.examples));
      if (!card.buttons.length) errs.push(`${label}: add at least one button.`);
      errs.push(
        ...buttonErrors(`${label} button`, card.buttons, {
          max: LIMITS.cardButtons,
          allowed: ["QUICK_REPLY", "URL", "PHONE_NUMBER"],
        })
      );
    });
    return errs;
  }

  // standard + coupon
  const h = form.header;
  if (h.format === "TEXT") {
    if (!s(h.text).trim()) errs.push("Header text is required.");
    if (s(h.text).length > LIMITS.headerText)
      errs.push(`Header text max ${LIMITS.headerText} characters.`);
    const hv = extractVariables(h.text);
    if (hv.length > 1) errs.push("Header text supports only one variable.");
    if (hv.length === 1 && hv[0] !== 1) errs.push("Header variable must be {{1}}.");
    if (hv.length === 1 && !s(h.textExample).trim())
      errs.push("Header: add a sample value for {{1}}.");
  } else if (h.format !== "NONE" && !h.media?.handle) {
    errs.push(`Header: upload a ${h.format.toLowerCase()} file.`);
  }

  if (!s(form.body.text).trim()) errs.push("Body text is required.");
  if (s(form.body.text).length > LIMITS.body)
    errs.push(`Body max ${LIMITS.body} characters.`);
  errs.push(...variableErrors("Body", form.body.text, form.body.examples));

  if (s(form.footer).length > LIMITS.footer)
    errs.push(`Footer max ${LIMITS.footer} characters.`);
  if (hasVar(form.footer)) errs.push("Footer cannot contain variables.");

  if (form.type === "coupon") {
    const code = s(form.couponCode).trim();
    if (!code) errs.push("Coupon code is required.");
    else if (!/^[A-Za-z0-9]+$/.test(code) || code.length > LIMITS.couponCode)
      errs.push(`Coupon code: letters/numbers only, max ${LIMITS.couponCode} characters.`);
  }

  errs.push(
    ...buttonErrors("Button", form.buttons, {
      max: form.type === "coupon" ? LIMITS.couponButtons : LIMITS.buttons,
      allowed: ["QUICK_REPLY", "PHONE_NUMBER", "URL", "FLOW"],
    })
  );
  return errs;
}

/* ----------------------- Meta-payload validation (server) ----------------------- */

export function validateMetaPayload(p) {
  const errs = [];
  if (!p || typeof p !== "object") return ["Invalid payload."];
  if (!/^[a-z0-9_]+$/.test(s(p.name)) || p.name.length > LIMITS.name)
    errs.push("Invalid template name.");
  if (!["MARKETING", "UTILITY"].includes(p.category)) errs.push("Invalid category.");
  if (!/^[a-z]{2}(_[A-Z]{2})?$/.test(s(p.language))) errs.push("Invalid language code.");
  if (!Array.isArray(p.components) || !p.components.length)
    return [...errs, "components are required."];

  const body = p.components.find((c) => c.type === "BODY");
  if (!body || !s(body.text).trim()) errs.push("BODY text is required.");
  else if (body.text.length > LIMITS.body) errs.push("BODY text too long.");

  const allowed = ["HEADER", "BODY", "FOOTER", "BUTTONS", "CAROUSEL"];
  p.components.forEach((c) => {
    if (!allowed.includes(c.type)) errs.push(`Unknown component ${c.type}.`);
    if (c.type === "HEADER" && c.format !== "TEXT" && !c.example?.header_handle?.[0])
      errs.push("HEADER media handle is missing.");
    if (c.type === "FOOTER" && s(c.text).length > LIMITS.footer)
      errs.push("FOOTER too long.");
    if (c.type === "BUTTONS" && (!Array.isArray(c.buttons) || c.buttons.length > LIMITS.buttons))
      errs.push("Invalid BUTTONS component.");
    if (c.type === "CAROUSEL") {
      const n = Array.isArray(c.cards) ? c.cards.length : 0;
      if (n < LIMITS.cardsMin || n > LIMITS.cardsMax) errs.push("Invalid number of carousel cards.");
    }
  });
  return errs;
}