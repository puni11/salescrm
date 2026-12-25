
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";

import {
  getActiveAIConfig,
  saveActiveAIConfig,
} from "@/lib/ai/config/settings";

async function checkAdmin() {
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    return {
      authorized: false,
      status: 401,
      message: "Unauthorized",
    };
  }

  if (session.user.role !== "admin") {
    return {
      authorized: false,
      status: 403,
      message: "Admin access required",
    };
  }

  return {
    authorized: true,
  };
}

// GET: View active provider
export async function GET() {
  try {
    const auth = await checkAdmin();

    if (!auth.authorized) {
      return NextResponse.json(
        { success: false, message: auth.message },
        { status: auth.status }
      );
    }

    const config = await getActiveAIConfig();

    if (!config) {
      return NextResponse.json({
        success: true,
        configured: false,
      });
    }

    return NextResponse.json({
      success: true,
      configured: true,
      provider: config.provider,
      model: config.model,
      enabled: true,
      apiKeyConfigured: Boolean(config.apiKey),
    });

  } catch (error) {
    console.error("AI Provider GET Error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to load AI settings" },
      { status: 500 }
    );
  }
}

// POST: Save active provider
export async function POST(request) {
  try {
    const auth = await checkAdmin();

    if (!auth.authorized) {
      return NextResponse.json(
        { success: false, message: auth.message },
        { status: auth.status }
      );
    }

    const body = await request.json();

    const { provider, apiKey, model } = body;

    const result = await saveActiveAIConfig({
      provider,
      apiKey,
      model,
    });

    return NextResponse.json(result);

  } catch (error) {
    console.error("AI Provider POST Error:", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Unable to save AI settings",
      },
      { status: 400 }
    );
  }
}
