
import clientPromise from "@/lib/mongodb";

export async function syncLeadSources() {
  try {
    const client = await clientPromise;
    const db = client.db("sales");

    const dm = db.collection("dm");
    const leadSources = db.collection("lead_sources");

    // Get all unique source names
    const sources = await dm.distinct("source");

    const uniqueSources = [
      ...new Set(
        sources
          .filter((source) => typeof source === "string")
          .map((source) => source.trim())
          .filter(Boolean)
      ),
    ];

    let insertedCount = 0;

    for (const source of uniqueSources) {
      const result = await leadSources.updateOne(
        {
          name: {
            $regex: `^${source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
            $options: "i",
          },
        },
        {
          $setOnInsert: {
            name: source,
            createdAt: new Date(),
          },
        },
        { upsert: true }
      );

      if (result.upsertedCount > 0) {
        insertedCount++;
      }
    }

    return {
      success: true,
      totalUniqueSources: uniqueSources.length,
      insertedCount,
      message: "Lead sources synced successfully",
    };

  } catch (error) {
    console.error("Sync lead sources error:", error);

    return {
      success: false,
      message: error.message,
    };
  }
}
