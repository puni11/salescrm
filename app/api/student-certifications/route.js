import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";

// Stored next to the certifications collection
const DB = "internal";
const COLLECTION = "student_certifications";
// Who can see certification sales vs. who can add/change/remove them
const READ_ROLES = ["admin", "counsellor", "placemenCell"];
const WRITE_ROLES = ["admin", "counsellor"];

// ---------- helpers ----------

async function getSessionUser(roles = WRITE_ROLES) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !roles.includes(session.user.role)) return null;
  return session.user;
}

const fail = (message, status = 400) =>
  NextResponse.json({ success: false, message }, { status });

const unauthorized = () => fail("Unauthorized access", 403);

const serialize = (doc) => ({
  ...doc,
  _id: undefined,
  id: doc._id.toString(),
  studentId: doc.studentId.toString(),
  batchId: doc.batchId.toString(),
  certificationId: doc.certificationId.toString(),
});

async function getDb() {
  const client = await clientPromise;
  return client.db(DB);
}

// ---------- GET ----------
// GET /api/student-certifications?studentId=ID            all for a student
// GET /api/student-certifications?batchId=ID              all sold in a batch (+ summary)
// GET /api/student-certifications?studentId=ID&batchId=ID  one student's batch
export async function GET(request) {
  try {
    if (!(await getSessionUser(READ_ROLES))) return unauthorized();

    const sp = new URL(request.url).searchParams;
    const studentId = sp.get("studentId");
    const batchId = sp.get("batchId");

    if (!studentId && !batchId) return fail("studentId or batchId is required");
    if (studentId && !ObjectId.isValid(studentId)) return fail("Invalid student ID");
    if (batchId && !ObjectId.isValid(batchId)) return fail("Invalid batch ID");

    const filter = {};
    if (studentId) filter.studentId = new ObjectId(studentId);
    if (batchId) filter.batchId = new ObjectId(batchId);

    const db = await getDb();
    const records = await db.collection(COLLECTION).find(filter).sort({ updatedAt: -1 }).toArray();

    const summary = records.reduce(
      (acc, r) => {
        acc.count += 1;
        acc.landingTotal += Number(r.landingPrice) || 0;
        acc.mrpTotal += Number(r.mrp) || 0;
        return acc;
      },
      { count: 0, landingTotal: 0, mrpTotal: 0 }
    );

    return NextResponse.json({
      success: true,
      count: records.length,
      summary,
      data: records.map(serialize),
    });
  } catch (error) {
    console.error("GET student certifications error:", error);
    return fail("Failed to fetch student certifications", 500);
  }
}

// ---------- PUT (create or replace) ----------
// Body: { studentId, batchId, certificationId }
// One certification per student per batch. The landing price is read from the
// certifications collection on the server and saved as a snapshot.
export async function PUT(request) {
  try {
    const user = await getSessionUser(WRITE_ROLES);
    if (!user) return unauthorized();

    const { studentId, batchId, certificationId } = await request.json();

    if (!studentId || !ObjectId.isValid(studentId)) return fail("Valid student ID is required");
    if (!batchId || !ObjectId.isValid(batchId)) return fail("Valid batch ID is required");
    if (!certificationId || !ObjectId.isValid(certificationId))
      return fail("Valid certification ID is required");

    const db = await getDb();

    const certification = await db.collection("certifications").findOne({
      _id: new ObjectId(certificationId),
      status: "active",
    });

    if (!certification) return fail("Certification not found or not active", 404);

    const now = new Date();
    const filter = { studentId: new ObjectId(studentId), batchId: new ObjectId(batchId) };

    const result = await db.collection(COLLECTION).findOneAndUpdate(
      filter,
      {
        $set: {
          certificationId: certification._id,
          certificationName: certification.name,
          landingPrice: certification.landingPrice,
          mrp: certification.mrp,
          updatedAt: now,
          updatedBy: { id: user.id ?? null, name: user.name ?? null },
        },
        $setOnInsert: {
          ...filter,
          createdAt: now,
          createdBy: { id: user.id ?? null, name: user.name ?? null },
        },
      },
      { upsert: true, returnDocument: "after" }
    );

    // mongodb driver v6 returns the doc; v4/v5 return { value }
    const doc = result?.value ?? result;

    return NextResponse.json({
      success: true,
      message: "Certification saved for this batch",
      data: serialize(doc),
    });
  } catch (error) {
    console.error("PUT student certification error:", error);
    return fail("Failed to save certification", 500);
  }
}

// ---------- DELETE ----------
// DELETE /api/student-certifications?studentId=ID&batchId=ID
// Safe to call when nothing exists (used when "No" is chosen).
export async function DELETE(request) {
  try {
    if (!(await getSessionUser(WRITE_ROLES))) return unauthorized();

    const sp = new URL(request.url).searchParams;
    const studentId = sp.get("studentId");
    const batchId = sp.get("batchId");

    if (!studentId || !ObjectId.isValid(studentId)) return fail("Valid student ID is required");
    if (!batchId || !ObjectId.isValid(batchId)) return fail("Valid batch ID is required");

    const db = await getDb();
    const result = await db.collection(COLLECTION).deleteOne({
      studentId: new ObjectId(studentId),
      batchId: new ObjectId(batchId),
    });

    return NextResponse.json({
      success: true,
      deleted: result.deletedCount > 0,
      message: result.deletedCount ? "Certification removed" : "Nothing to remove",
    });
  } catch (error) {
    console.error("DELETE student certification error:", error);
    return fail("Failed to remove certification", 500);
  }
}