import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import crypto from "crypto";

import clientPromise from "@/lib/mongodb";
import { saveEnquiry } from "@/lib/security";

export const runtime = "nodejs";

const ASSIGNED_TO = {
  _id: new ObjectId("6a50991f338a623acd94650a"),
  name: "Nilay Sharma",
};

function clean(value) {
  return String(value ?? "").trim();
}

function verifySecret(req) {
  const received = req.headers.get("x-crm-secret") || "";
  const expected = process.env.GOOGLE_SHEETS_WEBHOOK_SECRET || "";

  if (!received || !expected) return false;

  const receivedBuffer = Buffer.from(received);
  const expectedBuffer = Buffer.from(expected);

  return (
    receivedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(receivedBuffer, expectedBuffer)
  );
}

export async function POST(req) {
  try {
    if (!verifySecret(req)) {
      return NextResponse.json(
        { success: false, message: "Unauthorized." },
        { status: 401 }
      );
    }

    const body = await req.json();

    const sourceKey = clean(body.sourceKey);
    const name = clean(body.name);
    const email = clean(body.email).toLowerCase();
    const phone = clean(body.mobile);
    const course = clean(body.course);
    const enquiryFor = clean(body.enquiryFor);
    const message = clean(body.message);
    const city = clean(body.city);

    if (!sourceKey) {
      return NextResponse.json(
        { success: false, message: "sourceKey is required." },
        { status: 400 }
      );
    }

    if (!name || name.length < 2) {
      return NextResponse.json(
        { success: false, message: "Valid name is required." },
        { status: 400 }
      );
    }

    const digits = phone.replace(/\D/g, "");

    if (digits.length < 7 || digits.length > 15) {
      return NextResponse.json(
        { success: false, message: "Valid mobile number is required." },
        { status: 400 }
      );
    }

    if (
      email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid email address." },
        { status: 400 }
      );
    }

    const client = await clientPromise;
    const db = client.db("sales");

    // Unique index makes retries safe: one CRM enquiry per sheet row key.
    await db.collection("dm").createIndex(
      { sourceKey: 1 },
      {
        unique: true,
        partialFilterExpression: {
          sourceKey: { $exists: true },
        },
        name: "unique_google_sheets_source_key",
      }
    );

    const existing = await db.collection("dm").findOne({ sourceKey });

    if (existing) {
      return NextResponse.json({
        success: true,
        duplicate: true,
        message: "This spreadsheet row was already imported.",
      });
    }

    try {
      const result = await saveEnquiry(db, {
        formType: "course",
        form: "ap2v",

        name,
        phone,
        email,
        enquiryFor,
        message,
        course,
        city,
        source:"Facebook Ad",
        from: "ap2v",

        sourceKey,
        sourceType: "ads",
        sourceSpreadsheetId: clean(body.spreadsheetId),
        sourceSheetId: clean(body.sheetId),
        sourceRow: Number(body.rowNumber) || null,

        ip: "Google Apps Script",
        userAgent: "Google Apps Script",
        origin: "google_sheets",
        referer: "",

        assignedTo: ASSIGNED_TO,
      });

      return NextResponse.json(
        {
          success: true,
          message: "Enquiry imported successfully.",
          insertedId: result.insertedId?.toString(),
        },
        { status: 201 }
      );
    } catch (error) {
      // Another simultaneous request may have inserted this same row.
      if (error?.code === 11000) {
        return NextResponse.json({
          success: true,
          duplicate: true,
          message: "This spreadsheet row was already imported.",
        });
      }

      throw error;
    }
  } catch (error) {
    console.error("Google Sheets CRM integration error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to import enquiry.",
      },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json(
    { success: false, message: "Method not allowed." },
    { status: 405 }
  );
}