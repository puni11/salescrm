
import { NextResponse } from "next/server";

import {
  requireAIPermission,
  AIPermissionError,
} from "@/lib/ai/security/requireAIPermission";

import {
  approveAIAction,
  rejectAIAction,
} from "@/lib/ai/security/approvals";

import {
  writeAIAuditLog,
} from "@/lib/ai/security/auditLog";

export const runtime = "nodejs";

export async function POST(request, { params }) {
  let user = null;
  let approvalId = null;
  let decision = null;

  try {
    // 1. Authenticate and authorize approver.
    user = await requireAIPermission("ai.actions.approve");

    // 2. Resolve route parameters.
    const { id } = await params;
    approvalId = id;

    if (
      typeof approvalId !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(approvalId)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid approval ID",
        },
        { status: 400 }
      );
    }

    // 3. Parse request body.
    let body;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid JSON request body",
        },
        { status: 400 }
      );
    }

    decision = body?.decision;
    const reason = body?.reason;

    if (!["approve", "reject"].includes(decision)) {
      return NextResponse.json(
        {
          success: false,
          message: "Decision must be approve or reject",
        },
        { status: 400 }
      );
    }

    if (
      reason !== undefined &&
      typeof reason !== "string"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Reason must be a string",
        },
        { status: 400 }
      );
    }

    if (reason && reason.length > 200) {
      return NextResponse.json(
        {
          success: false,
          message: "Reason cannot exceed 200 characters",
        },
        { status: 400 }
      );
    }

    // 4. Process the decision.
    let result;

    if (decision === "approve") {
      result = await approveAIAction({
        approvalId,
        approver: user,
      });
    } else {
      result = await rejectAIAction({
        approvalId,
        approver: user,
        reason: reason || "Rejected by approver",
      });
    }

    // 5. Record audit event.
    await writeAIAuditLog({
      user,
      action: `ai.approval.${decision}`,
      resourceType: "system",
      resourceId: approvalId,
      outcome: "success",
      metadata: {
        reason:
          decision === "reject"
            ? reason || "Rejected by approver"
            : "Action approved",
      },
    });

    return NextResponse.json({
      success: true,
      message:
        decision === "approve"
          ? "AI action approved successfully"
          : "AI action rejected successfully",
      approval: result,
    });
  } catch (error) {
    console.error("AI approval decision error:", error);

    const status =
      error instanceof AIPermissionError
        ? error.status || 403
        : 500;

    // Audit failures must not expose internal details.
    return NextResponse.json(
      {
        success: false,
        message:
          status === 403
            ? "You are not authorized to perform this action"
            : "Unable to process approval decision",
      },
      { status }
    );
  }
}
