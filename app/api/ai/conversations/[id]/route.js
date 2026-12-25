
import { NextResponse } from "next/server";
import { getCurrentAIUser } from "@/lib/ai/security/getCurrentAIUser";
import {
  getConversation,
  deleteConversation,
} from "@/lib/ai/agent/conversationMemory";

// GET: Retrieve one conversation
export async function GET(request, { params }) {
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

    const { id } = await params;

    if (!id || typeof id !== "string") {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid conversation ID.",
        },
        { status: 400 }
      );
    }

    const conversation = await getConversation({
      user,
      conversationId: id,
    });

    if (!conversation) {
      return NextResponse.json(
        {
          success: false,
          message: "Conversation not found.",
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      conversation: {
        conversationId: conversation.conversationId,
        messages: conversation.messages || [],
        createdAt: conversation.createdAt || null,
        updatedAt: conversation.updatedAt || null,
      },
    });
  } catch (error) {
    console.error("AI conversation GET error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to retrieve conversation.",
      },
      { status: 500 }
    );
  }
}

// DELETE: Delete one conversation
export async function DELETE(request, { params }) {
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

    const { id } = await params;

    if (!id || typeof id !== "string") {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid conversation ID.",
        },
        { status: 400 }
      );
    }

    const result = await deleteConversation({
      user,
      conversationId: id,
    });

    if (!result?.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Conversation not found.",
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Conversation deleted successfully.",
    });
  } catch (error) {
    console.error("AI conversation DELETE error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to delete conversation.",
      },
      { status: 500 }
    );
  }
}
