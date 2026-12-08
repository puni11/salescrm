import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";

const BULK_STATUS_OPTIONS = [
  "New Lead",
  "Cold",
  "Warm",
  "Hot",
  "Callback",
  "Looking For a job",
];

const BULK_STATUS_TAGS = {
  "New Lead": [],

  Cold: [
    "Connected -Dropped Whatsapp",
    "Tried But Didn’t Connected",
    "Not Interested",
  ],

  Warm: [
    "Call after sometime",
    "Price Issue",
    "Timing Issues",
    "Counselled - Now Not Interested",
  ],

  Hot: [
    "Interested",
    "Demo Done",
    "Walk in",
    "Next Batch",
    "Waiting for approval",
  ],

  Callback: ["Call after sometime"],

  "Looking For a job": [],
};

export async function POST(req) {
  try {
    // Authentication
    const session = await getServerSession(authOptions);

    if (!session) {
      return NextResponse.json(
        {
          success: false,
          message: "Unauthorized",
        },
        { status: 401 }
      );
    }

    const body = await req.json();

    const { leadIds, status, tag } = body;

    // Validate lead IDs
    if (!Array.isArray(leadIds) || !leadIds.length) {
      return NextResponse.json(
        {
          success: false,
          message: "Please select leads",
        },
        { status: 400 }
      );
    }

    const validIds = [...new Set(leadIds.map(String))];

    if (
      validIds.some((id) => !ObjectId.isValid(id))
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid lead ID",
        },
        { status: 400 }
      );
    }

    // Validate status
    if (!BULK_STATUS_OPTIONS.includes(status)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid bulk status",
        },
        { status: 400 }
      );
    }

    // Validate tag against selected status
    const allowedTags = BULK_STATUS_TAGS[status] || [];

    if (
      tag &&
      (!allowedTags.includes(tag) ||
        ["Follow Up", "Demo req", "Demo Done"].includes(tag))
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid tag for selected status",
        },
        { status: 400 }
      );
    }

    const client = await clientPromise;
    const db = client.db("sales");

    const leadsCollection = db.collection("dm");

    const objectIds = validIds.map(
      (id) => new ObjectId(id)
    );

    const result = await leadsCollection.updateMany(
      {
        _id: { $in: objectIds },
      },
      {
        $set: {
          status,
          tags: tag ? [tag] : [],
          updatedAt: new Date(),
        },
      }
    );

    return NextResponse.json({
      success: true,
      message: "Bulk leads updated successfully",
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
    });

  } catch (error) {
    console.error("BULK_STATUS_TAG_ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to update selected leads",
      },
      { status: 500 }
    );
  }
}