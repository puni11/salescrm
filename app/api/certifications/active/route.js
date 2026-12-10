import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";

// Roles allowed to pick a certification while assigning a batch
const ALLOWED_ROLES = ["admin", "counsellor"];

// GET /api/certifications/active
// Returns only active certifications with the fields needed for selection.
export async function GET() {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user || !ALLOWED_ROLES.includes(session.user.role)) {
      return NextResponse.json(
        { success: false, message: "Unauthorized access" },
        { status: 403 }
      );
    }

    const client = await clientPromise;

    const certifications = await client
      .db("internal")
      .collection("certifications")
      .find({ status: "active" }, { projection: { name: 1, landingPrice: 1, mrp: 1 } })
      .collation({ locale: "en", strength: 2 })
      .sort({ name: 1 })
      .toArray();

    return NextResponse.json({
      success: true,
      count: certifications.length,
      data: certifications.map((c) => ({
        id: c._id.toString(),
        name: c.name,
        landingPrice: c.landingPrice,
        mrp: c.mrp,
      })),
    });
  } catch (error) {
    console.error("GET active certifications error:", error);

    return NextResponse.json(
      { success: false, message: "Failed to fetch certifications" },
      { status: 500 }
    );
  }
}