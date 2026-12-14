
import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";

export const dynamic = "force-dynamic";

const DB_NAME = "sales";
const COLLECTION = "dm";

export async function POST(request) {
  try {
    // Protect this bulk-update endpoint.
    const session =  await getServerSession(authOptions)


    if (!session) {
      return NextResponse.json(
        {
          success: false,
          message: "Normalization secret is not configured",
        },
        { status: 401}
      );
    }


    const client = await clientPromise;
    const db = client.db(DB_NAME);
    const collection = db.collection(COLLECTION);

    const filter = {
      $or: [
        { phone10: { $exists: false } },
        { phone10: null },
        { phone10: "" },
      ],
      phone: { $exists: true, $ne: null },
    };

    // Extract numeric characters from phone.
    const digitsExpression = {
      $reduce: {
        input: {
          $regexFindAll: {
            input: {
              $convert: {
                input: "$phone",
                to: "string",
                onError: "",
                onNull: "",
              },
            },
            regex: "[0-9]",
          },
        },
        initialValue: "",
        in: {
          $concat: ["$$value", "$$this.match"],
        },
      },
    };

    const normalizedExpression = {
      $let: {
        vars: {
          digits: digitsExpression,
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
    };

    // Update only records that normalize to 10 digits.
    // Invalid numbers are left unchanged.
    const result = await collection.updateMany(
      filter,
      [
        {
          $set: {
            _normalizedPhone10: normalizedExpression,
          },
        },
        {
          $set: {
            phone10: {
              $cond: [
                { $ne: ["$_normalizedPhone10", null] },
                "$_normalizedPhone10",
                "$$REMOVE",
              ],
            },
          },
        },
        {
          $unset: "_normalizedPhone10",
        },
      ]
    );

    return NextResponse.json({
      success: true,
      message: "Phone normalization completed",
      data: {
        matchedCount: result.matchedCount,
        modifiedCount: result.modifiedCount,
      },
    });

  } catch (error) {
    console.error("Normalize phone10 error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to normalize phone numbers",
      },
      { status: 500 }
    );
  }
}
