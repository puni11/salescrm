
import { NextResponse } from "next/server";

import { getCurrentAIUser } from "@/lib/ai/security/getCurrentAIUser";
import { getAIClient } from "@/lib/ai/client";

import {
  createConversation,
  getConversation,
  appendConversationMessages,
} from "@/lib/ai/agent/conversationMemory";

import { runAgent } from "@/lib/ai/agent/agentLoop";

export const runtime = "nodejs";

const MAX_MESSAGE_LENGTH = 12000;

export async function POST(request) {
  try {
    // 1. Authenticate the CRM user.
    const user = await getCurrentAIUser();

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          message: "Authentication required",
        },
        { status: 401 }
      );
    }

    // 2. Parse and validate request.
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
      message,
      conversationId = null,
    } = body || {};

    if (
      typeof message !== "string" ||
      !message.trim()
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Message is required",
        },
        { status: 400 }
      );
    }

    const userMessage = message.trim();

    if (userMessage.length > MAX_MESSAGE_LENGTH) {
      return NextResponse.json(
        {
          success: false,
          message: "Message is too long",
        },
        { status: 400 }
      );
    }

    if (
      conversationId !== null &&
      (
        typeof conversationId !== "string" ||
        conversationId.length > 100
      )
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid conversation ID",
        },
        { status: 400 }
      );
    }

    // 3. Create or load the conversation.
    let activeConversationId = conversationId;

    if (!activeConversationId) {
      const conversation = await createConversation(user);
      activeConversationId = conversation.conversationId;
    }

    const existingConversation = await getConversation({
      user,
      conversationId: activeConversationId,
    });

    if (!existingConversation) {
      return NextResponse.json(
        {
          success: false,
          message: "Conversation not found",
        },
        { status: 404 }
      );
    }

    // 4. Save the new user message.
    await appendConversationMessages({
      user,
      conversationId: activeConversationId,
      messages: [
        {
          role: "user",
          content: userMessage,
        },
      ],
    });

    // 5. Load updated conversation history.
    const updatedConversation = await getConversation({
      user,
      conversationId: activeConversationId,
    });

    // 6. Load the active provider configuration.
    const {
      client,
      provider,
      model,
    } = await getAIClient();

    // 7. Run the agent.
    const agentResponse = await runAgent({
      client,
      provider,
      model,
      user,
      messages: updatedConversation.messages,
    });

    if (!agentResponse?.success) {
      throw new Error("AI agent could not generate a response");
    }

    // 8. Save assistant response.
    await appendConversationMessages({
      user,
      conversationId: activeConversationId,
      messages: [
        {
          role: "assistant",
          content: agentResponse.message || "",
        },
      ],
    });

    // 9. Return response.
    return NextResponse.json({
      success: true,
      conversationId: activeConversationId,
      message: agentResponse.message,
      toolRounds: agentResponse.toolRounds || 0,
      limitReached: agentResponse.limitReached || false,
    });
  } catch (error) {
    console.error("AI chat API error:", error);

    return NextResponse.json(
      {
        success: false,
        message:
          "Unable to process your AI request. Please try again.",
      },
      { status: 500 }
    );
  }
}
