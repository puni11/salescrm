import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const LEADS_DB = "sales";
const LEADS_COLLECTION = "dm";

const TOKEN_DB = "internal";
const FACEBOOK_PAGES_COLLECTION = "facebook_pages";
const AD_STATUS_CACHE_COLLECTION = "facebook_ad_status_cache";

const GRAPH_API_VERSION = process.env.FB_GRAPH_API_VERSION || "v25.0";

const LEAD_DETAILS_LIMIT = 500;
const MAX_META_LOOKUPS_PER_REQUEST = 50;
const META_TIMEOUT_MS = 15000;
const TIME_ZONE = "Asia/Kolkata";

// A "New Lead" nobody has touched for this long counts as stale.
const STALE_NEW_LEAD_MS = 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/* =========================================================
   STATUS NORMALISATION
   Mirrors the contacts API (/api/leads):
   - "New Lead", "untouched", "New Leads", "New"  -> "New Lead"
   - "Interested", "Course Interested"            -> "Interested"
   - empty status                                 -> "New Lead"
========================================================= */

const STATUS_ALIASES = {
  "new lead": "New Lead",
  "new leads": "New Lead",
  new: "New Lead",
  untouched: "New Lead",
  "course interested": "Interested",
};

const PENDING_STATUSES = new Set(["New Lead", "Call Back"]);

function canonicalStatus(raw) {
  const value = String(raw ?? "").trim();
  if (!value) return "New Lead";
  return STATUS_ALIASES[value.toLowerCase()] || value;
}

/* =========================================================
   COMMON HELPERS
========================================================= */

function json(data, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}

function normalizeId(value) {
  if (value === null || value === undefined || value === "") return null;
  const result = String(value).trim();
  return result || null;
}

const DATE_FORMAT = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

// "YYYY-MM-DD" in the business time zone.
function dateKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : DATE_FORMAT.format(date);
}

const getTodayDateKey = () => dateKey(new Date());

function getAdId(lead) {
  return normalizeId(
    lead?.facebook?.adId ?? lead?.facebook?.ad_id ?? lead?.adId ?? lead?.ad_id
  );
}

function getLeadStatus(lead) {
  return canonicalStatus(
    lead?.status ?? lead?.leadStatus ?? lead?.lead_status ?? lead?.pipelineStatus
  );
}

function getCreatedAt(lead) {
  return (
    lead?.createdAt ??
    lead?.created_at ??
    lead?.created ??
    lead?.dateCreated ??
    lead?.timestamp ??
    null
  );
}

const getUpdatedAt = (lead) => lead?.updatedAt ?? lead?.updated_at ?? null;

function getTimestamp(value) {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

// Tags live in lead.tags (array of strings; the contacts API filters with query.tags = tag).
function getTags(lead) {
  const raw = lead?.tags;
  const list = Array.isArray(raw) ? raw : typeof raw === "string" && raw ? [raw] : [];
  const names = list
    .map((tag) => (tag && typeof tag === "object" ? tag.name || tag.label : tag))
    .map((tag) => String(tag ?? "").trim())
    .filter(Boolean);
  return [...new Set(names)];
}

function getAssignedName(lead) {
  const assigned = lead?.assignedTo ?? lead?.assigned_to ?? lead?.assignedUser;
  if (!assigned) return "";
  if (typeof assigned === "string") return assigned;
  return assigned.name || assigned.fullName || assigned.email || "";
}

function getLatestBy(leads, getter) {
  return leads.reduce((latest, lead) => {
    if (!latest) return lead;
    return getTimestamp(getter(lead)) > getTimestamp(getter(latest)) ? lead : latest;
  }, null);
}

const lastActivity = (lead) => getUpdatedAt(lead) || getCreatedAt(lead);

function toLeadResponse(lead) {
  return {
    _id: String(lead?._id ?? ""),
    name: lead?.name ?? lead?.fullName ?? lead?.full_name ?? lead?.facebook?.name ?? "",
    phone: lead?.phone ?? lead?.mobile ?? lead?.phoneNumber ?? lead?.facebook?.phone ?? "",
    email: lead?.email ?? lead?.facebook?.email ?? "",
    course: lead?.course ?? lead?.courseName ?? lead?.program ?? "",
    status: getLeadStatus(lead),
    tags: getTags(lead),
    assignedTo: getAssignedName(lead),
    source: lead?.source ?? "",
    campaign: lead?.campaign ?? "",
    submissionCount: Number(lead?.submissionCount) || 1,
    createdAt: getCreatedAt(lead),
    updatedAt: getUpdatedAt(lead),
    adId: getAdId(lead),
  };
}

const getFacebookGraphUrl = () => `https://graph.facebook.com/${GRAPH_API_VERSION}`;
const isActiveStatus = (status) => String(status || "").toUpperCase() === "ACTIVE";
const getEffectiveStatus = (object) => object?.effective_status || object?.status || null;

const increment = (map, key, by = 1) => {
  map[key] = (map[key] || 0) + by;
};

/* =========================================================
   DATABASE COLLECTIONS
========================================================= */

async function getCollections() {
  const client = await clientPromise;
  return {
    client,
    leadsCollection: client.db(LEADS_DB).collection(LEADS_COLLECTION),
    statusCollection: client.db(TOKEN_DB).collection(AD_STATUS_CACHE_COLLECTION),
  };
}

/* =========================================================
   FACEBOOK ACCESS TOKEN  (internal.facebook_pages)
========================================================= */

async function getFacebookAccessToken() {
  const client = await clientPromise;

  const page = await client
    .db(TOKEN_DB)
    .collection(FACEBOOK_PAGES_COLLECTION)
    .findOne(
      { userAccessToken: { $exists: true, $type: "string", $ne: "" } },
      { projection: { userAccessToken: 1 } }
    );

  const token = page?.userAccessToken?.trim();
  if (!token) throw new Error("No userAccessToken found in internal.facebook_pages.");
  return token;
}

/* =========================================================
   STORED METADATA FROM LEADS
========================================================= */

function getStoredAdMetadata(lead, adId) {
  const facebook = lead?.facebook && typeof lead.facebook === "object" ? lead.facebook : {};

  return {
    adId,
    adName: facebook.adName ?? facebook.ad_name ?? lead?.adName ?? lead?.ad_name ?? null,
    adSetId: normalizeId(
      facebook.adSetId ?? facebook.adsetId ?? facebook.adset_id ?? lead?.adSetId ?? lead?.adsetId ?? null
    ),
    adSetName:
      facebook.adSetName ??
      facebook.adsetName ??
      facebook.ad_set_name ??
      lead?.adSetName ??
      lead?.adsetName ??
      lead?.ad_set_name ??
      null,
    campaignId: normalizeId(facebook.campaignId ?? facebook.campaign_id ?? lead?.campaignId ?? null),
    campaignName:
      facebook.campaignName ??
      facebook.campaign_name ??
      lead?.campaignName ??
      lead?.campaign_name ??
      null,
  };
}

function firstStoredMetadata(leads, adId) {
  const records = leads.map((lead) => getStoredAdMetadata(lead, adId));
  const firstNonEmpty = (key) => records.find((record) => record[key])?.[key] ?? null;

  return {
    adId,
    adName: firstNonEmpty("adName"),
    adSetId: firstNonEmpty("adSetId"),
    adSetName: firstNonEmpty("adSetName"),
    campaignId: firstNonEmpty("campaignId"),
    campaignName: firstNonEmpty("campaignName"),
  };
}

const hasAllMetadataNames = (m) => Boolean(m?.adName && m?.adSetName && m?.campaignName);

/* =========================================================
   SAVE METADATA TO SALES.DM
========================================================= */

async function saveMetadataToLeads(leadsCollection, leads, metadata) {
  const setFields = {};
  if (metadata.adName) setFields["facebook.adName"] = metadata.adName;
  if (metadata.adSetId) setFields["facebook.adSetId"] = metadata.adSetId;
  if (metadata.adSetName) setFields["facebook.adSetName"] = metadata.adSetName;
  if (metadata.campaignId) setFields["facebook.campaignId"] = metadata.campaignId;
  if (metadata.campaignName) setFields["facebook.campaignName"] = metadata.campaignName;

  if (Object.keys(setFields).length === 0) return;

  const operations = leads
    .filter((lead) => lead?._id != null)
    .map((lead) => ({
      updateOne: { filter: { _id: lead._id }, update: { $set: setFields } },
    }));

  if (operations.length > 0) {
    await leadsCollection.bulkWrite(operations, { ordered: false });
  }
}

/* =========================================================
   META API: AD + AD SET + CAMPAIGN + BUDGET
========================================================= */

async function fetchAdFromMeta(adId, accessToken) {
  const url = new URL(`${getFacebookGraphUrl()}/${encodeURIComponent(adId)}`);

  url.searchParams.set(
    "fields",
    [
      "id",
      "name",
      "effective_status",
      "adset{id,name,status,effective_status,daily_budget,lifetime_budget,budget_remaining}",
      "campaign{id,name,status,effective_status,daily_budget,lifetime_budget,budget_remaining}",
    ].join(",")
  );
  url.searchParams.set("access_token", accessToken);

  const response = await fetch(url.toString(), {
    cache: "no-store",
    signal: AbortSignal.timeout(META_TIMEOUT_MS),
  });

  const result = await response.json();

  if (!response.ok || result.error) {
    throw new Error(result?.error?.message || `Meta API returned status ${response.status}.`);
  }

  const adStatus = getEffectiveStatus(result);
  const adSetStatus = getEffectiveStatus(result.adset);
  const campaignStatus = getEffectiveStatus(result.campaign);

  return {
    adId: normalizeId(result.id) || adId,
    adName: result.name || null,

    adStatus,
    adIsActive: adStatus ? isActiveStatus(adStatus) : null,

    adSetId: normalizeId(result.adset?.id),
    adSetName: result.adset?.name || null,
    adSetStatus,
    adSetIsActive: adSetStatus ? isActiveStatus(adSetStatus) : null,

    campaignId: normalizeId(result.campaign?.id),
    campaignName: result.campaign?.name || null,
    campaignStatus,
    campaignIsActive: campaignStatus ? isActiveStatus(campaignStatus) : null,

    // Meta returns budgets in the smallest currency unit (paise for INR).
    adSetDailyBudget: result.adset?.daily_budget ?? null,
    adSetLifetimeBudget: result.adset?.lifetime_budget ?? null,
    adSetBudgetRemaining: result.adset?.budget_remaining ?? null,
    campaignDailyBudget: result.campaign?.daily_budget ?? null,
    campaignLifetimeBudget: result.campaign?.lifetime_budget ?? null,
    campaignBudgetRemaining: result.campaign?.budget_remaining ?? null,

    metadataError: null,
    statusError: null,
  };
}

/* =========================================================
   DAILY MONGODB CACHE
========================================================= */

const getTodayAdCache = (statusCollection, adId) =>
  statusCollection.findOne({ adId, cacheDate: getTodayDateKey() });

async function saveDailyAdCache(statusCollection, data) {
  const now = new Date();
  await statusCollection.updateOne(
    { adId: data.adId },
    {
      $set: { ...data, cacheDate: getTodayDateKey(), fetchedAt: now, updatedAt: now },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true }
  );
}

/* =========================================================
   MERGE STORED LEAD METADATA + DAILY CACHE
========================================================= */

const META_KEYS = [
  "adStatus",
  "adIsActive",
  "adSetStatus",
  "adSetIsActive",
  "campaignStatus",
  "campaignIsActive",
  "adSetDailyBudget",
  "adSetLifetimeBudget",
  "adSetBudgetRemaining",
  "campaignDailyBudget",
  "campaignLifetimeBudget",
  "campaignBudgetRemaining",
];

const emptyMeta = () => Object.fromEntries(META_KEYS.map((key) => [key, null]));
const pickMeta = (source) => Object.fromEntries(META_KEYS.map((key) => [key, source?.[key] ?? null]));

function mergeAdData(stored, cached) {
  if (!cached) {
    return {
      ...stored,
      ...emptyMeta(),
      statusError: null,
      metadataError: null,
      statusFetchedAt: null,
      cacheDate: null,
    };
  }

  return {
    adId: stored.adId || cached.adId,
    adName: stored.adName || cached.adName || null,
    adSetId: stored.adSetId || cached.adSetId || null,
    adSetName: stored.adSetName || cached.adSetName || null,
    campaignId: stored.campaignId || cached.campaignId || null,
    campaignName: stored.campaignName || cached.campaignName || null,
    ...pickMeta(cached),
    metadataError: cached.metadataError || null,
    statusError: cached.statusError || null,
    statusFetchedAt: cached.fetchedAt || null,
    cacheDate: cached.cacheDate || null,
  };
}

/* =========================================================
   RESOLVE ONE AD
   1. Check today's MongoDB cache.  2. If missing, call Meta.
   3. Save status + budget in MongoDB.  4. Save names in sales.dm.
========================================================= */

async function persistNames(leadsCollection, leads, metadata) {
  if (!leads.length) return;
  try {
    await saveMetadataToLeads(leadsCollection, leads, metadata);
  } catch (error) {
    console.error("[Facebook Ads] Lead metadata save failed:", error);
  }
}

async function resolveAdData({
  adId,
  leads,
  leadsCollection,
  statusCollection,
  accessToken,
  allowMetaLookup,
}) {
  const stored = firstStoredMetadata(leads, adId);
  const cached = await getTodayAdCache(statusCollection, adId);

  if (cached) {
    const merged = mergeAdData(stored, cached);
    if (hasAllMetadataNames(merged)) await persistNames(leadsCollection, leads, merged);
    return merged;
  }

  if (!allowMetaLookup || !accessToken) {
    return {
      ...mergeAdData(stored, null),
      metadataError: "Meta lookup is not available.",
      statusError: "Today's Meta status has not been fetched.",
    };
  }

  try {
    const fetched = await fetchAdFromMeta(adId, accessToken);
    await saveDailyAdCache(statusCollection, fetched);
    await persistNames(leadsCollection, leads, fetched);

    const saved = await getTodayAdCache(statusCollection, adId);
    return mergeAdData(stored, saved || fetched);
  } catch (error) {
    const message = error?.message || "Meta API lookup failed.";
    console.error(`[Facebook Ads] Meta lookup failed for ${adId}:`, message);

    // Cache failures too, so an outage doesn't hammer Meta on every request.
    const failedData = { ...stored, ...emptyMeta(), metadataError: message, statusError: message };

    try {
      await saveDailyAdCache(statusCollection, failedData);
    } catch (cacheError) {
      console.error("[Facebook Ads] Failed to save error cache:", cacheError);
    }

    return { ...failedData, statusFetchedAt: null, cacheDate: getTodayDateKey() };
  }
}

/* =========================================================
   GROUP LEADS BY AD ID  (status, tags, staleness, owners)
========================================================= */

function buildAdGroups(leads) {
  const groups = new Map();
  const now = Date.now();
  const today = getTodayDateKey();

  for (const lead of leads) {
    const adId = getAdId(lead);
    if (!adId) continue;

    if (!groups.has(adId)) {
      groups.set(adId, {
        adId,
        totalLeads: 0,
        statuses: {},
        tags: {},
        tagStatuses: {}, // tag -> { status -> count }
        courses: {},
        counsellors: {}, // name -> { total, pending }
        untagged: 0,
        staleNew: 0,
        leadsToday: 0,
        leads7d: 0,
        leads: [],
      });
    }

    const group = groups.get(adId);
    const status = getLeadStatus(lead);
    const tags = getTags(lead);
    const createdMs = getTimestamp(getCreatedAt(lead));

    group.totalLeads += 1;
    increment(group.statuses, status);

    if (tags.length === 0) group.untagged += 1;
    for (const tag of tags) {
      increment(group.tags, tag);
      group.tagStatuses[tag] ||= {};
      increment(group.tagStatuses[tag], status);
    }

    increment(group.courses, String(lead?.course ?? lead?.courseName ?? "").trim() || "Unknown");

    const owner = getAssignedName(lead) || "Unassigned";
    group.counsellors[owner] ||= { total: 0, pending: 0 };
    group.counsellors[owner].total += 1;
    if (PENDING_STATUSES.has(status)) group.counsellors[owner].pending += 1;

    if (status === "New Lead" && createdMs && now - createdMs > STALE_NEW_LEAD_MS) group.staleNew += 1;
    if (createdMs && dateKey(new Date(createdMs)) === today) group.leadsToday += 1;
    if (createdMs && now - createdMs <= 7 * DAY_MS) group.leads7d += 1;

    group.leads.push(lead);
  }

  return [...groups.values()];
}

/* =========================================================
   SEARCH  (ad, ad set, campaign, ID, plus tag names)
========================================================= */

function matchesSearch(ad, search) {
  if (!search) return true;
  const term = search.toLowerCase();

  return [
    ad.adId,
    ad.adName,
    ad.adSetName,
    ad.campaignName,
    ad.campaignId,
    ad.adSetId,
    ...Object.keys(ad.tags || {}),
  ].some((value) => String(value || "").toLowerCase().includes(term));
}

/* =========================================================
   SUMMARY
========================================================= */

function buildSummary(ads) {
  const statusCounts = {};
  const tagCounts = {};

  let totalLeads = 0;
  let namedAds = 0;
  let activeAds = 0;
  let inactiveAds = 0;
  let unknownAds = 0;
  let staleNew = 0;
  let untagged = 0;
  let leadsToday = 0;
  let leads7d = 0;

  const campaigns = new Map();

  for (const ad of ads) {
    totalLeads += ad.totalLeads;
    staleNew += ad.staleNew || 0;
    untagged += ad.untagged || 0;
    leadsToday += ad.leadsToday || 0;
    leads7d += ad.leads7d || 0;

    if (ad.adName) namedAds += 1;

    if (ad.adIsActive === true) activeAds += 1;
    else if (ad.adIsActive === false) inactiveAds += 1;
    else unknownAds += 1;

    if (ad.campaignId) campaigns.set(ad.campaignId, ad.campaignIsActive);

    for (const [status, count] of Object.entries(ad.statuses || {})) increment(statusCounts, status, count);
    for (const [tag, count] of Object.entries(ad.tags || {})) increment(tagCounts, tag, count);
  }

  let activeCampaigns = 0;
  let inactiveCampaigns = 0;
  let unknownCampaigns = 0;

  for (const state of campaigns.values()) {
    if (state === true) activeCampaigns += 1;
    else if (state === false) inactiveCampaigns += 1;
    else unknownCampaigns += 1;
  }

  return {
    totalAds: ads.length,
    totalLeads,
    namedAds,
    unnamedAds: ads.length - namedAds,
    activeAds,
    inactiveAds,
    unknownAds,
    totalCampaigns: campaigns.size,
    activeCampaigns,
    inactiveCampaigns,
    unknownCampaigns,
    statusCounts,
    tagCounts,
    staleNew,
    untagged,
    leadsToday,
    leads7d,
  };
}

/* =========================================================
   LEAD QUERY + PROJECTION
   Only leads that carry an ad id are loaded.
========================================================= */

const LEADS_FILTER = {
  $or: [
    { "facebook.adId": { $exists: true, $nin: [null, ""] } },
    { "facebook.ad_id": { $exists: true, $nin: [null, ""] } },
    { adId: { $exists: true, $nin: [null, ""] } },
    { ad_id: { $exists: true, $nin: [null, ""] } },
  ],
};

const LEADS_PROJECTION = {
  facebook: 1,
  adId: 1,
  ad_id: 1,
  adName: 1,
  ad_name: 1,
  adSetId: 1,
  adsetId: 1,
  adSetName: 1,
  adsetName: 1,
  ad_set_name: 1,
  campaignId: 1,
  campaignName: 1,
  campaign_name: 1,
  name: 1,
  fullName: 1,
  full_name: 1,
  phone: 1,
  mobile: 1,
  phoneNumber: 1,
  email: 1,
  course: 1,
  courseName: 1,
  program: 1,
  status: 1,
  leadStatus: 1,
  lead_status: 1,
  pipelineStatus: 1,
  assignedTo: 1,
  assigned_to: 1,
  assignedUser: 1,
  tags: 1,
  source: 1,
  campaign: 1,
  submissionCount: 1,
  createdAt: 1,
  created_at: 1,
  created: 1,
  dateCreated: 1,
  timestamp: 1,
  updatedAt: 1,
  updated_at: 1,
};

/* =========================================================
   GET /api/facebook-ads
   GET /api/facebook-ads?search=...
   GET /api/facebook-ads?adId=...
========================================================= */

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const search = (searchParams.get("search") || "").trim();
    const requestedAdId = normalizeId(searchParams.get("adId"));

    const { leadsCollection, statusCollection } = await getCollections();

    const leads = await leadsCollection.find(LEADS_FILTER, { projection: LEADS_PROJECTION }).toArray();

    let accessToken = null;
    let tokenError = null;

    /* ---------------- SELECTED AD DETAILS ---------------- */

    if (requestedAdId) {
      const matchingLeads = leads
        .filter((lead) => getAdId(lead) === requestedAdId)
        .sort((a, b) => getTimestamp(getCreatedAt(b)) - getTimestamp(getCreatedAt(a)));

      const existingCache = await getTodayAdCache(statusCollection, requestedAdId);

      if (!existingCache) {
        try {
          accessToken = await getFacebookAccessToken();
        } catch (error) {
          tokenError = error?.message || "Token lookup failed.";
        }
      }

      const resolved = await resolveAdData({
        adId: requestedAdId,
        leads: matchingLeads,
        leadsCollection,
        statusCollection,
        accessToken,
        allowMetaLookup: Boolean(accessToken),
      });

      if (tokenError && !resolved.statusError) resolved.statusError = tokenError;

      const statuses = {};
      const tags = {};
      for (const lead of matchingLeads) {
        increment(statuses, getLeadStatus(lead));
        for (const tag of getTags(lead)) increment(tags, tag);
      }

      return json({
        success: true,
        ...resolved,
        adId: requestedAdId,
        totalLeads: matchingLeads.length,
        statuses,
        tags,
        leadDetailsLimit: LEAD_DETAILS_LIMIT,
        leads: matchingLeads.slice(0, LEAD_DETAILS_LIMIT).map(toLeadResponse),
      });
    }

    /* ---------------- DASHBOARD ---------------- */

    const groups = buildAdGroups(leads);
    const today = getTodayDateKey();
    const adIds = groups.map((group) => group.adId);

    const cachedRecords = adIds.length
      ? await statusCollection.find({ adId: { $in: adIds }, cacheDate: today }).toArray()
      : [];

    const cacheByAdId = new Map(cachedRecords.map((record) => [record.adId, record]));

    // Only ads without today's cache need a Meta request.
    const groupsToLookup = groups
      .filter((group) => !cacheByAdId.has(group.adId))
      .slice(0, MAX_META_LOOKUPS_PER_REQUEST);

    if (groupsToLookup.length > 0) {
      try {
        accessToken = await getFacebookAccessToken();
      } catch (error) {
        tokenError = error?.message || "Token lookup failed.";
      }
    }

    const metadataById = new Map();

    for (const group of groups) {
      const cached = cacheByAdId.get(group.adId);
      if (cached) {
        metadataById.set(group.adId, mergeAdData(firstStoredMetadata(group.leads, group.adId), cached));
      }
    }

    if (accessToken) {
      for (const group of groupsToLookup) {
        metadataById.set(
          group.adId,
          await resolveAdData({
            adId: group.adId,
            leads: group.leads,
            leadsCollection,
            statusCollection,
            accessToken,
            allowMetaLookup: true,
          })
        );
      }
    }

    for (const group of groups) {
      if (!metadataById.has(group.adId)) {
        metadataById.set(group.adId, {
          ...mergeAdData(firstStoredMetadata(group.leads, group.adId), null),
          statusError: tokenError || "Meta lookup deferred to reduce API usage.",
        });
      }
    }

    const allAds = groups.map((group) => {
      const metadata = metadataById.get(group.adId);
      const latestLead = getLatestBy(group.leads, getCreatedAt);
      const lastTouched = getLatestBy(group.leads, lastActivity);

      return {
        adId: group.adId,
        adName: metadata.adName || null,
        adSetId: metadata.adSetId || null,
        adSetName: metadata.adSetName || null,
        campaignId: metadata.campaignId || null,
        campaignName: metadata.campaignName || null,

        ...pickMeta(metadata),

        metadataError: metadata.metadataError || null,
        statusError: metadata.statusError || null,
        statusFetchedAt: metadata.statusFetchedAt || null,
        cacheDate: metadata.cacheDate || today,

        // Lead pipeline (status names are normalised like the contacts API)
        totalLeads: group.totalLeads,
        statuses: group.statuses,

        // Tags (from lead.tags in the contacts collection)
        tags: group.tags,
        tagStatuses: group.tagStatuses,
        untagged: group.untagged,

        // Who owns them and what they are for
        courses: group.courses,
        counsellors: group.counsellors,

        // Freshness
        staleNew: group.staleNew,
        leadsToday: group.leadsToday,
        leads7d: group.leads7d,

        // Status of the newest lead (by creation time)
        latestLead: latestLead
          ? {
              name: latestLead.name ?? latestLead.fullName ?? latestLead.full_name ?? "",
              createdAt: getCreatedAt(latestLead),
              updatedAt: getUpdatedAt(latestLead),
              status: getLeadStatus(latestLead),
              tags: getTags(latestLead),
              assignedTo: getAssignedName(latestLead),
            }
          : null,

        // Most recently worked-on lead (by updatedAt)
        lastTouched: lastTouched
          ? {
              name: lastTouched.name ?? lastTouched.fullName ?? lastTouched.full_name ?? "",
              at: lastActivity(lastTouched),
              status: getLeadStatus(lastTouched),
            }
          : null,
      };
    });

    const filteredAds = allAds
      .filter((ad) => matchesSearch(ad, search))
      .sort((a, b) => b.totalLeads - a.totalLeads);

    return json({
      success: true,
      summary: buildSummary(filteredAds),
      ads: filteredAds,
      totalMatchingLeadDocuments: filteredAds.reduce((total, ad) => total + ad.totalLeads, 0),
      totalLeadDocumentsWithAdId: leads.length,
      search,
      cacheDate: today,
      metaLookupsThisRequest: accessToken ? groupsToLookup.length : 0,
      metaLookupsLimit: MAX_META_LOOKUPS_PER_REQUEST,
    });
  } catch (error) {
    console.error("[Facebook Ads API]", error);
    return json({ success: false, error: error?.message || "Failed to load Facebook ads data." }, 500);
  }
}