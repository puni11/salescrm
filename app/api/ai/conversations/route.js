
import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getCurrentAIUser } from "@/lib/ai/security/getCurrentAIUser";
import { createConversation } from "@/lib/ai/agent/conversationMemory";

const DB_NAME = "sales";
const COLLECTION_NAME = "ai_conversations";

// GET: List authenticated user's conversations
export async function GET() {
  try {
    const user = await getCurrentAIUser();

    if (!user?.id) {
      return NextResponse.json(
        {
          success: false,
          message: "Unauthorized",
        },
        { status: 401 }
      );
    }

    const client = await clientPromise;
    const db = client.db(DB_NAME);

    const conversations = await db
      .collection(COLLECTION_NAME)
      .find(
        {
          userId: String(user.id),
        },
        {
          projection: {
            conversationId: 1,
            messages: 1,
            createdAt: 1,
            updatedAt: 1,
          },
        }
      )
      .sort({ updatedAt: -1 })
      .limit(100)
      .toArray();

    const formattedConversations = conversations.map((conversation) => {
      const messages = Array.isArray(conversation.messages)
        ? conversation.messages
        : [];

      const firstUserMessage = messages.find(
        (item) =>
          item.role === "user" &&
          typeof item.content === "string"
      );

      const lastMessage = [...messages]
        .reverse()
        .find(
          (item) =>
            ["user", "assistant"].includes(item.role) &&
            typeof item.content === "string"
        );

      return {
        id: conversation.conversationId,
        title: firstUserMessage?.content
          ? firstUserMessage.content.slice(0, 60)
          : "New conversation",
        preview: lastMessage?.content
          ? lastMessage.content.slice(0, 120)
          : "",
        createdAt: conversation.createdAt || null,
        updatedAt:
          conversation.updatedAt ||
          conversation.createdAt ||
          null,
      };
    });

    return NextResponse.json({
      success: true,
      conversations: formattedConversations,
      total: formattedConversations.length,
    });
  } catch (error) {
    console.error("AI conversations GET error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to fetch conversations.",
      },
      { status: 500 }
    );
  }
}

// POST: Create a new conversation
export async function POST() {
  try {
    const user = await getCurrentAIUser();

    if (!user?.id) {
      return NextResponse.json(
        {
          success: false,
          message: "Unauthorized",
        },
        { status: 401 }
      );
    }

    const conversation = await createConversation(user);

    // IMPORTANT:
    // conversationMemory returns conversationId,
    // not necessarily MongoDB _id or id.
    if (!conversation?.conversationId) {
      console.error(
        "Conversation creation returned unexpected data:",
        conversation
      );

      throw new Error("Conversation ID was not generated.");
    }

    return NextResponse.json(
      {
        success: true,
        message: "Conversation created successfully.",
        conversationId: conversation.conversationId,
        createdAt: conversation.createdAt || new Date(),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("AI conversations POST error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to create a new conversation.",
      },
      { status: 500 }
    );
  }
}
