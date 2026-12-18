import clientPromise from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";
import { after, NextResponse } from "next/server";
import { sendMail } from "@/lib/sendMail";
import { ObjectId } from "mongodb";
import welcomeHtml from "@/lib/emailHtml/welcomeHtml";
import { getLeadAssignment } from "@/lib/leadAssignment";
import { sendPushNotification } from "@/lib/sendPushNotification";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, X-Requested-With, Accept",
  "Access-Control-Max-Age": "86400",
};

// Sort options (_id keeps pagination stable when values are equal)
const SORT_OPTIONS = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  updated_newest: { updatedAt: -1, _id: -1 },
  updated_oldest: { updatedAt: 1, _id: 1 },
  name: { name: 1, _id: 1 },
};

// Makes user input safe to use inside $regex
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function GET(req) {
  try {
    const session = await getServerSession(authOptions);

    if (!session) {
      return NextResponse.json(
        { success: false, message: "You are Not Authorised" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(req.url);

    const page = parseInt(searchParams.get("page")) || 1;
    const limit = parseInt(searchParams.get("limit")) || 20;
    const search = searchParams.get("search") || "";
    const course = searchParams.get("course") || "";
    const sort = searchParams.get("sort");
    const tag = searchParams.get("tag");
    const fromDate = searchParams.get("fromDate");
    const from = searchParams.get("from") || "All";
    const toDate = searchParams.get("toDate");
    const status = searchParams.get("status");
    const source = searchParams.get("source");
    const campaign = searchParams.get("campaign");
    const dateFilter = searchParams.get("dateFilter");
    const counsellorId = searchParams.get("counsellorId") || "";
    const skip = (page - 1) * limit;

    const client = await clientPromise;
    const db = client.db("sales");

    const query = {};

    if (session.user.role !== "admin") {
      const SPECIAL_USER_ID = "6a87f6bcdde10a504a995702";

      const SPECIAL_COURSES = [
        "Azure + Azure DevOps",
        "RedHat + CKA Affordable Certification",
        "GenAi",
      ];

      // Special user can see ALL leads from these courses
      if (session.user.id === SPECIAL_USER_ID) {
        query.course = { $in: SPECIAL_COURSES };
      } else {
        // Everyone else sees only their assigned leads
        query["assignedTo._id"] = new ObjectId(session.user.id);
      }
    }

    // Search
    if (search) {
      const term = escapeRegex(search);
      query.$or = [
        { name: { $regex: term, $options: "i" } },
        { email: { $regex: term, $options: "i" } },
        { phone: { $regex: term, $options: "i" } },
        { profile: { $regex: term, $options: "i" } },
        { ip: { $regex: term, $options: "i" } },
      ];
    }

    // Filters
    if (status) {
      if (status === "Course Interested") {
        query.status = { $in: ["Interested", "Course Interested"] };
      } else {
        query.status = status;
      }
    }

    if (campaign) query.campaign = campaign;

    // Counsellors cannot override their own restriction
    if (counsellorId && session.user.role !== "counsellor") {
      query["assignedTo._id"] = new ObjectId(counsellorId);
    }

    if (tag && tag !== "All") {
      query.tags = tag;
    }

    // Source filter
    const SOURCE_TYPES = [
      "Direct", "Google", "Facebook", "Instagram", "LinkedIn", "Twitter", "Referral", "GS1",
    ];

    if (source && source !== "All") {
      if (source === "Referral") {
        const excludedSources = SOURCE_TYPES.filter((s) => s !== "Referral");
        query.source = {
          $exists: true,
          $nin: [
            null,
            "",
            ...excludedSources.map((s) => new RegExp(`^${s}`, "i")),
          ],
        };
      } else if (source.toLowerCase() === "instagram" || source.toLowerCase() === "ig") {
        // Catches "Instagram", "instagram", "IG", "ig", etc.
        query.source = { $regex: "^(Instagram|IG)", $options: "i" };
      } else {
        query.source = { $regex: `^${escapeRegex(source)}`, $options: "i" };
      }
    }

    // Website filter ($and so it doesn't overwrite the search $or)
    if (from !== "All") {
      if (from === "GRRAS") {
        query.$and = [
          {
            $or: [
              { from: { $exists: false } },
              { from: null },
              { from: "" },
              { from: "GRRAS" },
            ],
          },
        ];
      } else {
        query.from = from;
      }
    }

    // Keeps the special user inside their allowed courses
    if (course) {
      if (query.course?.$in && !query.course.$in.includes(course)) {
        query.course = { $in: [] };
      } else {
        query.course = course;
      }
    }

    // ------------------------------------------
    // STATS PREPARATION (base query without dates for accurate trends)
    // ------------------------------------------
    const baseQuery = { ...query };
    const now = new Date();
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(now.getDate() - 7);
    const fourteenDaysAgo = new Date(now);
    fourteenDaysAgo.setDate(now.getDate() - 14);

    // Custom date range
    if (fromDate || toDate) {
      query.createdAt = {};
      if (fromDate) query.createdAt.$gte = new Date(fromDate);
      if (toDate) {
        const to = new Date(toDate);
        to.setHours(23, 59, 59, 999);
        query.createdAt.$lte = to;
      }
    }
    // Quick filters
    else if (dateFilter && dateFilter !== "All") {
      const start = new Date();
      if (dateFilter === "Today") start.setHours(0, 0, 0, 0);
      else if (dateFilter === "Last3") start.setDate(now.getDate() - 3);
      else if (dateFilter === "Last7") start.setDate(now.getDate() - 7);
      else if (dateFilter === "Last30") start.setDate(now.getDate() - 30);
      query.createdAt = { $gte: start };
    }

    // Sorting
    const sortOption = SORT_OPTIONS[sort] || SORT_OPTIONS.newest;

    // ------------------------------------------
    // STATS AGGREGATION PIPELINE
    // ------------------------------------------
    const NEW_STATUSES = ["New Lead", "untouched", "New Leads", "New"];
    const isNew = { $in: ["$status", NEW_STATUSES] };
    const inLast7 = { $gte: ["$createdAt", sevenDaysAgo] };
    const inPrevious7 = {
      $and: [
        { $gte: ["$createdAt", fourteenDaysAgo] },
        { $lt: ["$createdAt", sevenDaysAgo] },
      ],
    };
    const countIf = (condition) => ({ $sum: { $cond: [condition, 1, 0] } });
    const sourceMatches = (regex) => ({
      $regexMatch: { input: { $ifNull: ["$source", ""] }, regex },
    });

    const statsPipeline = [
      { $match: baseQuery },
      {
        $facet: {
          overall: [
            {
              $group: {
                _id: null,
                totalLeads: { $sum: 1 },
                newLeads: countIf(isNew),
                c7_total: countIf(inLast7),
                p7_total: countIf(inPrevious7),
                c7_newLeads: countIf({ $and: [isNew, inLast7] }),
                p7_newLeads: countIf({ $and: [isNew, inPrevious7] }),
              },
            },
          ],
          froms: [
            {
              $project: {
                normalizedFrom: {
                  $cond: [
                    {
                      $or: [
                        { $eq: ["$from", null] },
                        { $eq: ["$from", ""] },
                        { $not: ["$from"] },
                      ],
                    },
                    "GRRAS",
                    "$from",
                  ],
                },
              },
            },
            { $group: { _id: "$normalizedFrom", count: { $sum: 1 } } },
            { $sort: { count: -1 } },
          ],
          sources: [
            {
              $project: {
                normalizedSource: {
                  $switch: {
                    branches: [
                      { case: sourceMatches(/^IG$/i), then: "Instagram" },
                      { case: sourceMatches(/^Instagram/i), then: "Instagram" },
                      { case: sourceMatches(/^Facebook/i), then: "Facebook" },
                      { case: sourceMatches(/^Google/i), then: "Google" },
                      { case: sourceMatches(/^LinkedIn/i), then: "LinkedIn" },
                      { case: sourceMatches(/^Twitter/i), then: "Twitter" },
                      { case: sourceMatches(/^Direct/i), then: "Direct" },
                      { case: sourceMatches(/^GS1/i), then: "GS1" },
                    ],
                    default: "Referral",
                  },
                },
              },
            },
            { $group: { _id: "$normalizedSource", count: { $sum: 1 } } },
            { $sort: { count: -1 } },
          ],
          courses: [
            {
              $group: {
                _id: {
                  $cond: [
                    { $or: [{ $eq: ["$course", null] }, { $eq: ["$course", ""] }] },
                    "Unknown",
                    "$course",
                  ],
                },
                count: { $sum: 1 },
              },
            },
            { $sort: { count: -1 } },
          ],
          statuses: [
            {
              $project: {
                normalizedStatus: {
                  $switch: {
                    branches: [
                      {
                        case: { $in: ["$status", ["Interested", "Course Interested"]] },
                        then: "Interested",
                      },
                    ],
                    default: {
                      $cond: [
                        { $or: [{ $eq: ["$status", null] }, { $eq: ["$status", ""] }] },
                        "Unknown",
                        "$status",
                      ],
                    },
                  },
                },
              },
            },
            { $group: { _id: "$normalizedStatus", count: { $sum: 1 } } },
            { $sort: { count: -1 } },
          ],
        },
      },
    ];

    
const startOfToday = new Date();
startOfToday.setHours(0, 0, 0, 0);

const endOfToday = new Date();
endOfToday.setHours(23, 59, 59, 999);

const followUpDateQuery = {
  followUpDate: {
    $gte: startOfToday,
    $lte: endOfToday,
  },
};

// Counsellors: count follow-ups only for their assigned leads.
// Admin and other roles: retain the overall count.
const todayFollowUpsPromise =
  session.user.role === "counsellor"
    ? db.collection("followUp")
        .aggregate([
          { $match: followUpDateQuery },
          {
            $lookup: {
              from: "dm",
              localField: "leadId",
              foreignField: "_id",
              as: "lead",
            },
          },
          { $unwind: "$lead" },
          {
            $match: {
              "lead.assignedTo._id": new ObjectId(session.user.id),
            },
          },
          { $count: "count" },
        ])
        .toArray()
        .then((result) => result[0]?.count || 0)
    : db.collection("followUp").countDocuments(followUpDateQuery);

    // Run queries in parallel
   
const [contactsRaw, total, statsRaw, todayFollowUps] = await Promise.all([
  db.collection("dm").find(query).sort(sortOption).skip(skip).limit(limit).toArray(),
  db.collection("dm").countDocuments(query),
  db.collection("dm").aggregate(statsPipeline).toArray(),
  todayFollowUpsPromise,
]);


    // Format data
    const contacts = contactsRaw.map((item) => ({
      ...item,
      profile: item.profile || "",
      source: item.source || "",
      medium: item.medium || "",
      campaign: item.campaign || "",
      term: item.term || "",
      content: item.content || "",
      gclid: item.gclid || "",
      status: item.status || "New Lead",
    }));

    // Format stats
    const rawAggregate = statsRaw[0] || {};
    const overallStats = rawAggregate.overall?.[0] || {};
    const statusStats = {};

    for (const item of rawAggregate.statuses || []) {
      statusStats[item._id] = item.count;
    }

    const calcTrend = (cur, prev) => {
      const current = cur || 0;
      const previous = prev || 0;
      if (previous > 0) return Number((((current - previous) / previous) * 100).toFixed(2));
      if (current > 0) return 100;
      return 0;
    };

    const toList = (items = []) => items.map((i) => ({ name: i._id, count: i.count }));

    const finalStats = {
      totalLeads: {
        count: overallStats.totalLeads || 0,
        trend: calcTrend(overallStats.c7_total, overallStats.p7_total),
      },
      newLeads: {
        count: overallStats.newLeads || 0,
        trend: calcTrend(overallStats.c7_newLeads, overallStats.p7_newLeads),
      },
      statuses: statusStats,
      todayFollowUps,
      sources: toList(rawAggregate.sources),
      courses: toList(rawAggregate.courses),
      froms: toList(rawAggregate.froms),
    };

    return NextResponse.json({
      success: true,
      stats: finalStats,
      data: contacts,
      pages: Math.ceil(total / limit),
      total,
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch leads" },
      { status: 500 }
    );
  }
}

export async function POST(req) {
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };

  try {
    const body = await req.json();
    const {
      fullName,
      email,
      phone,
      profile = "",
      consent = false,
      course,
      level = "",
      source = "",
      medium = "",
      campaign = "",
      term = "",
      content = "",
      gclid = "",
      fbclid = "",
      landing_page = "",
      page_path = "",
      referrer = "",
    } = body || {};

    // --- Validation ---
    const trimmedName = fullName?.trim();
    const trimmedEmail = email?.trim();
    let cleanedPhone = phone?.replace(/\D/g, "");

    if (cleanedPhone?.startsWith("91") && cleanedPhone.length > 10) {
      cleanedPhone = cleanedPhone.slice(-10);
    }

    const fail = (error) =>
      new Response(JSON.stringify({ success: false, error }), {
        status: 400,
        headers: corsHeaders,
      });

    if (!trimmedName || !trimmedEmail || !cleanedPhone) {
      return fail("Name, Email and Phone are required");
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return fail("Invalid email address");
    }
    if (!/^[6-9]\d{9}$/.test(cleanedPhone)) {
      return fail("Invalid mobile number");
    }
    if (!consent) {
      return fail("Consent is required");
    }

    // --- Visitor details ---
    const forwarded = req.headers.get("x-forwarded-for");
    const ip = forwarded
      ? forwarded.split(",")[0]
      : req.headers.get("x-real-ip") || "Unknown";
    const userAgent = req.headers.get("user-agent") || "Unknown";

    // --- Database operations ---
    const client = await clientPromise;
    const db = client.db("sales");
    const internalDb = client.db("internal");

    const assignedTo = await getLeadAssignment(db, internalDb, course);

    const leadData = {
      name: trimmedName,
      email: trimmedEmail,
      phone: cleanedPhone,
      profile: profile || "",
      consent: Boolean(consent),
      source: source || "",
      medium: medium || "",
      campaign: campaign || "",
      course: course || "",
      level: level || "",
      term: term || "",
      content: content || "",
      gclid: gclid || "",
      fbclid: fbclid || "",
      landing_page: landing_page || "",
      page_path: page_path || "",
      referrer: referrer || "",
      ip,
      userAgent,
      status: "New Lead",
      assignedTo: assignedTo || null,
    };

    const leadsCollection = db.collection("dm");
    const existingLead = await leadsCollection.findOne({
      $or: [{ email: trimmedEmail }, { phone: cleanedPhone }],
      course: course || "",
    });

    let leadId;
    let isUpdate = false;

    if (existingLead) {
      await leadsCollection.updateOne(
        { _id: existingLead._id },
        {
          $set: { ...leadData, updatedAt: new Date() },
          $inc: { submissionCount: 1 },
        }
      );
      leadId = existingLead._id;
      isUpdate = true;
    } else {
      const insertResult = await leadsCollection.insertOne({
        ...leadData,
        submissionCount: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      leadId = insertResult.insertedId;
    }

    // --- Background tasks (run after the response is sent) ---
    after(async () => {
      try {
        const whatsappUrl = `${process.env.WHATSAPP_API_URL}?api_key=${process.env.WHATSAPP_API}&templatename=new_form_submission&country=India&is_media=false&camp_name=form_submission&mobile_numbers=${cleanedPhone}&variables=${encodeURIComponent(`${trimmedName},${course}`)}`;

        const whatsappRes = await fetch(whatsappUrl);
        const whatsappData = await whatsappRes.text();

        console.log("WhatsApp Status [Background]:", whatsappRes.status);
        console.log("WhatsApp Response [Background]:", whatsappData);

        await sendMail({
          to: trimmedEmail,
          subject: `Thank You For Your Enquiry for ${course ? course : "Digital Marketing"} Course`,
          html: welcomeHtml(trimmedName, course, leadId),
        });

        if (assignedTo?._id) {
          await sendPushNotification({
            userId: assignedTo._id.toString(),
            title: "🎯 New Lead Assigned",
            body: `${trimmedName} has been assigned to you.`,
            url: `https://sales.grras.com/leads`,
          });
        }

        const admins = await internalDb
          .collection("users")
          .find({ role: "admin" })
          .project({ _id: 1 })
          .toArray();

        await Promise.all(
          admins.map((admin) =>
            sendPushNotification({
              userId: admin._id.toString(),
              title: "Attention! New Lead Received",
              body: `${trimmedName} submitted an enquiry for ${course}.`,
              url: `https://sales.grras.com/leads`,
            })
          )
        );
      } catch (error) {
        // Errors here don't affect the request, which has already completed
        console.error("Lead background task error:", error);
      }
    });

    return new Response(
      JSON.stringify({
        success: true,
        insertedId: leadId,
        message: isUpdate ? "Lead updated successfully" : "Lead created successfully",
      }),
      { status: isUpdate ? 200 : 201, headers: corsHeaders }
    );
  } catch (error) {
    console.error("Server Error:", error);
    return new Response(
      JSON.stringify({ success: false, error: "Server error. Please try again later." }),
      { status: 500, headers: corsHeaders }
    );
  }
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: corsHeaders,
  });
}