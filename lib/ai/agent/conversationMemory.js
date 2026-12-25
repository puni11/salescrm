
import { randomUUID } from "crypto";

import clientPromise from "@/lib/mongodb";

const COLLECTION = "ai_conversations";

const MAX_MESSAGES = 30;
const MAX_MESSAGE_LENGTH = 12000;

function getCollection() {
  if (!clientPromise) {
    throw new Error("MongoDB connection is not configured");
  }

  return clientPromise.then((client) =>
    client.db("sales").collection(COLLECTION)
  );
}

function validateUser(user) {
  if (!user?.id || !user?.role) {
    throw new Error("Authenticated AI user is required");
  }
}

function validateMessage(message) {
  if (!message || typeof message !== "object") {
    throw new Error("Invalid conversation message");
  }

  const allowedRoles = ["user", "assistant", "tool"];

  if (!allowedRoles.includes(message.role)) {
    throw new Error("Unsupported conversation message role");
  }

  if (
    typeof message.content === "string" &&
    message.content.length > MAX_MESSAGE_LENGTH
  ) {
    throw new Error("Conversation message is too long");
  }

  return {
    role: message.role,
    content: message.content ?? null,
    ...(message.tool_call_id
      ? { tool_call_id: message.tool_call_id }
      : {}),
    ...(message.tool_calls
      ? { tool_calls: message.tool_calls }
      : {}),
    ...(message.name ? { name: message.name } : {}),
  };
}

/**
 * Create a new conversation for the authenticated user.
 */
export async function createConversation(user) {
  validateUser(user);

  const collection = await getCollection();

  const now = new Date();
  const conversationId = randomUUID();

  await collection.insertOne({
    conversationId,
    userId: String(user.id),
    userRole: user.role,
    messages: [],
    createdAt: now,
    updatedAt: now,
  });

  return {
    conversationId,
    createdAt: now,
  };
}

/**
 * Retrieve a conversation belonging to the authenticated user.
 */
export async function getConversation({
  user,
  conversationId,
}) {
  validateUser(user);

  if (!conversationId || typeof conversationId !== "string") {
    throw new Error("Valid conversation ID is required");
  }

  const collection = await getCollection();

  const conversation = await collection.findOne(
    {
      conversationId,
      userId: String(user.id),
    },
    {
      projection: {
        _id: 0,
        conversationId: 1,
        messages: 1,
        createdAt: 1,
        updatedAt: 1,
      },
    }
  );

  if (!conversation) {
    return null;
  }

  return conversation;
}

/**
 * Append server-generated conversation messages.
 */
export async function appendConversationMessages({
  user,
  conversationId,
  messages,
}) {
  validateUser(user);

  if (!conversationId || typeof conversationId !== "string") {
    throw new Error("Valid conversation ID is required");
  }

  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error("At least one message is required");
  }

  const validatedMessages = messages.map(validateMessage);

  const collection = await getCollection();

  const now = new Date();

  const result = await collection.updateOne(
    {
      conversationId,
      userId: String(user.id),
    },
    {
      $push: {
        messages: {
          $each: validatedMessages,
          $slice: -MAX_MESSAGES,
        },
      },
      $set: {
        updatedAt: now,
      },
    }
  );

  if (result.matchedCount === 0) {
    throw new Error("Conversation not found");
  }

  return {
    success: true,
    messageCount: validatedMessages.length,
  };
}

/**
 * Delete a conversation belonging to the authenticated user.
 */
export async function deleteConversation({
  user,
  conversationId,
}) {
  validateUser(user);

  if (!conversationId || typeof conversationId !== "string") {
    throw new Error("Valid conversation ID is required");
  }

  const collection = await getCollection();

  const result = await collection.deleteOne({
    conversationId,
    userId: String(user.id),
  });

  return {
    success: result.deletedCount === 1,
  };
}
