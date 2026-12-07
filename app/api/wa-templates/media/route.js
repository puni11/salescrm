import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";

export const dynamic = "force-dynamic";

// Proxy to the Greentick media upload API so the token never reaches the browser.
const BASE = process.env.AIGREENTICK_BASE_URL || "https://aigreentick.com/api/v1";
const TOKEN = process.env.GREEN_TICK_API_TOKEN;

const MAX_BYTES = {
  "image/jpeg": 5 * 1024 * 1024,
  "image/png": 5 * 1024 * 1024,
  "video/mp4": 16 * 1024 * 1024,
  "application/pdf": 100 * 1024 * 1024,
};

const fail = (message, status = 400) =>
  NextResponse.json({ success: false, message }, { status });

export async function POST(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return fail("Access Denied", 401);

    const incoming = await request.formData();
    // The Greentick API expects the file under the "image" field (images, video, pdf).
    const file = incoming.get("image") || incoming.get("file");

    if (!file || typeof file === "string") return fail("No file received");

    const limit = MAX_BYTES[file.type];
    if (!limit) return fail("Unsupported file type. Use JPEG, PNG, MP4 or PDF.");
    if (file.size > limit)
      return fail(`File too large. Max ${Math.round(limit / 1024 / 1024)} MB for this type.`);

    const upstreamForm = new FormData();
    upstreamForm.append("image", file, file.name);

    const upstream = await fetch(`${BASE}/wa-template/media`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
      },
      body: upstreamForm,
    });

    const raw = await upstream.text();
    let json = {};
    try {
      json = JSON.parse(raw);
    } catch {}

    if (!upstream.ok) {
      return fail(json.message || `Upload failed (${upstream.status})`, 502);
    }

    // For videos the API repeats the handle on several lines; the first one is enough.
    const handle = String(json.image || "").split("\n")[0].trim();
    if (!handle) return fail(json.message || "Upload did not return a media handle", 502);

    return NextResponse.json({
      success: true,
      message: json.message || "File uploaded successfully.",
      data: {
        handle, // goes into example.header_handle
        publicUrl: json.public_url || "",
        fileName: json.file_name || "",
        originalName: json.original_name || file.name,
        size: Number(json.file_size) || file.size,
        mimeType: json.mime_type || file.type,
      },
    });
  } catch (error) {
    console.error("Template media upload error:", error);
    return fail(error.message || "Upload failed", 500);
  }
}