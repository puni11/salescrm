import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";

const DB = "sales"; // same DB as trainers
const STATUSES = ["active", "inactive"];
const TYPES = ["trainer", "external"];
const SORT_FIELDS = ["name", "percentage", "createdAt", "updatedAt"];
const CASE_INSENSITIVE = { locale: "en", strength: 2 };

// ---------- helpers ----------

async function checkAdmin() {
  const session = await getServerSession(authOptions);
  return Boolean(session?.user && session.user.role === "admin");
}

const fail = (message, status = 400) =>
  NextResponse.json({ success: false, message }, { status });

const unauthorized = () => fail("Unauthorized access", 403);

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const serialize = (doc) => ({
  ...doc,
  _id: undefined,
  id: doc._id.toString(),
  trainerId: doc.trainerId ? doc.trainerId.toString() : null,
});

async function getDb() {
  const client = await clientPromise;
  return client.db(DB);
}

/**
 * Validates and resolves a full vendor payload.
 * If trainerId is given, the trainer must exist and its name is used.
 * Returns { error, status? } or { value }.
 */
async function resolveVendor(db, { name, percentage, trainerId, status }) {
  const pct = Number(percentage);
  if (percentage === "" || percentage === null || percentage === undefined || !Number.isFinite(pct))
    return { error: "Percentage is required" };
  if (pct <= 0 || pct > 100) return { error: "Percentage must be more than 0 and at most 100" };

  if (!STATUSES.includes(status)) return { error: "Status must be active or inactive" };

  const base = {
    percentage: Math.round(pct * 100) / 100,
    status,
  };

  // Linked to a trainer
  if (trainerId) {
    if (!ObjectId.isValid(trainerId)) return { error: "Invalid trainer ID" };

    const trainer = await db
      .collection("trainers")
      .findOne({ _id: new ObjectId(trainerId) }, { projection: { name: 1 } });

    if (!trainer) return { error: "Selected trainer not found", status: 404 };

    return {
      value: { ...base, name: trainer.name, type: "trainer", trainerId: trainer._id },
    };
  }

  // External vendor
  const cleanName = typeof name === "string" ? name.trim() : "";
  if (!cleanName) return { error: "Vendor name is required" };
  if (cleanName.length > 150) return { error: "Name must be 150 characters or fewer" };

  return { value: { ...base, name: cleanName, type: "external", trainerId: null } };
}

/** Returns an error message if name or trainer is already used by another vendor. */
async function findConflict(vendors, value, excludeId) {
  const notSelf = excludeId ? { _id: { $ne: excludeId } } : {};

  if (value.trainerId) {
    const sameTrainer = await vendors.findOne({ ...notSelf, trainerId: value.trainerId });
    if (sameTrainer) return "This trainer is already added as a vendor";
  }

  const sameName = await vendors.findOne(
    { ...notSelf, name: value.name },
    { collation: CASE_INSENSITIVE }
  );
  if (sameName) return "A vendor with this name already exists";

  return null;
}

// ---------- GET ----------
// ?id=                      single vendor
// ?search=                  name contains (case-insensitive)
// ?type=trainer|external
// ?status=active|inactive
// ?minPercent=&maxPercent=
// ?sortBy=name|percentage|createdAt|updatedAt&sortOrder=asc|desc
// ?page=1&limit=10          (limit max 100)
export async function GET(request) {
  try {
    if (!(await checkAdmin())) return unauthorized();

    const sp = new URL(request.url).searchParams;
    const db = await getDb();
    const vendors = db.collection("vendors");

    const id = sp.get("id");
    if (id) {
      if (!ObjectId.isValid(id)) return fail("Invalid vendor ID");
      const doc = await vendors.findOne({ _id: new ObjectId(id) });
      if (!doc) return fail("Vendor not found", 404);
      return NextResponse.json({ success: true, data: serialize(doc) });
    }

    // Filters shared by the list and the type counts
    const baseFilter = {};

    const search = sp.get("search")?.trim();
    if (search) baseFilter.name = { $regex: escapeRegex(search), $options: "i" };

    const status = sp.get("status");
    if (status) {
      if (!STATUSES.includes(status)) return fail("Invalid status filter");
      baseFilter.status = status;
    }

    const min = Number(sp.get("minPercent"));
    const max = Number(sp.get("maxPercent"));
    if (sp.get("minPercent") || sp.get("maxPercent")) {
      baseFilter.percentage = {};
      if (sp.get("minPercent") && Number.isFinite(min)) baseFilter.percentage.$gte = min;
      if (sp.get("maxPercent") && Number.isFinite(max)) baseFilter.percentage.$lte = max;
      if (!Object.keys(baseFilter.percentage).length) delete baseFilter.percentage;
    }

    const type = sp.get("type");
    if (type && !TYPES.includes(type)) return fail("Invalid type filter");
    const filter = type ? { ...baseFilter, type } : baseFilter;

    const sortBy = SORT_FIELDS.includes(sp.get("sortBy")) ? sp.get("sortBy") : "createdAt";
    const sortOrder = sp.get("sortOrder") === "asc" ? 1 : -1;

    const page = Math.max(1, parseInt(sp.get("page"), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(sp.get("limit"), 10) || 10));

    const [items, total, typeAgg] = await Promise.all([
      vendors
        .find(filter)
        .collation(CASE_INSENSITIVE)
        .sort({ [sortBy]: sortOrder, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
      vendors.countDocuments(filter),
      vendors
        .aggregate([{ $match: baseFilter }, { $group: { _id: "$type", count: { $sum: 1 } } }])
        .toArray(),
    ]);

    const typeCounts = { all: 0, trainer: 0, external: 0 };
    typeAgg.forEach(({ _id, count }) => {
      if (_id in typeCounts) typeCounts[_id] = count;
      typeCounts.all += count;
    });

    return NextResponse.json({
      success: true,
      data: items.map(serialize),
      typeCounts,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (error) {
    console.error("GET vendors error:", error);
    return fail("Failed to fetch vendors", 500);
  }
}

// ---------- POST ----------
// { name, percentage, trainerId?, status? }
// With trainerId the trainer's name is used and `name` is ignored.
export async function POST(request) {
  try {
    if (!(await checkAdmin())) return unauthorized();

    const body = await request.json();
    const db = await getDb();
    const vendors = db.collection("vendors");

    const { error, status, value } = await resolveVendor(db, {
      ...body,
      status: body.status ?? "active",
    });
    if (error) return fail(error, status);

    const conflict = await findConflict(vendors, value);
    if (conflict) return fail(conflict, 409);

    const now = new Date();
    const doc = { ...value, createdAt: now, updatedAt: now };
    const result = await vendors.insertOne(doc);

    return NextResponse.json(
      {
        success: true,
        message: "Vendor created",
        data: serialize({ _id: result.insertedId, ...doc }),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST vendor error:", error);
    return fail("Failed to create vendor", 500);
  }
}

// ---------- PUT ----------
// { id, name?, percentage?, trainerId?, status? }
// trainerId: string links a trainer, null converts to an external vendor,
// omitted keeps the current link.
export async function PUT(request) {
  try {
    if (!(await checkAdmin())) return unauthorized();

    const body = await request.json();
    if (!body.id || !ObjectId.isValid(body.id)) return fail("Valid vendor ID is required");

    const db = await getDb();
    const vendors = db.collection("vendors");
    const _id = new ObjectId(body.id);

    const existing = await vendors.findOne({ _id });
    if (!existing) return fail("Vendor not found", 404);

    const trainerId =
      body.trainerId !== undefined ? body.trainerId : existing.trainerId?.toString() ?? null;

    const { error, status, value } = await resolveVendor(db, {
      name: body.name ?? existing.name,
      percentage: body.percentage ?? existing.percentage,
      status: body.status ?? existing.status,
      trainerId,
    });
    if (error) return fail(error, status);

    const conflict = await findConflict(vendors, value, _id);
    if (conflict) return fail(conflict, 409);

    await vendors.updateOne({ _id }, { $set: { ...value, updatedAt: new Date() } });
    const updated = await vendors.findOne({ _id });

    return NextResponse.json({
      success: true,
      message: "Vendor updated",
      data: serialize(updated),
    });
  } catch (error) {
    console.error("PUT vendor error:", error);
    return fail("Failed to update vendor", 500);
  }
}

// ---------- DELETE ?id= ----------
export async function DELETE(request) {
  try {
    if (!(await checkAdmin())) return unauthorized();

    const id = new URL(request.url).searchParams.get("id");
    if (!id || !ObjectId.isValid(id)) return fail("Valid vendor ID is required");

    const db = await getDb();
    const result = await db.collection("vendors").deleteOne({ _id: new ObjectId(id) });
    if (!result.deletedCount) return fail("Vendor not found", 404);

    return NextResponse.json({ success: true, message: "Vendor deleted" });
  } catch (error) {
    console.error("DELETE vendor error:", error);
    return fail("Failed to delete vendor", 500);
  }
}