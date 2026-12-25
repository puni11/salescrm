
import { executeAITool } from "@/lib/ai/tools/executor";
import { registerAITools } from "@/lib/ai/tools/registerTools";

/**
 * Normalize tool calls returned by different AI providers.
 */
function normalizeToolCall(toolCall) {
  if (!toolCall || typeof toolCall !== "object") {
    throw new Error("Invalid tool call");
  }

  const functionData =
    toolCall.functionCall ||
    toolCall.function ||
    toolCall;

  const toolName = functionData.name;

  if (typeof toolName !== "string" || !toolName.trim()) {
    throw new Error("Tool name is missing");
  }

  const rawArguments =
    functionData.args ??
    functionData.arguments ??
    {};

  let input;

  if (typeof rawArguments === "string") {
    try {
      input = JSON.parse(rawArguments);
    } catch {
      throw new Error("Tool arguments contain invalid JSON");
    }
  } else {
    input = rawArguments;
  }

  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    throw new Error("Tool arguments must be an object");
  }

  return {
    toolCallId: toolCall.id || null,
    toolName: toolName.trim(),
    input,
  };
}

/**
 * Execute one AI-generated tool call.
 */
export async function runAIToolCall({
  toolCall,
  approvalId = null,
}) {
  // Register CRM handlers before executing tools.
  registerAITools();

  const normalized = normalizeToolCall(toolCall);

  const result = await executeAITool({
    toolName: normalized.toolName,
    input: normalized.input,
    approvalId,
  });

  return {
    toolCallId: normalized.toolCallId,
    toolName: normalized.toolName,
    result,
  };
}
