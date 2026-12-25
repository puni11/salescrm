
import { NextResponse } from "next/server";

import {
  requireAIPermission,
  AIPermissionError,
} from "@/lib/ai/security/requireAIPermission";

import {
  getAIToolDefinition,
} from "@/lib/ai/tools/registry";

import {
  validateToolInput,
} from "@/lib/ai/security/validateToolInput";

import {
  createAIApproval,
} from "@/lib/ai/security/approvals";

import {
  writeAIAuditLog,
} from "@/lib/ai/security/auditLog";

export const runtime = "nodejs";

export async function POST(request) {
  let user = null;

  try {
    // 1. Authenticate the user.
    user = await requireAIPermission("ai.actions.execute");

    // 2. Parse request body.
    const body = await request.json();

    const {
      toolName,
      input = {},
    } = body || {};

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

    // 3. Confirm that the requested tool exists.
    const definition = getAIToolDefinition(toolName);

    if (!definition) {
      return NextResponse.json(
        {
          success: false,
          message: "Unknown AI tool",
        },
        { status: 404 }
      );
    }

    // 4. Only sensitive write operations need approval.
    if (!definition.requiresConfirmation) {
      return NextResponse.json(
        {
          success: false,
          message: "This tool does not require approval",
        },
        { status: 400 }
      );
    }

    // 5. Validate input using the registered tool schema.
    const validatedInput = validateToolInput({
      input,
      required: definition.required || [],
      allowed: definition.allowed || [],
      objectIdFields: definition.objectIdFields || [],
    });

    // 6. Create pending approval request.
    const approval = await createAIApproval({
      user,
      toolName,
      input: validatedInput,
    });

    // 7. Audit request creation.
    await writeAIAuditLog({
      user,
      action: `${toolName}.approval_requested`,
      resourceType: "system",
      outcome: "pending",
      metadata: {
        toolName,
        reason: "Sensitive action approval requested",
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: "Approval request created successfully",
        approval: {
          id: approval.approvalId,
          status: approval.status,
          expiresAt: approval.expiresAt,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("AI approval request error:", error);

    const status =
      error instanceof AIPermissionError
        ? error.status || 403
        : error.status || 500;

    return NextResponse.json(
      {
        success: false,
        message:
          status === 500
            ? "Unable to create approval request"
            : error.message,
      },
      { status }
    );
  }
}
