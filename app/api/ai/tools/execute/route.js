
import { NextResponse } from "next/server";

import {
  executeAITool,
} from "@/lib/ai/tools/executor";

import {
  registerAITools,
} from "@/lib/ai/tools/registerTools";

import {
  AIPermissionError,
} from "@/lib/ai/security/requireAIPermission";

export const runtime = "nodejs";

export async function POST(request) {
  try {
    // 1. Parse request.
    let body;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid JSON request",
        },
        { status: 400 }
      );
    }

    const {
      toolName,
      input = {},
      approvalId = null,
    } = body || {};

    // 2. Validate basic request structure.
    if (
      typeof toolName !== "string" ||
      !toolName.trim()
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Tool name is required",
        },
        { status: 400 }
      );
    }

    if (
      !input ||
      typeof input !== "object" ||
      Array.isArray(input)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Tool input must be an object",
        },
        { status: 400 }
      );
    }

    if (
      approvalId !== null &&
      typeof approvalId !== "string"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid approval ID",
        },
        { status: 400 }
      );
    }

    // 3. Register trusted server-side handlers.
    registerAITools();

    // 4. Execute tool.
    // Authentication, permission checks, input validation
    // and approval verification happen inside the executor.
    const result = await executeAITool({
      toolName,
      input,
      approvalId,
    });

    // 5. Return execution result.
    return NextResponse.json(
      result,
      {
        status: result.requiresConfirmation ? 202 : 200,
      }
    );
  } catch (error) {
    console.error("AI tool execution error:", error);

    const status =
      error instanceof AIPermissionError
        ? error.status || 403
        : error.status || 500;

    return NextResponse.json(
      {
        success: false,
        message:
          status === 403
            ? "You are not authorized to execute this AI tool"
            : status === 400
              ? error.message
              : "Unable to execute AI tool",
      },
      { status }
    );
  }
}
