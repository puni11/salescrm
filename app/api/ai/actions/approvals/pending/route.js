
import { NextResponse } from "next/server";

import clientPromise from "@/lib/mongodb";

import {
  requireAIPermission,
  AIPermissionError,
} from "@/lib/ai/security/requireAIPermission";

export const runtime = "nodejs";

export async function GET(request) {
  try {
    // 1. Only authorized approvers can view pending requests.
    await requireAIPermission("ai.actions.approve");

    // 2. Connect to MongoDB.
    const client = await clientPromise;

    if (!client) {
      throw new Error("MongoDB client unavailable");
    }

    // 3. Read pagination parameters.
    const { searchParams } = new URL(request.url);

    const requestedLimit = Number(
      searchParams.get("limit") || 20
    );

    const requestedPage = Number(
      searchParams.get("page") || 1
    );

    const limit = Number.isInteger(requestedLimit)
      ? Math.min(Math.max(requestedLimit, 1), 100)
      : 20;

    const page = Number.isInteger(requestedPage)
      ? Math.max(requestedPage, 1)
      : 1;

    const skip = (page - 1) * limit;

    // 4. Only return unexpired pending requests.
    const now = new Date();

    const collection = client
      .db("sales")
      .collection("ai_action_approvals");

    const filter = {
      status: "pending",
      expiresAt: { $gt: now },
    };

    // 5. Fetch requests and total count.
    const [approvals, total] = await Promise.all([
      collection
        .find(filter)
        .project({
          _id: 1,
          requesterId: 1,
          requesterRole: 1,
          toolName: 1,
          status: 1,
          createdAt: 1,
          expiresAt: 1,
        })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),

      collection.countDocuments(filter),
    ]);

    // 6. Return safe response data.
    return NextResponse.json({
      success: true,
      approvals: approvals.map((item) => ({
        id: item._id,
        requesterId: item.requesterId,
        requesterRole: item.requesterRole,
        toolName: item.toolName,
        status: item.status,
        createdAt: item.createdAt,
        expiresAt: item.expiresAt,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error(
      "Pending AI approvals error:",
      error
    );

    const status =
      error instanceof AIPermissionError
        ? error.status || 403
        : error.status || 500;

    return NextResponse.json(
      {
        success: false,
        message:
          status === 500
            ? "Unable to fetch pending approvals"
            : error.message,
      },
      { status }
    );
  }
}
