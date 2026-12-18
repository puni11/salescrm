import clientPromise from "@/lib/mongodb"
import { ObjectId } from "mongodb"

export async function POST(req) {
  try {
    const body = await req.json()

    const {
      name,
      email,
      phone,
      profile,
      consent,
      source,
      course,
      medium,
      campaign,
      term,
      content,
      counsellor,
      gclid
    } = body

    // 1. Core Field Validation
    if (!name || !phone) {
      return Response.json(
        { success: false, error: "Missing required contact fields", message: "Name and phone are required" },
        { status: 400 }
      )
    }

    if (!counsellor || !ObjectId.isValid(counsellor)) {
      return Response.json(
        { success: false, error: "Invalid counsellor", message: "A valid counsellor is required" },
        { status: 400 }
      )
    }

    // 2. Server-side metadata
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0] || "::1"
    const userAgent = req.headers.get("user-agent") || ""

    const client = await clientPromise
    const db = client.db("sales")
    const db2 = client.db("internal")

    const counsellorFind = await db2
      .collection("users")
      .findOne({ _id: new ObjectId(counsellor) })

    if (!counsellorFind) {
      return Response.json(
        { success: false, error: "Counsellor not found", message: "Counsellor not found" },
        { status: 404 }
      )
    }

    const now = new Date()

    const newLead = {
      name,
      email: email || "",
      phone,
      phone10: String(phone).replace(/\D/g, "").slice(-10), // used to match call logs
      course: course || "",
      profile: profile || "other",
      consent: Boolean(consent),
      source: source || "",
      medium: medium || "",
      campaign: campaign || "",
      term: term || "",
      content: content || "",
      gclid: gclid || "",
      ip,
      userAgent,
      status: "New Lead",
      assignedTo: {
        _id: counsellorFind._id,
        name: counsellorFind.name
      },
      comments: [],
      createdAt: now,
      updatedAt: now
    }

    await db.collection("dm").insertOne(newLead)

    return Response.json({ success: true })
  } catch (error) {
    console.error("Database Insert Error:", error)
    return Response.json(
      { success: false, error: true, message: error.message },
      { status: 500 }
    )
  }
}