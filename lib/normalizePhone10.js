
import clientPromise from "@/lib/mongodb";

export async function normalizePhone10() {
  try {
    const client = await clientPromise;
    const db = client.db("sales");
    const collection = db.collection("dm");

    const result = await collection.updateMany(
      {
        $or: [
          { phone10: { $exists: false } },
          { phone10: null },
          { phone10: "" },
        ],
        phone: { $exists: true, $ne: null },
      },
      [
        {
          $set: {
            _normalizedPhone10: {
              $let: {
                vars: {
                  digits: {
                    $reduce: {
                      input: {
                        $regexFindAll: {
                          input: { $toString: "$phone" },
                          regex: "[0-9]",
                        },
                      },
                      initialValue: "",
                      in: {
                        $concat: ["$$value", "$$this.match"],
                      },
                    },
                  },
                },
                in: {
                  $switch: {
                    branches: [
                      {
                        case: {
                          $eq: [{ $strLenCP: "$$digits" }, 10],
                        },
                        then: "$$digits",
                      },
                      {
                        case: {
                          $and: [
                            {
                              $eq: [
                                { $strLenCP: "$$digits" },
                                12,
                              ],
                            },
                            {
                              $eq: [
                                { $substrCP: ["$$digits", 0, 2] },
                                "91",
                              ],
                            },
                          ],
                        },
                        then: {
                          $substrCP: ["$$digits", 2, 10],
                        },
                      },
                    ],
                    default: null,
                  },
                },
              },
            },
          },
        },
        {
          $set: {
            phone10: {
              $ifNull: ["$_normalizedPhone10", "$$REMOVE"],
            },
          },
        },
        {
          $unset: "_normalizedPhone10",
        },
      ]
    );

    return {
      success: true,
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
    };
  } catch (error) {
    console.error("Normalize phone10 error:", error);

    return {
      success: false,
      message: error.message,
    };
  }
}
