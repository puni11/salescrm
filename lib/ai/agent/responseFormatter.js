
function safeErrorMessage(error) {
  if (!error) {
    return "The requested CRM operation could not be completed.";
  }

  const status = error.status;

  if (status === 403) {
    return "You do not have permission to access this CRM information or perform this action.";
  }

  if (status === 404) {
    return "The requested CRM record was not found.";
  }

  if (status === 400) {
    return error.message || "The supplied tool arguments are invalid.";
  }

  return "The CRM operation failed. Please try again.";
}

/**
 * Format a tool execution result for the AI conversation.
 */
export function formatToolResult(execution) {
  if (!execution || typeof execution !== "object") {
    return {
      success: false,
      message: "Invalid tool execution result.",
    };
  }

  const {
    toolCallId = null,
    toolName = null,
    result,
  } = execution;

  if (!result || typeof result !== "object") {
    return {
      toolCallId,
      toolName,
      success: false,
      message: "The tool returned an invalid response.",
    };
  }

  if (result.requiresConfirmation) {
    return {
      toolCallId,
      toolName,
      success: false,
      requiresConfirmation: true,
      message:
        result.message ||
        "This action requires approval before execution.",
    };
  }

  if (result.success === false) {
    return {
      toolCallId,
      toolName,
      success: false,
      message: result.message || "The tool execution failed.",
    };
  }

  return {
    toolCallId,
    toolName,
    success: true,
    data: result.data ?? null,
  };
}

/**
 * Format unexpected exceptions safely.
 */
export function formatToolError({
  toolCallId = null,
  toolName = null,
  error,
}) {
  return {
    toolCallId,
    toolName,
    success: false,
    message: safeErrorMessage(error),
  };
}
