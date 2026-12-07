import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";

export const dynamic = "force-dynamic";

const BASE = process.env.AIGREENTICK_BASE_URL || "https://aigreentick.com/api/v1";
const TOKEN = process.env.GREEN_TICK_API_TOKEN;
const TEMPLATE_PATH = process.env.AIGREENTICK_TEMPLATE_PATH || "/wa-templates";

const fail = (message, status = 400) =>
  NextResponse.json({ success: false, message }, { status });

// DELETE /api/wa-templates/:id  ->  DELETE {BASE}/wa-templates/:id
export async function DELETE(request, { params }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return fail("Access Denied", 401);

    const { id } = await params;
    if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) return fail("Invalid template ID");

    const upstream = await fetch(`${BASE}${TEMPLATE_PATH}/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: {
        Accept: "application/json",
        ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
      },
    });

    const raw = await upstream.text();
    let json = {};
    try {
      json = raw ? JSON.parse(raw) : {};
    } catch {}

    if (!upstream.ok || json.success === false || json.status === false) {
      const msg =
        json.message ||
        json.error?.message ||
        (typeof json.error === "string" ? json.error : "") ||
        `Delete failed (${upstream.status})`;
      return fail(msg, upstream.ok ? 400 : upstream.status === 404 ? 404 : 502);
    }

    return NextResponse.json({
      success: true,
      message: json.message || "Template deleted successfully",
    });
  } catch (error) {
    console.error("Delete template error:", error);
    return fail(error.message || "Failed to delete template", 500);
  }
}