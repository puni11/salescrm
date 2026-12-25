
import { getAIToolDefinition } from "@/lib/ai/tools/registry";

import {
  requireAIPermission,
} from "@/lib/ai/security/requireAIPermission";

import {
  validateToolInput,
} from "@/lib/ai/security/validateToolInput";

import {
  writeAIAuditLog,
} from "@/lib/ai/security/auditLog";

import {
  consumeAIApproval,
} from "@/lib/ai/security/approvals";

const TOOL_HANDLERS = new Map();

export function registerAIToolHandler(toolName, handler) {
  if (typeof toolName !== "string" || !toolName.trim()) {
    throw new Error("Tool name is required");
  }

  if (typeof handler !== "function") {
    throw new Error("Tool handler must be a function");
  }

  if (!getAIToolDefinition(toolName)) {
    throw new Error(`Tool is not registered: ${toolName}`);
  }

  if (TOOL_HANDLERS.has(toolName)) {
    throw new Error(`Tool handler already registered: ${toolName}`);
  }

  TOOL_HANDLERS.set(toolName, handler);
}

/**
 * Execute a registered AI tool.
 */
export async function executeAITool({
  toolName,
  input = {},
  approvalId = null,
}) {
  const definition = getAIToolDefinition(toolName);

  if (!definition) {
    throw new Error("Unknown AI tool");
  }

  // 1. Authenticate and authorize the user.
  const user = await requireAIPermission(
    definition.permission
  );

  // 2. Validate input against the application schema.
  const validatedInput = validateToolInput({
    input,
    required: definition.required || [],
    allowed: definition.allowed || [],
    objectIdFields: definition.objectIdFields || [],
  });

  // 3. Check handler registration.
  const handler = TOOL_HANDLERS.get(toolName);

  if (!handler) {
    throw new Error(`No handler registered for ${toolName}`);
  }

  // 4. Enforce server-side approval for write operations.
  if (definition.requiresConfirmation) {
    if (!approvalId) {
      await writeAIAuditLog({
        user,
        action: `${toolName}.confirmation_required`,
        resourceType: "system",
        outcome: "pending",
        metadata: {
          toolName,
          reason: "Server-side approval required",
        },
      });

      return {
        success: false,
        requiresConfirmation: true,
        message: "Approval is required before executing this action.",
      };
    }

    await consumeAIApproval({
      approvalId,
      user,
      toolName,
      input: validatedInput,
    });
  }

  const startedAt = Date.now();

  try {
    const result = await handler({
      user,
      input: validatedInput,
    });

    await writeAIAuditLog({
      user,
      action: toolName,
      resourceType: "system",
      outcome: "success",
      metadata: {
        toolName,
        durationMs: Date.now() - startedAt,
      },
    });

    return {
      success: true,
      data: result,
    };
  } catch (error) {
    await writeAIAuditLog({
      user,
      action: toolName,
      resourceType: "system",
      outcome: "failure",
      metadata: {
        toolName,
        durationMs: Date.now() - startedAt,
        reason: "Tool execution failed",
      },
    });

    throw error;
  }
}
