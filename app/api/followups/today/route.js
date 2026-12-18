
import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";
import { ObjectId } from "mongodb";

export async function GET(request) {
  try {
    const session = await getServerSession(authOptions);

    if (!session) {
      return NextResponse.json(
        { success: false, message: "You are Not Authorised" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);

    // Get selected date, default to today in IST
    const selectedDate = searchParams.get("date");

    const istOffset = 5.5 * 60 * 60 * 1000;

    let year, month, date;

    if (selectedDate) {
      // Validate YYYY-MM-DD
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(selectedDate);

      if (!match) {
        return NextResponse.json(
          {
            success: false,
            message: "Invalid date format. Use YYYY-MM-DD",
          },
          { status: 400 }
        );
      }

      year = Number(match[1]);
      month = Number(match[2]) - 1;
      date = Number(match[3]);

      // Validate actual calendar date
      const checkDate = new Date(Date.UTC(year, month, date));

      if (
        checkDate.getUTCFullYear() !== year ||
        checkDate.getUTCMonth() !== month ||
        checkDate.getUTCDate() !== date
      ) {
        return NextResponse.json(
          {
            success: false,
            message: "Invalid calendar date",
          },
          { status: 400 }
        );
      }
    } else {
      // Current date in IST
      const now = new Date();
      const istNow = new Date(now.getTime() + istOffset);

      year = istNow.getUTCFullYear();
      month = istNow.getUTCMonth();
      date = istNow.getUTCDate();
    }

    // Start of selected day in IST converted to UTC
    const startOfDayIST = new Date(
      Date.UTC(year, month, date, 0, 0, 0, 0) - istOffset
    );

    // Start of next day in IST converted to UTC
    const startOfTomorrowIST = new Date(
      Date.UTC(year, month, date + 1, 0, 0, 0, 0) - istOffset
    );

    const client = await clientPromise;
    const db = client.db("sales");

    const pipeline = [
      {
        $match: {
          followUpDate: {
            $gte: startOfDayIST,
            $lt: startOfTomorrowIST,
          },
        },
      },
      {
        $lookup: {
          from: "dm",
          localField: "leadId",
          foreignField: "_id",
          as: "lead",
        },
      },
      {
        $unwind: "$lead",
      },
    ];

    // Counsellors can only see follow-ups for their assigned leads
    if (session.user.role === "counsellor") {
      pipeline.push({
        $match: {
          "lead.assignedTo._id": new ObjectId(session.user.id),
        },
      });
    }

    pipeline.push(
      {
        $project: {
          _id: 1,
          name: "$lead.name",
          phone: "$lead.phone",
          course: "$lead.course",
          leadStatus: "$lead.status",
          followUpStatus: "$status",
          followUpDate: 1,
          followUpTime: 1,
          comment: 1,
        },
      },
      {
        $sort: {
          followUpDate: 1,
        },
      }
    );

    const followups = await db
      .collection("followUp")
      .aggregate(pipeline)
      .toArray();

    return NextResponse.json({
      success: true,
      count: followups.length,
      date:
        selectedDate ||
        `${year}-${String(month + 1).padStart(2, "0")}-${String(date).padStart(2, "0")}`,
      data: followups,
    });
  } catch (error) {
    console.error("Follow-ups error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to fetch follow-ups",
      },
      { status: 500 }
    );
  }
}
