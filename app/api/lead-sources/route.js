
import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";

export const dynamic = "force-dynamic";

async function getCollections() {
  const client = await clientPromise;
  const db = client.db("sales");

  return {
    dm: db.collection("dm"),
    sources: db.collection("lead_sources"),
  };
}

// GET: Fetch all unique saved sources
export async function GET() {
  try {
    const { sources } = await getCollections();

    const data = await sources
      .find({}, { projection: { name: 1 } })
      .sort({ name: 1 })
      .toArray();

    return NextResponse.json({
      success: true,
      count: data.length,
      data: data.map((item) => ({
        _id: item._id,
        name: item.name,
      })),
    });
  } catch (error) {
    console.error("Fetch lead sources error:", error);

    return NextResponse.json(
      { success: false, message: "Failed to fetch sources" },
      { status: 500 }
    );
  }
}

// POST: Sync unique sources from dm collection
export async function POST() {
  try {
    const { dm, sources } = await getCollections();

    const rawSources = await dm.distinct("source");

    // Remove empty values and duplicates (case-insensitive)
    const uniqueSources = new Map();

    for (const value of rawSources) {
      if (typeof value !== "string") continue;

      const name = value.trim();
      if (!name) continue;

      const key = name.toLowerCase();

      if (!uniqueSources.has(key)) {
        uniqueSources.set(key, name);
      }
    }

    let insertedCount = 0;

    for (const name of uniqueSources.values()) {
      const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

      const existing = await sources.findOne({
        name: {
          $regex: `^${escapedName}$`,
          $options: "i",
        },
      });

      if (!existing) {
        await sources.insertOne({
          name,
          createdAt: new Date(),
          updatedAt: new Date(),
        });

        insertedCount++;
      }
    }

    const allSources = await sources
      .find({}, { projection: { name: 1 } })
      .sort({ name: 1 })
      .toArray();

    return NextResponse.json({
      success: true,
      message: "Sources synced successfully",
      insertedCount,
      totalSources: allSources.length,
      data: allSources.map((item) => ({
        _id: item._id,
        name: item.name,
      })),
    });
  } catch (error) {
    console.error("Sync lead sources error:", error);

    return NextResponse.json(
      { success: false, message: "Failed to sync sources" },
      { status: 500 }
    );
  }
}
