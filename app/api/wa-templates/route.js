import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";
import { validateMetaPayload } from "@/component/waTemplate";

export const dynamic = "force-dynamic";

const BASE = process.env.AIGREENTICK_BASE_URL || "https://aigreentick.com/api/v1";
const TOKEN = process.env.GREEN_TICK_API_TOKEN;
const TEMPLATE_PATH = process.env.AIGREENTICK_TEMPLATE_PATH || "/wa-templates";

const fail = (message, status = 400) =>
  NextResponse.json({ success: false, message }, { status });

// Create a template: body is the Meta-style payload built by the UI.
export async function POST(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return fail("Access Denied", 401);

    const payload = await request.json().catch(() => null);

    const errors = validateMetaPayload(payload);
    if (errors.length) return fail(errors[0]);

    const upstream = await fetch(`${BASE}${TEMPLATE_PATH}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
      },
      body: JSON.stringify({
        name: payload.name,
        category: payload.category,
        language: payload.language,
        components: payload.components,
        variable_defaults: { components: [] },
      }),
    });

    const raw = await upstream.text();
    let json = {};
    try {
      json = JSON.parse(raw);
    } catch {}

    const rejected =
      !upstream.ok || json.success === false || json.status === false || json.error;

    if (rejected) {
      const msg =
        json.message ||
        json.error?.error_user_msg ||
        json.error?.message ||
        (typeof json.error === "string" ? json.error : "") ||
        `Template creation failed (${upstream.status})`;
      return fail(msg, upstream.ok ? 400 : 502);
    }

    return NextResponse.json({
      success: true,
      message: json.message || "Template submitted for approval",
      data: json.data || json,
    });
  } catch (error) {
    console.error("Create template error:", error);
    return fail(error.message || "Failed to create template", 500);
  }
}