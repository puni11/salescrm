
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { ObjectId } from "mongodb";

import { authOptions } from "@/lib/authOptions";
import { getUserFromToken } from "@/lib/getUserFromToken";
import clientPromise from "@/lib/mongodb";

export const dynamic = "force-dynamic";

const BASE_URL = "https://aigreentick.com/api/v1";
const HISTORY_ENDPOINT = "get-messages-history";
const INBOX_FAST_ENDPOINT = "inbox-fast";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const COUNSELLOR_BATCH_SIZE = 20;
const MAX_FETCH_PAGES = 10;
const UPSTREAM_PER_PAGE = 100;

// ----------------------------------
// Helpers
// ----------------------------------

const isValidDate = (value) =>
  DATE_RE.test(value) &&
  !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime());

const normalizePhone = (value = "") =>
  String(value).replace(/\D/g, "").slice(-10);

const getLeadPhone = (lead) => {
  const phone10 = normalizePhone(lead?.phone10);
  const phone = normalizePhone(lead?.phone);

  // Prefer phone10 only when it contains exactly 10 digits.
  if (phone10.length === 10) return phone10;

  // Fall back to the original phone field.
  if (phone.length === 10) return phone;

  return phone10 || phone;
};

const extractList = (result) => {
  const candidates = [
    result?.users,
    result?.data?.users,
    result?.data,
    result?.inbox,
    result?.contacts,
    result?.conversations,
    result,
  ];

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return {
        list: candidate,
        meta: result?.meta || result?.pagination || {},
      };
    }

    if (candidate && Array.isArray(candidate.data)) {
      return {
        list: candidate.data,
        meta: {
          ...candidate,
          ...(result?.meta || result?.pagination || {}),
        },
      };
    }
  }

  return { list: [], meta: {} };
};

// Extract counsellor name from assignedTo
const getCounsellorName = (lead) => {
  const assignedTo = lead?.assignedTo;

  if (!assignedTo) return null;

  if (typeof assignedTo === "string") {
    return assignedTo;
  }

  return (
    assignedTo.name ||
    assignedTo.fullName ||
    assignedTo.counsellorName ||
    assignedTo.username ||
    null
  );
};

const formatUser = (item) => {
  const contact = item.contact || {};

  return {
    id: item.id || item.contact_id,

    contactId: contact.id || item.contact_id || null,

    name: contact.name || item.name || "Unknown",

    mobile:
      contact.mobile ||
      contact.phone ||
      item.mobile ||
      item.phone ||
      "",

    email: contact.email || item.email || null,

    message:
      item.chat?.text ||
      item.last_message ||
      item.message ||
      null,

    messageType:
      item.chat?.type ||
      item.message_type ||
      null,

    messageTime: item.chat?.time || null,

    messageStatus:
      item.chat?.status ||
      item.report?.status ||
      item.message_status ||
      null,

    unreadCount: Number(
      item.unread_count || item.unreadCount || 0
    ),

    lastChatTime: item.last_chat_time || null,

    createdAt: item.created_at || null,

    // Added counsellor name
    counsellorName: null,
  };
};

// ----------------------------------
// Build phone -> counsellor mapping
// ----------------------------------

const buildCounsellorMap = (leads) => {
  const map = new Map();

  for (const lead of leads) {
    const phone = getLeadPhone(lead);

    if (!phone) continue;

    const counsellorName = getCounsellorName(lead);

    if (counsellorName) {
      map.set(phone, counsellorName);
    }
  }

  return map;
};

// ----------------------------------
// GET /api/whatsapp/panelHistory
// ----------------------------------

export async function GET(request) {
  try {
    // 1. Authentication
    let userId;
    let role;

    const session = await getServerSession(authOptions);

    if (session?.user?.id) {
      userId = String(session.user.id);
      role = String(session.user.role || "").toLowerCase();
    } else if (request.headers.get("authorization")) {
      const auth = await getUserFromToken(request);

      if (!auth.success) {
        return NextResponse.json(
          {
            success: false,
            message: auth.message,
          },
          { status: auth.status }
        );
      }

      userId = String(auth.user._id);
      role = String(auth.user.role || "").toLowerCase();
    } else {
      return NextResponse.json(
        {
          success: false,
          message: "Unauthorized",
        },
        { status: 401 }
      );
    }

    const isAdmin = role === "admin";
    const isCounsellor = role === "counsellor";

    if (!isAdmin && !isCounsellor) {
      return NextResponse.json(
        {
          success: false,
          message: "Access denied",
        },
        { status: 403 }
      );
    }

    // 2. Validate counsellor ID
    if (isCounsellor && !ObjectId.isValid(userId)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid counsellor ID",
        },
        { status: 400 }
      );
    }

    // 3. Query parameters
    const { searchParams } = new URL(request.url);

    const page = Number(searchParams.get("page") || 1);

    const requestedPerPage = Number(
      searchParams.get("per_page") || 50
    );

    const search = (searchParams.get("search") || "")
      .trim()
      .slice(0, 100);

    let fromDate = (
      searchParams.get("from_date") || ""
    ).trim();

    let toDate = (
      searchParams.get("to_date") || ""
    ).trim();

    const useFastInbox = Boolean(
      search || fromDate || toDate
    );

    const maxPerPage = useFastInbox ? 150 : 100;

    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(requestedPerPage) ||
      requestedPerPage < 1 ||
      requestedPerPage > maxPerPage
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid pagination parameters",
        },
        { status: 400 }
      );
    }

    if (
      (fromDate && !isValidDate(fromDate)) ||
      (toDate && !isValidDate(toDate))
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Dates must be in YYYY-MM-DD format",
        },
        { status: 400 }
      );
    }

    if (fromDate && toDate && fromDate > toDate) {
      [fromDate, toDate] = [toDate, fromDate];
    }

    // 4. Database
    const client = await clientPromise;
    const db = client.db("sales");
    const leadsCollection = db.collection("dm");

    // 5. Get assigned leads and counsellor mapping
    let assignedPhoneNumbers = null;
    let counsellorNameByPhone = new Map();

    if (isCounsellor) {
      const counsellorObjectId = new ObjectId(userId);

      const assignedLeads = await leadsCollection
        .find(
          {
            "assignedTo._id": counsellorObjectId,
          },
          {
            projection: {
              phone: 1,
              phone10: 1,
              assignedTo: 1,
            },
          }
        )
        .toArray();

      assignedPhoneNumbers = new Set();

      for (const lead of assignedLeads) {
        const phone = getLeadPhone(lead);

        if (phone) {
          assignedPhoneNumbers.add(phone);
        }
      }

      counsellorNameByPhone = buildCounsellorMap(
        assignedLeads
      );

      if (assignedPhoneNumbers.size === 0) {
        return NextResponse.json({
          success: true,
          source: "crm-filtered",
          users: [],
          pagination: {
            currentPage: page,
            lastPage: 1,
            perPage: COUNSELLOR_BATCH_SIZE,
            total: 0,
            nextPage: null,
            nextFetchPage: null,
            hasMore: false,
          },
        });
      }
    }

    // 6. Green Tick API token
    const token = process.env.GREEN_TICK_API_TOKEN;

    if (!token) {
      return NextResponse.json(
        {
          success: false,
          message: "Green Tick API token missing",
        },
        { status: 500 }
      );
    }

    // 7. Fetch conversations with auto-pagination
    const endpoint = useFastInbox
      ? INBOX_FAST_ENDPOINT
      : HISTORY_ENDPOINT;

    const targetCount = isCounsellor
      ? COUNSELLOR_BATCH_SIZE
      : requestedPerPage;

    const upstreamPerPage = isCounsellor
      ? UPSTREAM_PER_PAGE
      : requestedPerPage;

    const maxFetchPages = isCounsellor
      ? MAX_FETCH_PAGES
      : 1;

    let users = [];
    let currentFetchPage = page;
    let lastPage = 1;
    let meta = {};
    let fetchedPages = 0;

    while (
      users.length < targetCount &&
      fetchedPages < maxFetchPages
    ) {
      const url = new URL(
        `${BASE_URL}/${endpoint}`
      );

      url.searchParams.set(
        "page",
        String(currentFetchPage)
      );

      url.searchParams.set(
        "per_page",
        String(upstreamPerPage)
      );

      if (useFastInbox) {
        if (search) {
          url.searchParams.set("search", search);
        }

        if (fromDate) {
          url.searchParams.set("from_date", fromDate);
        }

        if (toDate) {
          url.searchParams.set("to_date", toDate);
        }
      }

      const response = await fetch(url.toString(), {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });

      const result = await response
        .json()
        .catch(() => ({}));

      if (!response.ok) {
        console.error(
          `Green Tick API failed (${endpoint}):`,
          response.status
        );

        return NextResponse.json(
          {
            success: false,
            message:
              result?.message ||
              "Unable to fetch WhatsApp contacts",
          },
          { status: response.status }
        );
      }

      const extracted = extractList(result);

      meta = extracted.meta;

      const formatted = extracted.list.map(formatUser);

      // 8. Filter counsellor conversations
      if (isCounsellor) {
        const filtered = formatted.filter((contact) => {
          const phone = normalizePhone(contact.mobile);

          return (
            phone &&
            assignedPhoneNumbers.has(phone)
          );
        });

        users.push(...filtered);
      } else {
        users.push(...formatted);
      }

      lastPage = Number(
        meta.last_page ??
        meta.lastPage ??
        1
      );

      fetchedPages++;

      // No more upstream pages
      if (currentFetchPage >= lastPage) {
        break;
      }

      // Admin only fetches one page
      if (!isCounsellor) {
        break;
      }

      currentFetchPage++;
    }

    // 9. Limit returned conversations
    users = users.slice(0, targetCount);

    // ----------------------------------
    // 10. Attach counsellorName
    // ----------------------------------

    if (isAdmin && users.length > 0) {
      // Get all phones from current WhatsApp page
      const phoneNumbers = [
        ...new Set(
          users
            .map((user) => normalizePhone(user.mobile))
            .filter(Boolean)
        ),
      ];

      if (phoneNumbers.length > 0) {
        const matchedLeads = await leadsCollection
  .find(
    {
      $or: [
        {
          phone10: {
            $in: phoneNumbers,
          },
        },
        ...phoneNumbers.map((phone) => ({
          phone: {
            $regex: `${phone}$`,
          },
        })),
      ],
    },
    {
      projection: {
        phone: 1,
        phone10: 1,
        assignedTo: 1,
      },
    }
  )
  .toArray();

counsellorNameByPhone = buildCounsellorMap(matchedLeads);
      }
    }

    // Attach counsellorName for admin and counsellor
    users = users.map((user) => {
      const phone = normalizePhone(user.mobile);

      return {
        ...user,
        counsellorName:
          counsellorNameByPhone.get(phone) || null,
      };
    });

    // 11. Pagination metadata
    const hasMore = currentFetchPage < lastPage;

    return NextResponse.json({
      success: true,

      source: useFastInbox
        ? INBOX_FAST_ENDPOINT
        : "history",

      users,

      pagination: {
        currentPage: page,
        lastPage,

        perPage: users.length,

        total: isCounsellor
          ? null
          : Number(meta.total ?? users.length),

        nextPage: hasMore
          ? currentFetchPage + 1
          : null,

        nextFetchPage: hasMore
          ? currentFetchPage + 1
          : null,

        hasMore,

        fetchedPages,
      },
    });
  } catch (error) {
    console.error(
      "Green Tick Messages Error:",
      error
    );

    return NextResponse.json(
      {
        success: false,
        message:
          error.name === "TimeoutError"
            ? "Green Tick API request timed out"
            : "Internal server error",
      },
      { status: 500 }
    );
  }
}
