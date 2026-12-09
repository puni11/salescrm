import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";

const SALES_DB = "sales";
const INTERNAL_DB = "internal";
const OFFSET = 330 * 60 * 1000; // Asia/Kolkata

function getMonthRange(month) {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) throw new Error("Invalid month. Use YYYY-MM");
  const y = Number(m[1]);
  const n = Number(m[2]);
  return {
    startDate: new Date(Date.UTC(y, n - 1, 1) - OFFSET),
    endDate: new Date(Date.UTC(y, n, 1) - OFFSET),
  };
}

const idVariants = (id) => [new ObjectId(id), String(id)];

// ⚠️ ADAPT TO YOUR SCHEMA: where is the fee actually received/paid stored?
// Reads assignment.paidAmount / receivedAmount, or sums assignment.payments[].amount
const receivedOf = (a) =>
  Number(a.paidAmount ?? a.receivedAmount) ||
  (Array.isArray(a.payments) ? a.payments.reduce((t, x) => t + (Number(x.amount) || 0), 0) : 0);
const r2 = (n) => Number((n || 0).toFixed(2));

// Value used by the batch filter / dropdown
const batchKey = (r) => r.batchId || r.batchName || "none";

// list must be sorted by assignedAt, _id. One student = one achievement per month.
function firstPerStudent(list) {
  const seen = new Set();
  return list.filter((a) => {
    if (!a.studentId) return false;
    const k = a.studentId.toString();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

async function authorize(counsellorId) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return { ok: false, status: 401, message: "Unauthorized" };
  const sid = String(session.user.id || session.user._id || "");
  if (session.user.role === "admin") return { ok: true };
  if (session.user.role === "counsellor" && sid === String(counsellorId)) return { ok: true };
  return { ok: false, status: 403, message: "Access denied" };
}

// GET /api/achievement/[id]?month=YYYY-MM&search=&batch=&sortBy=&order=&page=&limit=
export async function GET(request, { params }) {
  try {
    const { id } = await params;
    if (!ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, message: "Invalid counsellor id" }, { status: 400 });
    }
    const auth = await authorize(id);
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }

    const sp = new URL(request.url).searchParams;
    const month =
      sp.get("month") ||
      new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);
    const search = (sp.get("search") || "").trim().toLowerCase();
    const batch = (sp.get("batch") || "").trim(); // value from batchOptions
    const sortBy = ["assignedAt", "totalFee", "creditedAmount", "receivedAmount", "pendingAmount", "studentName"].includes(sp.get("sortBy"))
      ? sp.get("sortBy")
      : "assignedAt";
    const dir = sp.get("order") === "asc" ? 1 : -1;
    const page = Math.max(parseInt(sp.get("page"), 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(sp.get("limit"), 10) || 10, 1), 100);

    const { startDate, endDate } = getMonthRange(month);

    const client = await clientPromise;
    const salesDb = client.db(SALES_DB);
    const usersDb = client.db(INTERNAL_DB);
    const assignCol = salesDb.collection("student_batch_assignments");
    const splitCol = usersDb.collection("targetSplit");
    const idList = idVariants(id);

    const counsellor = await usersDb
      .collection("users")
      .findOne({ _id: new ObjectId(id), role: "counsellor" }, { projection: { _id: 1, name: 1 } });
    if (!counsellor) {
      return NextResponse.json({ success: false, message: "Counsellor not found" }, { status: 404 });
    }

    const allCounsellors = await usersDb
      .collection("users")
      .find({ role: "counsellor", isBlocked: { $ne: true } }, { projection: { _id: 1, name: 1 } })
      .sort({ name: 1 })
      .toArray();
    const nameOf = new Map(allCounsellors.map((c) => [c._id.toString(), c.name]));
    nameOf.set(id, counsellor.name);

    const targetDoc = await usersDb
      .collection("monthly_targets")
      .findOne({ month, counsellorId: { $in: idList } });
    const target = Number(targetDoc?.amount) || 0;

    const qualifying = (studentIds) =>
      assignCol
        .find(
          { studentId: { $in: studentIds }, assignedAt: { $gte: startDate, $lt: endDate }, totalFee: { $gt: 0 } },
          { projection: { _id: 1, studentId: 1, totalFee: 1, assignedAt: 1, batchId: 1, batchName: 1, paidAmount: 1, receivedAmount: 1, payments: 1 } }
        )
        .sort({ assignedAt: 1, _id: 1 })
        .toArray();

    // ---------- 1. Own students' assignments ----------
    const students = await salesDb
      .collection("dm")
      .find({ "assignedTo._id": { $in: idList } }, { projection: { _id: 1, name: 1 } })
      .toArray();
    const studentMap = new Map(students.map((s) => [s._id.toString(), s]));
    const own = students.length ? firstPerStudent(await qualifying(students.map((s) => s._id))) : [];

    // ---------- 2. Splits: given (on own assignments) + received (from others) ----------
    const [ownSplits, inSplits] = await Promise.all([
      own.length ? splitCol.find({ assignmentId: { $in: own.map((a) => a._id) } }).toArray() : [],
      splitCol.find({ month, splitCounsellorId: { $in: idList } }).toArray(),
    ]);
    const splitMap = new Map(ownSplits.map((s) => [s.assignmentId.toString(), s]));

    const rows = own.map((a) => {
      const fee = Number(a.totalFee) || 0;
      const s = splitMap.get(a._id.toString());
      const pct = s?.splitPercentage || 0;
      const cid = s?.splitCounsellorId?.toString() || null;
      return {
        type: "own",
        batchId: a.batchId ? String(a.batchId) : null,
        batchName: a.batchName || null,
        assignmentId: a._id.toString(),
        studentId: a.studentId.toString(),
        studentName: studentMap.get(a.studentId.toString())?.name || "Unknown",
        totalFee: fee,
        assignedAt: a.assignedAt,
        split: s
          ? { percentage: pct, counsellorId: cid, counsellorName: cid ? nameOf.get(cid) || "Unknown" : "No counsellor" }
          : null,
        creditedAmount: r2((fee * (100 - pct)) / 100),
        receivedAmount: r2((Math.min(receivedOf(a), fee) * (100 - pct)) / 100),
      };
    });

    // ---------- 3. Received splits (only if that assignment is the counted one) ----------
    if (inSplits.length) {
      const inAssignments = await assignCol
        .find({
          _id: { $in: inSplits.map((s) => s.assignmentId) },
          assignedAt: { $gte: startDate, $lt: endDate },
          totalFee: { $gt: 0 },
        })
        .toArray();
      const stIds = inAssignments.map((a) => a.studentId).filter(Boolean);
      const firsts = new Map(
        firstPerStudent(stIds.length ? await qualifying(stIds) : []).map((a) => [a.studentId.toString(), a._id.toString()])
      );
      const stDocs = stIds.length
        ? await salesDb.collection("dm").find({ _id: { $in: stIds } }, { projection: { name: 1, assignedTo: 1 } }).toArray()
        : [];
      const stMap = new Map(stDocs.map((s) => [s._id.toString(), s]));
      const sMap = new Map(inSplits.map((s) => [s.assignmentId.toString(), s]));

      for (const a of inAssignments) {
        const sid = a.studentId.toString();
        if (studentMap.has(sid) || firsts.get(sid) !== a._id.toString()) continue;
        const pct = sMap.get(a._id.toString()).splitPercentage;
        const fee = Number(a.totalFee) || 0;
        const st = stMap.get(sid);
        const from = st?.assignedTo?._id?.toString();
        rows.push({
          type: "received",
          batchId: a.batchId ? String(a.batchId) : null,
          batchName: a.batchName || null,
          assignmentId: a._id.toString(),
          studentId: sid,
          studentName: st?.name || "Unknown",
          totalFee: fee,
          assignedAt: a.assignedAt,
          split: { percentage: pct, counsellorId: id, counsellorName: counsellor.name },
          fromCounsellorName: from ? nameOf.get(from) || "Unknown" : "Unknown",
          creditedAmount: r2((fee * pct) / 100),
          receivedAmount: r2((Math.min(receivedOf(a), fee) * pct) / 100),
        });
      }
    }

    // ---------- 4. Summary (before filters, so progress stays correct) ----------
    const achievement = rows.reduce((s, r) => s + r.creditedAmount, 0);
    const splitGiven = rows.filter((r) => r.type === "own").reduce((s, r) => s + (r.totalFee - r.creditedAmount), 0);
    const splitReceived = rows.filter((r) => r.type === "received").reduce((s, r) => s + r.creditedAmount, 0);

    // Resolve batch names. ASSUMPTION: a "batches" collection in the sales db with a `name` field.
    const bIds = [...new Set(rows.filter((r) => !r.batchName && r.batchId && ObjectId.isValid(r.batchId)).map((r) => r.batchId))];
    if (bIds.length) {
      const batches = await salesDb
        .collection("batches")
        .find({ _id: { $in: bIds.map((b) => new ObjectId(b)) } }, { projection: { name: 1, batchName: 1 } })
        .toArray();
      const bMap = new Map(batches.map((b) => [b._id.toString(), b.name || b.batchName]));
      rows.forEach((r) => {
        if (!r.batchName) r.batchName = bMap.get(r.batchId) || null;
      });
    }

    rows.forEach((r) => {
      r.pendingAmount = r2(Math.max(r.creditedAmount - r.receivedAmount, 0));
    });
    const receivedTotal = rows.reduce((t, r) => t + r.receivedAmount, 0);
    const pendingTotal = rows.reduce((t, r) => t + r.pendingAmount, 0);
    const collectionPercentage = achievement > 0 ? (receivedTotal / achievement) * 100 : 0;
    const percentage = target > 0 ? (achievement / target) * 100 : 0;

    // Batch dropdown options (built from ALL rows, so the list stays stable while filtering)
    const batchOptMap = new Map();
    for (const r of rows) {
      const k = batchKey(r);
      if (!batchOptMap.has(k)) batchOptMap.set(k, { value: k, label: r.batchName || "No batch", count: 0 });
      batchOptMap.get(k).count += 1;
    }
    const batchOptions = [...batchOptMap.values()].sort((a, b) => a.label.localeCompare(b.label));

    // Daily series (IST day of assignment) for the trend chart
    const dayMap = new Map();
    for (const r of rows) {
      const k = new Date(new Date(r.assignedAt).getTime() + OFFSET).toISOString().slice(0, 10);
      const e = dayMap.get(k) || { date: k, achievement: 0, received: 0 };
      e.achievement += r.creditedAmount;
      e.received += r.receivedAmount;
      dayMap.set(k, e);
    }
    const daily = [...dayMap.values()]
      .sort((x, y) => x.date.localeCompare(y.date))
      .map((d) => ({ date: d.date, achievement: Math.round(d.achievement), received: Math.round(d.received) }));

    // ---------- 5. Batch filter / search / sort / paginate ----------
    let list = rows;
    if (batch) list = list.filter((r) => batchKey(r) === batch);
    if (search) {
      list = list.filter((r) => `${r.studentName} ${r.batchName || ""}`.toLowerCase().includes(search));
    }
    list = [...list].sort((a, b) => {
      if (sortBy === "studentName") return a.studentName.localeCompare(b.studentName) * dir;
      if (sortBy === "assignedAt") return (new Date(a.assignedAt) - new Date(b.assignedAt)) * dir;
      return (a[sortBy] - b[sortBy]) * dir;
    });

    // Totals of the filtered list (all pages)
    const totals = list.reduce(
      (t, r) => ({
        fee: t.fee + r.totalFee,
        credited: t.credited + r.creditedAmount,
        received: t.received + r.receivedAmount,
        pending: t.pending + r.pendingAmount,
      }),
      { fee: 0, credited: 0, received: 0, pending: 0 }
    );

    return NextResponse.json({
      success: true,
      month,
      counsellor: { counsellorId: id, counsellorName: counsellor.name },
      counsellorOptions: allCounsellors
        .filter((c) => c._id.toString() !== id)
        .map((c) => ({ id: c._id.toString(), name: c.name })),
      batchOptions,
      summary: {
        target,
        achievement: Math.round(achievement),
        remaining: Math.round(Math.max(target - achievement, 0)),
        percentage: Number(percentage.toFixed(2)),
        studentCount: rows.length,
        splitGiven: Math.round(splitGiven),
        splitReceived: Math.round(splitReceived),
        received: Math.round(receivedTotal),
        pending: Math.round(pendingTotal),
        collectionPercentage: Number(collectionPercentage.toFixed(2)),
        daily,
        status: target === 0 ? "target_not_assigned" : achievement >= target ? "achieved" : "pending",
      },
      students: {
        total: list.length,
        page,
        limit,
        totalPages: Math.ceil(list.length / limit),
        totals: {
          fee: Math.round(totals.fee),
          credited: Math.round(totals.credited),
          received: Math.round(totals.received),
          pending: Math.round(totals.pending),
        },
        data: list.slice((page - 1) * limit, page * limit),
      },
    });
  } catch (error) {
    console.error("Counsellor achievement API error:", error);
    return NextResponse.json(
      { success: false, message: error.message || "Failed to fetch counsellor achievement" },
      { status: error.message?.startsWith("Invalid month") ? 400 : 500 }
    );
  }
}