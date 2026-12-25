
import { getAIProviderTools } from "@/lib/ai/agent/toolDefinitions";
import { buildSystemPrompt } from "@/lib/ai/agent/systemPrompt";
import { runAIToolCall } from "@/lib/ai/agent/toolRunner";

import {
  formatToolResult,
  formatToolError,
} from "@/lib/ai/agent/responseFormatter";

const MAX_TOOL_ROUNDS = 5;

function getMessageText(content) {
  if (typeof content === "string") {
    return content;
  }

  if (Array.isArray(content)) {
    return content
      .filter(
        (part) =>
          part?.type === "text" &&
          typeof part.text === "string"
      )
      .map((part) => part.text)
      .join("\n");
  }

  return "";
}

function normalizeHistory(messages = []) {
  if (!Array.isArray(messages)) {
    return [];
  }

  return messages
    .filter(
      (message) =>
        ["user", "assistant"].includes(message?.role) &&
        typeof message.content === "string"
    )
    .map((message) => ({
      role: message.role,
      content: message.content,
    }));
}

/**
 * Run OpenAI-compatible agent.
 * Supports OpenAI and OpenRouter.
 */
async function runOpenAICompatibleAgent({
  client,
  model,
  user,
  messages,
  approvalId = null,
}) {
  const tools = getAIProviderTools("openai");

  const conversation = [
    {
      role: "system",
      content: buildSystemPrompt({ user }),
    },
    ...normalizeHistory(messages),
  ];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await client.chat.completions.create({
      model,
      messages: conversation,
      tools,
      tool_choice: "auto",
      reasoning_effort: "none",
    });

    const choice = response?.choices?.[0];
    const assistantMessage = choice?.message;

    // Log useful response diagnostics without logging CRM data.
    console.log("AI provider response diagnostics:", {
      provider: "openai-compatible",
      model,
      round,
      hasChoices: Array.isArray(response?.choices),
      choiceCount: response?.choices?.length || 0,
      finishReason: choice?.finish_reason || null,
      hasMessage: Boolean(assistantMessage),
      contentType: typeof assistantMessage?.content,
      contentLength:
        typeof assistantMessage?.content === "string"
          ? assistantMessage.content.length
          : null,
      toolCallCount:
        assistantMessage?.tool_calls?.length || 0,
      hasRefusal: Boolean(assistantMessage?.refusal),
      usage: response?.usage || null,
    });

    if (!assistantMessage) {
      console.error(
        "AI provider returned no assistant message",
        {
          model,
          round,
          finishReason: choice?.finish_reason || null,
          responseId: response?.id || null,
        }
      );

      throw new Error(
        "AI provider returned no assistant message. Check the server diagnostics."
      );
    }

    conversation.push(assistantMessage);

    const toolCalls = assistantMessage.tool_calls || [];

    // Handle model refusal.
    if (assistantMessage.refusal) {
      return {
        success: true,
        message: assistantMessage.refusal,
        toolRounds: round,
      };
    }

    // No tool calls: extract final text.
    if (toolCalls.length === 0) {
      const answer = getMessageText(
        assistantMessage.content
      );

      if (!answer.trim()) {
        console.error("AI returned an empty response:", {
          model,
          round,
          finishReason: choice?.finish_reason || null,
          messageRole: assistantMessage.role || null,
          hasRefusal: Boolean(assistantMessage.refusal),
          responseId: response?.id || null,
        });

        throw new Error(
          `AI model returned an empty answer. Finish reason: ${
            choice?.finish_reason || "unknown"
          }`
        );
      }

      return {
        success: true,
        message: answer,
        toolRounds: round,
      };
    }

    // Execute requested tools.
    for (const toolCall of toolCalls) {
      let formattedResult;

      try {
        const execution = await runAIToolCall({
          toolCall,
          approvalId,
        });

        formattedResult = formatToolResult(execution);
      } catch (error) {
        console.error("AI tool execution failed:", {
          toolName: toolCall.function?.name,
          message: error.message,
          status: error.status || null,
        });

        formattedResult = formatToolError({
          toolCallId: toolCall.id,
          toolName: toolCall.function?.name,
          error,
        });
      }

      conversation.push({
        role: "tool",
        tool_call_id: toolCall.id,
        content: JSON.stringify(formattedResult),
      });
    }
  }

  return {
    success: true,
    message:
      "I reached the maximum number of tool operations for this request. Please narrow down your question or ask me to continue.",
    toolRounds: MAX_TOOL_ROUNDS,
    limitReached: true,
  };
}

/**
 * Run Gemini agent.
 */
async function runGeminiAgent({
  client,
  model,
  user,
  messages,
  approvalId = null,
}) {
  const tools = getAIProviderTools("gemini");

  const contents = normalizeHistory(messages).map(
    (message) => ({
      role: message.role === "assistant" ? "model" : "user",
      parts: [{ text: message.content }],
    })
  );

  const config = {
    systemInstruction: buildSystemPrompt({ user }),
    tools,
  };

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await client.models.generateContent({
      model,
      contents,
      config,
    });

    const parts =
      response?.candidates?.[0]?.content?.parts || [];

    console.log("Gemini response diagnostics:", {
      model,
      round,
      candidateCount: response?.candidates?.length || 0,
      partCount: parts.length,
      finishReason:
        response?.candidates?.[0]?.finishReason || null,
      hasText: parts.some(
        (part) => typeof part.text === "string"
      ),
      functionCallCount: parts.filter(
        (part) => part.functionCall
      ).length,
    });

    if (parts.length === 0) {
      throw new Error(
        "Gemini returned no response parts. Check server diagnostics."
      );
    }

    contents.push({
      role: "model",
      parts,
    });

    const functionCalls = parts.filter(
      (part) => part.functionCall
    );

    if (functionCalls.length === 0) {
      const answer = parts
        .filter(
          (part) => typeof part.text === "string"
        )
        .map((part) => part.text)
        .join("\n");

      if (!answer.trim()) {
        throw new Error(
          "Gemini returned an empty answer without function calls."
        );
      }

      return {
        success: true,
        message: answer,
        toolRounds: round,
      };
    }

    const functionResponses = [];

    for (const part of functionCalls) {
      const functionCall = part.functionCall;

      let formattedResult;

      try {
        const execution = await runAIToolCall({
          toolCall: {
            functionCall,
            id: functionCall.id || null,
          },
          approvalId,
        });

        formattedResult = formatToolResult(execution);
      } catch (error) {
        console.error("Gemini tool execution failed:", {
          toolName: functionCall.name,
          message: error.message,
        });

        formattedResult = formatToolError({
          toolCallId: functionCall.id || null,
          toolName: functionCall.name,
          error,
        });
      }

      functionResponses.push({
        functionResponse: {
          name: functionCall.name,
          response: formattedResult,
        },
      });
    }

    contents.push({
      role: "user",
      parts: functionResponses,
    });
  }

  return {
    success: true,
    message:
      "I reached the maximum number of tool operations for this request. Please narrow down your question or ask me to continue.",
    toolRounds: MAX_TOOL_ROUNDS,
    limitReached: true,
  };
}

/**
 * Main provider-independent agent entry point.
 */
export async function runAgent({
  client,
  provider,
  model,
  user,
  messages,
  approvalId = null,
}) {
  if (!client || !provider || !model) {
    throw new Error(
      "AI provider configuration is incomplete"
    );
  }

  if (!user?.id || !user?.role) {
    throw new Error(
      "Authenticated user context is required"
    );
  }

  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error(
      "Conversation messages are required"
    );
  }

  if (
    provider === "openai" ||
    provider === "openrouter"
  ) {
    return runOpenAICompatibleAgent({
      client,
      model,
      user,
      messages,
      approvalId,
    });
  }

  if (provider === "gemini") {
    return runGeminiAgent({
      client,
      model,
      user,
      messages,
      approvalId,
    });
  }

  throw new Error("Unsupported AI provider");
}
