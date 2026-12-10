import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";

const IST = "+05:30";

const fail = (message, status = 400) =>
  NextResponse.json({ success: false, message }, { status });

// Start of a month in IST, as a Date. offset = 0 this month, -1 previous, 1 next.
function monthStart(month, offset = 0) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + offset, 1));
  const ym = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  return new Date(`${ym}-01T00:00:00${IST}`);
}

const istDay = (date) =>
  new Date(date).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

const round = (n) => Math.round(n * 100) / 100;

// GET /api/certifications/report?month=YYYY-MM
// Certifications sold (student_certifications created) in the month, IST.
export async function GET(request) {
  try {
    const session = await getServerSession(authOptions);
    if (session?.user?.role !== "admin") return fail("Unauthorized access", 403);

    const month = new URL(request.url).searchParams.get("month");
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || "")) {
      return fail("Invalid month. Use YYYY-MM");
    }

    const start = monthStart(month);
    const end = monthStart(month, 1);
    const prevStart = monthStart(month, -1);

    const client = await clientPromise;
    const db = client.db("internal");
    const sales = db.collection("student_certifications");

    const [records, prevAgg, catalogue] = await Promise.all([
      sales.find({ createdAt: { $gte: start, $lt: end } }).sort({ createdAt: -1 }).toArray(),
      sales
        .aggregate([
          { $match: { createdAt: { $gte: prevStart, $lt: start } } },
          { $group: { _id: null, count: { $sum: 1 }, revenue: { $sum: "$landingPrice" } } },
        ])
        .toArray(),
      db
        .collection("certifications")
        .find({ status: "active" }, { projection: { name: 1, landingPrice: 1 } })
        .toArray(),
    ]);

    // ----- summary -----
    const revenue = records.reduce((s, r) => s + (Number(r.landingPrice) || 0), 0);
    const mrpValue = records.reduce((s, r) => s + (Number(r.mrp) || 0), 0);
    const students = new Set(records.map((r) => String(r.studentId))).size;

    // ----- by certification -----
    const byCert = new Map();
    for (const r of records) {
      const key = String(r.certificationId);
      const row = byCert.get(key) || {
        certificationId: key,
        name: r.certificationName,
        count: 0,
        revenue: 0,
        mrpValue: 0,
      };
      row.count += 1;
      row.revenue += Number(r.landingPrice) || 0;
      row.mrpValue += Number(r.mrp) || 0;
      byCert.set(key, row);
    }
    const byCertification = [...byCert.values()]
      .map((row) => ({
        ...row,
        avgPrice: round(row.revenue / row.count),
        share: revenue ? round((row.revenue / revenue) * 100) : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    // Active certifications with no sale this month
    const notSold = catalogue
      .filter((c) => !byCert.has(c._id.toString()))
      .map((c) => ({ id: c._id.toString(), name: c.name, landingPrice: c.landingPrice }))
      .sort((a, b) => a.name.localeCompare(b.name));

    // ----- by seller (who added the certification) -----
    const bySellerMap = new Map();
    for (const r of records) {
      const key = String(r.createdBy?.id || "unknown");
      const row = bySellerMap.get(key) || {
        id: key,
        name: r.createdBy?.name || "Unknown",
        count: 0,
        revenue: 0,
      };
      row.count += 1;
      row.revenue += Number(r.landingPrice) || 0;
      bySellerMap.set(key, row);
    }
    const bySeller = [...bySellerMap.values()]
      .map((row) => ({ ...row, share: revenue ? round((row.revenue / revenue) * 100) : 0 }))
      .sort((a, b) => b.revenue - a.revenue);

    // ----- daily trend (every day of the month) -----
    const daily = [];
    for (let d = new Date(start); d < end; d = new Date(d.getTime() + 86400000)) {
      daily.push({ date: istDay(d), count: 0, revenue: 0 });
    }
    const dayIndex = Object.fromEntries(daily.map((d, i) => [d.date, i]));
    for (const r of records) {
      const i = dayIndex[istDay(r.createdAt)];
      if (i !== undefined) {
        daily[i].count += 1;
        daily[i].revenue += Number(r.landingPrice) || 0;
      }
    }

    const prev = prevAgg[0] || { count: 0, revenue: 0 };

    return NextResponse.json({
      success: true,
      month,
      summary: {
        count: records.length,
        revenue,
        mrpValue,
        discount: Math.max(mrpValue - revenue, 0),
        students,
        avgPrice: records.length ? round(revenue / records.length) : 0,
        activeCatalogue: catalogue.length,
        previous: { count: prev.count, revenue: prev.revenue },
      },
      byCertification,
      bySeller,
      notSold,
      daily,
      records: records.map((r) => ({
        id: r._id.toString(),
        soldAt: r.createdAt,
        studentId: String(r.studentId),
        studentName: r.studentName || null,
        batchId: String(r.batchId),
        batchName: r.batchName || null,
        certificationName: r.certificationName,
        landingPrice: r.landingPrice,
        mrp: r.mrp,
        soldBy: r.createdBy?.name || null,
      })),
    });
  } catch (error) {
    console.error("GET certification report error:", error);
    return fail("Failed to build certification report", 500);
  }
}