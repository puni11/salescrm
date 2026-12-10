import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";

const COLLECTION = "certifications";
const STATUSES = ["active", "inactive", "draft"];
const SORT_FIELDS = ["name", "landingPrice", "mrp", "createdAt", "updatedAt"];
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

const serialize = (doc) => ({ ...doc, id: doc._id.toString(), _id: undefined });

async function getCollection() {
  const client = await clientPromise;
  return client.db("internal").collection(COLLECTION);
}

/**
 * Validates a full certification payload.
 * Returns { error } or { value }.
 */
function validateCertification({ name, landingPrice, mrp, status }) {
  const cleanName = typeof name === "string" ? name.trim() : "";
  if (!cleanName) return { error: "Certification name is required" };
  if (cleanName.length > 150) return { error: "Name must be 150 characters or fewer" };

  const lp = Number(landingPrice);
  const m = Number(mrp);

  if (landingPrice === "" || landingPrice === null || !Number.isFinite(lp) || lp < 0)
    return { error: "Landing price must be zero or more" };
  if (mrp === "" || mrp === null || !Number.isFinite(m) || m <= 0)
    return { error: "MRP must be greater than zero" };
  if (lp > m) return { error: "Landing price can't be higher than MRP" };
  if (!STATUSES.includes(status))
    return { error: `Status must be one of: ${STATUSES.join(", ")}` };

  return {
    value: {
      name: cleanName,
      landingPrice: Math.round(lp * 100) / 100,
      mrp: Math.round(m * 100) / 100,
      status,
    },
  };
}

// ---------- GET: list with filters + pagination, or one by ?id= ----------
// Query params:
//   id, search, status, minPrice, maxPrice (on landingPrice),
//   sortBy (name|landingPrice|mrp|createdAt|updatedAt), sortOrder (asc|desc),
//   page (default 1), limit (default 10, max 100)
export async function GET(request) {
  try {
    if (!(await checkAdmin())) return unauthorized();

    const sp = new URL(request.url).searchParams;
    const certifications = await getCollection();

    // Single record
    const id = sp.get("id");
    if (id) {
      if (!ObjectId.isValid(id)) return fail("Invalid certification ID");
      const doc = await certifications.findOne({ _id: new ObjectId(id) });
      if (!doc) return fail("Certification not found", 404);
      return NextResponse.json({ success: true, data: serialize(doc) });
    }

    // Filters
    const baseFilter = {};

    const search = sp.get("search")?.trim();
    if (search) baseFilter.name = { $regex: escapeRegex(search), $options: "i" };

    const minPrice = sp.get("minPrice");
    const maxPrice = sp.get("maxPrice");
    if (minPrice || maxPrice) {
      baseFilter.landingPrice = {};
      if (minPrice && Number.isFinite(Number(minPrice)))
        baseFilter.landingPrice.$gte = Number(minPrice);
      if (maxPrice && Number.isFinite(Number(maxPrice)))
        baseFilter.landingPrice.$lte = Number(maxPrice);
      if (!Object.keys(baseFilter.landingPrice).length) delete baseFilter.landingPrice;
    }

    const status = sp.get("status");
    if (status && !STATUSES.includes(status)) return fail("Invalid status filter");
    const filter = status ? { ...baseFilter, status } : baseFilter;

    // Sort
    const sortBy = SORT_FIELDS.includes(sp.get("sortBy")) ? sp.get("sortBy") : "createdAt";
    const sortOrder = sp.get("sortOrder") === "asc" ? 1 : -1;

    // Pagination
    const page = Math.max(1, parseInt(sp.get("page"), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(sp.get("limit"), 10) || 10));

    const [items, total, statusAgg] = await Promise.all([
      certifications
        .find(filter)
        .collation(CASE_INSENSITIVE)
        .sort({ [sortBy]: sortOrder, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
      certifications.countDocuments(filter),
      // Counts per status for the current search/price filters (used by tabs)
      certifications
        .aggregate([{ $match: baseFilter }, { $group: { _id: "$status", count: { $sum: 1 } } }])
        .toArray(),
    ]);

    const statusCounts = { all: 0, active: 0, inactive: 0, draft: 0 };
    statusAgg.forEach(({ _id, count }) => {
      if (_id in statusCounts) statusCounts[_id] = count;
      statusCounts.all += count;
    });

    return NextResponse.json({
      success: true,
      data: items.map(serialize),
      statusCounts,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error("GET certifications error:", error);
    return fail("Failed to fetch certifications", 500);
  }
}

// ---------- POST: create ----------
export async function POST(request) {
  try {
    if (!(await checkAdmin())) return unauthorized();

    const body = await request.json();
    const { error, value } = validateCertification({
      ...body,
      status: body.status ?? "active",
    });
    if (error) return fail(error);

    const certifications = await getCollection();

    const duplicate = await certifications.findOne(
      { name: value.name },
      { collation: CASE_INSENSITIVE }
    );
    if (duplicate) return fail("A certification with this name already exists", 409);

    const now = new Date();
    const newDoc = { ...value, createdAt: now, updatedAt: now };
    const result = await certifications.insertOne(newDoc);

    return NextResponse.json(
      {
        success: true,
        message: "Certification created",
        data: { ...newDoc, id: result.insertedId.toString() },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST certification error:", error);
    return fail("Failed to create certification", 500);
  }
}

// ---------- PUT: update (partial fields allowed) ----------
export async function PUT(request) {
  try {
    if (!(await checkAdmin())) return unauthorized();

    const body = await request.json();
    const { id } = body;
    if (!id || !ObjectId.isValid(id)) return fail("Valid certification ID is required");

    const certifications = await getCollection();
    const _id = new ObjectId(id);

    const existing = await certifications.findOne({ _id });
    if (!existing) return fail("Certification not found", 404);

    // Merge incoming fields over existing ones, then validate the final record
    const merged = {
      name: body.name !== undefined ? body.name : existing.name,
      landingPrice: body.landingPrice !== undefined ? body.landingPrice : existing.landingPrice,
      mrp: body.mrp !== undefined ? body.mrp : existing.mrp,
      status: body.status !== undefined ? body.status : existing.status,
    };

    const { error, value } = validateCertification(merged);
    if (error) return fail(error);

    const duplicate = await certifications.findOne(
      { _id: { $ne: _id }, name: value.name },
      { collation: CASE_INSENSITIVE }
    );
    if (duplicate) return fail("Another certification already uses this name", 409);

    const updated = await certifications.findOneAndUpdate(
      { _id },
      { $set: { ...value, updatedAt: new Date() } },
      { returnDocument: "after" }
    );

    // mongodb driver v6 returns the doc; v4/v5 return { value }
    const doc = updated?.value ?? updated;

    return NextResponse.json({
      success: true,
      message: "Certification updated",
      data: serialize(doc),
    });
  } catch (error) {
    console.error("PUT certification error:", error);
    return fail("Failed to update certification", 500);
  }
}

// ---------- DELETE: ?id= ----------
export async function DELETE(request) {
  try {
    if (!(await checkAdmin())) return unauthorized();

    const id = new URL(request.url).searchParams.get("id");
    if (!id || !ObjectId.isValid(id)) return fail("Valid certification ID is required");

    const certifications = await getCollection();
    const result = await certifications.deleteOne({ _id: new ObjectId(id) });

    if (result.deletedCount === 0) return fail("Certification not found", 404);

    return NextResponse.json({ success: true, message: "Certification deleted" });
  } catch (error) {
    console.error("DELETE certification error:", error);
    return fail("Failed to delete certification", 500);
  }
}