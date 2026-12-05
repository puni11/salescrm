
import clientPromise from "@/lib/mongodb";
import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";

export const dynamic = "force-dynamic";

const TZ = "Asia/Kolkata";

// --------------------------------------------------
// INDIA DATE / TIME
// --------------------------------------------------

function getIndiaDateTime() {
  const now = new Date();

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);

  const values = Object.fromEntries(
    parts.map((p) => [p.type, p.value])
  );

  return {
    date: `${values.year}-${values.month}-${values.day}`,
    time: `${values.hour}:${values.minute}`,
    hour: Number(values.hour),
    minute: Number(values.minute),
    second: Number(values.second),
  };
}

// --------------------------------------------------
// DATE HELPERS
// --------------------------------------------------

function normalizeDate(date) {
  if (!date) return null;
  return String(date).slice(0, 10);
}

function parseDate(date) {
  return new Date(`${normalizeDate(date)}T00:00:00.000Z`);
}

function addDays(date, days = 1) {
  const parsed = parseDate(date);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

function getDayOfWeek(date) {
  if (!date) return null;

  const parsed = parseDate(date);

  if (Number.isNaN(parsed.getTime())) return null;

  return parsed.getUTCDay();
}

function getMonday(date) {
  const day = getDayOfWeek(date);
  const offset = day === 0 ? -6 : 1 - day;

  return addDays(date, offset);
}

function getSunday(date) {
  return addDays(getMonday(date), 6);
}

function getMonthStart(date) {
  return `${date.slice(0, 7)}-01`;
}

function getMonthEnd(date) {
  const [year, month] = date.slice(0, 7).split("-").map(Number);

  const lastDay = new Date(
    Date.UTC(year, month, 0)
  ).getUTCDate();

  return `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
}

function isDateWithinRange(date, endDate, today) {
  if (!date) return false;

  const start = normalizeDate(date);
  const end = normalizeDate(endDate || date);

  return today >= start && today <= end;
}

// --------------------------------------------------
// WEEKDAY / WEEKEND BATCH RULES
// --------------------------------------------------

function isBatchWorkingDay(date, batch) {
  const day = getDayOfWeek(date);

  if (day === null) return false;

  // Weekend batch: Saturday and Sunday
  if (batch?.isWeekEndBatch === true) {
    return day === 0 || day === 6;
  }

  // Normal batch: Monday to Friday
  return day >= 1 && day <= 5;
}

function getNextApplicableDate(session, batch, today) {
  const startDate = normalizeDate(session.date);
  const endDate = normalizeDate(
    session.endDate || session.date
  );

  if (!startDate || !endDate) return null;

  let currentDate =
    startDate > today ? startDate : today;

  while (currentDate <= endDate) {
    if (isBatchWorkingDay(currentDate, batch)) {
      return currentDate;
    }

    currentDate = addDays(currentDate, 1);
  }

  return null;
}

function getDateStatus(session, today, batch) {
  const start = normalizeDate(session.date);
  const end = normalizeDate(
    session.endDate || session.date
  );

  if (!start || !end) return "completed";

  const nextDate = getNextApplicableDate(
    session,
    batch,
    today
  );

  if (nextDate === today) return "ongoing";
  if (nextDate && nextDate > today) return "upcoming";

  return "completed";
}

// --------------------------------------------------
// TIME HELPERS
// --------------------------------------------------

function timeToMinutes(time) {
  if (!time) return null;

  const [hours, minutes] = String(time)
    .split(":")
    .map(Number);

  if (
    Number.isNaN(hours) ||
    Number.isNaN(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }

  return hours * 60 + minutes;
}

function formatTime(time) {
  if (!time) return null;

  const minutes = timeToMinutes(time);

  if (minutes === null) return time;

  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;

  const date = new Date();
  date.setHours(hours, mins, 0, 0);

  return date.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function formatDuration(totalMinutes) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours && minutes) return `${hours}h ${minutes}m`;
  if (hours) return `${hours}h`;

  return `${minutes}m`;
}

function getSessionDuration(startingTime, endingTime) {
  const start = timeToMinutes(startingTime);
  const end = timeToMinutes(endingTime);

  if (start === null || end === null) return 0;

  return end >= start
    ? end - start
    : 1440 - start + end;
}

// --------------------------------------------------
// UNION DURATION
// Prevents overlapping sessions being counted twice.
// --------------------------------------------------

function calculateUnionDuration(intervals) {
  if (!intervals.length) return 0;

  const sorted = intervals
    .filter(
      (i) =>
        i.start !== null &&
        i.end !== null &&
        i.end > i.start
    )
    .sort((a, b) => a.start - b.start);

  if (!sorted.length) return 0;

  let total = 0;
  let currentStart = sorted[0].start;
  let currentEnd = sorted[0].end;

  for (let i = 1; i < sorted.length; i++) {
    const interval = sorted[i];

    if (interval.start <= currentEnd) {
      currentEnd = Math.max(
        currentEnd,
        interval.end
      );
    } else {
      total += currentEnd - currentStart;
      currentStart = interval.start;
      currentEnd = interval.end;
    }
  }

  total += currentEnd - currentStart;

  return total;
}

// --------------------------------------------------
// SCHEDULE WORKLOAD CALCULATION
// --------------------------------------------------

function calculateWorkload({
  sessions,
  batchMap,
  trainerId,
  trainerToolIds,
  periodStart,
  periodEnd,
}) {
  const dailyIntervals = new Map();

  let scheduledSessionCount = 0;
  let weekdaySessionCount = 0;
  let weekendSessionCount = 0;

  for (const session of sessions) {
    const batch = batchMap.get(String(session.batchId));

    if (!batch) continue;

    const toolId = String(session.toolId || "");

    // Only tools assigned to this trainer
    if (!trainerToolIds.has(toolId)) continue;

    // Verify tool assignment in this batch
    const assigned = (
      batch.toolTrainerAssignments || []
    ).some(
      (assignment) =>
        String(assignment.toolId) === toolId &&
        String(assignment.trainerId) === trainerId
    );

    if (!assigned) continue;

    const sessionStart = normalizeDate(session.date);
    const sessionEnd = normalizeDate(
      session.endDate || session.date
    );

    if (!sessionStart || !sessionEnd) continue;

    const startingTime = timeToMinutes(
      batch.startingTime
    );

    const endingTime = timeToMinutes(
      batch.endingTime
    );

    if (
      startingTime === null ||
      endingTime === null ||
      startingTime === endingTime
    ) {
      continue;
    }

    // Intersect session date range with report period
    const fromDate =
      sessionStart > periodStart
        ? sessionStart
        : periodStart;

    const toDate =
      sessionEnd < periodEnd
        ? sessionEnd
        : periodEnd;

    if (fromDate > toDate) continue;

    let currentDate = fromDate;

    while (currentDate <= toDate) {
      // Apply batch weekday/weekend rules
      if (isBatchWorkingDay(currentDate, batch)) {
        const isWeekend =
          batch.isWeekEndBatch === true;

        const endMinutes =
          endingTime > startingTime
            ? endingTime
            : endingTime + 1440;

        if (!dailyIntervals.has(currentDate)) {
          dailyIntervals.set(currentDate, {
            intervals: [],
            sessions: 0,
            isWeekend,
          });
        }

        const dayData = dailyIntervals.get(currentDate);

        dayData.intervals.push({
          start: startingTime,
          end: endMinutes,
        });

        dayData.sessions += 1;

        scheduledSessionCount += 1;

        if (isWeekend) {
          weekendSessionCount += 1;
        } else {
          weekdaySessionCount += 1;
        }
      }

      currentDate = addDays(currentDate);
    }
  }

  // --------------------------------------------------
  // DAILY TOTALS
  // --------------------------------------------------

  let weekdayMinutes = 0;
  let weekendMinutes = 0;

  let weekdayTeachingDays = 0;
  let weekendTeachingDays = 0;

  let weekdayScheduledSessions = 0;
  let weekendScheduledSessions = 0;

  const dailyBreakdown = [];

  for (const [date, data] of dailyIntervals.entries()) {
    const minutes = calculateUnionDuration(
      data.intervals
    );

    dailyBreakdown.push({
      date,
      day: new Intl.DateTimeFormat("en-IN", {
        weekday: "long",
        timeZone: "UTC",
      }).format(parseDate(date)),

      type: data.isWeekend ? "weekend" : "weekday",

      sessions: data.sessions,

      totalMinutes: minutes,
      totalHours: formatDuration(minutes),
    });

    if (data.isWeekend) {
      weekendMinutes += minutes;
      weekendTeachingDays += 1;
      weekendScheduledSessions += data.sessions;
    } else {
      weekdayMinutes += minutes;
      weekdayTeachingDays += 1;
      weekdayScheduledSessions += data.sessions;
    }
  }

  dailyBreakdown.sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  const totalMinutes = weekdayMinutes + weekendMinutes;

  return {
    period: {
      startDate: periodStart,
      endDate: periodEnd,
    },

    totalMinutes,
    totalHours: formatDuration(totalMinutes),

    totalScheduledSessions: scheduledSessionCount,

    totalTeachingDays:
      weekdayTeachingDays + weekendTeachingDays,

    weekday: {
      totalMinutes: weekdayMinutes,
      totalHours: formatDuration(weekdayMinutes),

      sessions: weekdayScheduledSessions,
      teachingDays: weekdayTeachingDays,
    },

    weekend: {
      totalMinutes: weekendMinutes,
      totalHours: formatDuration(weekendMinutes),

      sessions: weekendScheduledSessions,
      teachingDays: weekendTeachingDays,
    },

    dailyBreakdown,
  };
}

// --------------------------------------------------
// ATTACH SCHEDULE
// --------------------------------------------------

function attachSchedule(session, batch, tool) {
  const startingTime = batch?.startingTime || null;
  const endingTime = batch?.endingTime || null;

  const durationMinutes = getSessionDuration(
    startingTime,
    endingTime
  );

  return {
    ...session,

    batchId: String(session.batchId),
    toolId: String(session.toolId),

    startingTime,
    endingTime,

    startingTimeFormatted: formatTime(startingTime),
    endingTimeFormatted: formatTime(endingTime),

    timeRange:
      startingTime && endingTime
        ? `${formatTime(startingTime)} - ${formatTime(endingTime)}`
        : "Time not configured",

    durationMinutes,
    durationFormatted: formatDuration(durationMinutes),

    tool: tool
      ? {
          _id: String(tool._id),
          name: tool.name,
          shortName: tool.shortName,
        }
      : null,
  };
}

// --------------------------------------------------
// API
// --------------------------------------------------

export async function GET(request, { params }) {
  try {
    const { id } = await params;

    if (!ObjectId.isValid(id)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid trainer ID",
        },
        { status: 400 }
      );
    }

    const trainerObjectId = new ObjectId(id);
    const trainerId = String(id);

    const client = await clientPromise;
    const db = client.db("sales");

    const todayInfo = getIndiaDateTime();

    const today = todayInfo.date;
    const currentTime = todayInfo.time;

    const currentMinutes =
      todayInfo.hour * 60 + todayInfo.minute;

    // --------------------------------------------------
    // TRAINER
    // --------------------------------------------------

    const trainer = await db.collection("trainers").findOne({
      _id: trainerObjectId,
    });

    if (!trainer) {
      return NextResponse.json(
        {
          success: false,
          message: "Trainer not found",
        },
        { status: 404 }
      );
    }

    // --------------------------------------------------
    // BATCHES
    // --------------------------------------------------

    const batches = await db.collection("batches")
      .find({
        trainers: trainerId,
      })
      .toArray();

    const batchIds = batches.map((batch) => batch._id);

    const batchMap = new Map(
      batches.map((batch) => [
        String(batch._id),
        batch,
      ])
    );

    // --------------------------------------------------
    // ALL SCHEDULED SESSIONS
    // Exclude cancelled sessions.
    // Historical sessions are required for workload.
    // --------------------------------------------------

    const allSessions = batchIds.length
      ? await db.collection("sessions")
          .find({
            batchId: { $in: batchIds },
            status: {
              $nin: ["cancelled", "canceled"],
            },
          })
          .toArray()
      : [];

    // Keep existing dashboard operational behaviour
    const sessions = allSessions.filter(
      (session) => session.status === "ongoing"
    );

    // --------------------------------------------------
    // COURSES AND TOOLS
    // --------------------------------------------------

    const courseIds = [
      ...new Set(
        batches
          .map((batch) => batch.courseId)
          .filter(Boolean)
      ),
    ];

    const toolIds = [
      ...new Set(
        [
          ...(trainer.tools || []),
          ...batches.flatMap((batch) => batch.tools || []),
          ...allSessions.map((session) => session.toolId),
        ].filter(Boolean)
      ),
    ];

    const courses = courseIds.length
      ? await db.collection("offeringCourses")
          .find({
            _id: {
              $in: courseIds.map((courseId) =>
                ObjectId.isValid(courseId)
                  ? new ObjectId(courseId)
                  : courseId
              ),
            },
          })
          .toArray()
      : [];

    const tools = toolIds.length
      ? await db.collection("tools")
          .find({
            _id: {
              $in: toolIds.map((toolId) =>
                ObjectId.isValid(toolId)
                  ? new ObjectId(toolId)
                  : toolId
              ),
            },
          })
          .toArray()
      : [];

    const courseMap = new Map(
      courses.map((course) => [
        String(course._id),
        course,
      ])
    );

    const toolMap = new Map(
      tools.map((tool) => [
        String(tool._id),
        tool,
      ])
    );

    // --------------------------------------------------
    // TRAINER TOOLS
    // --------------------------------------------------

    const trainerTools = (trainer.tools || [])
      .map((toolId) => {
        const tool = toolMap.get(String(toolId));

        if (!tool) return null;

        return {
          toolId: String(tool._id),

          tool: {
            _id: String(tool._id),
            name: tool.name,
            shortName: tool.shortName,
          },
        };
      })
      .filter(Boolean);

    const trainerToolIds = new Set(
      (trainer.tools || []).map(String)
    );

    // --------------------------------------------------
    // WEEKLY AND MONTHLY SCHEDULED WORKLOAD
    // --------------------------------------------------

    const weeklyStart = getMonday(today);
    const weeklyEnd = getSunday(today);

    const monthlyStart = getMonthStart(today);
    const monthlyEnd = getMonthEnd(today);

    const weeklyWorkload = calculateWorkload({
      sessions: allSessions,
      batchMap,
      trainerId,
      trainerToolIds,
      periodStart: weeklyStart,
      periodEnd: weeklyEnd,
    });

    const monthlyWorkload = calculateWorkload({
      sessions: allSessions,
      batchMap,
      trainerId,
      trainerToolIds,
      periodStart: monthlyStart,
      periodEnd: monthlyEnd,
    });

    // --------------------------------------------------
    // PROCESS ONGOING SESSIONS FOR DASHBOARD
    // --------------------------------------------------

    const processedSessions = [];

    for (const session of sessions) {
      const batch = batchMap.get(String(session.batchId));

      if (!batch) continue;

      const toolId = String(session.toolId || "");

      if (!trainerToolIds.has(toolId)) continue;

      const toolAssignment = (
        batch.toolTrainerAssignments || []
      ).find(
        (assignment) =>
          String(assignment.toolId) === toolId &&
          String(assignment.trainerId) === trainerId
      );

      if (!toolAssignment) continue;

      const nextApplicableDate = getNextApplicableDate(
        session,
        batch,
        today
      );

      if (!nextApplicableDate) continue;

      const processed = attachSchedule(
        session,
        batch,
        toolMap.get(toolId)
      );

      const isAllowedToday = isBatchWorkingDay(
        today,
        batch
      );

      processed.isWeekendBatch =
        batch.isWeekEndBatch === true;

      processed.workingDays =
        batch.isWeekEndBatch === true
          ? ["Saturday", "Sunday"]
          : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

      processed.nextApplicableDate = nextApplicableDate;

      processed.isActiveToday =
        isDateWithinRange(
          session.date,
          session.endDate,
          today
        ) && isAllowedToday;

      processed.isUpcoming =
        nextApplicableDate > today;

      processed.dateStatus = getDateStatus(
        session,
        today,
        batch
      );

      const course = courseMap.get(
        String(batch.courseId)
      );

      processed.batch = {
        _id: String(batch._id),
        name: batch.name,

        isWeekEndBatch: batch.isWeekEndBatch === true,

        startingTime: batch.startingTime || null,
        endingTime: batch.endingTime || null,

        startingTimeFormatted: formatTime(
          batch.startingTime
        ),

        endingTimeFormatted: formatTime(
          batch.endingTime
        ),

        course: course
          ? {
              _id: String(course._id),
              name: course.name,
            }
          : null,
      };

      const startMinutes = timeToMinutes(
        processed.startingTime
      );

      const endMinutes = timeToMinutes(
        processed.endingTime
      );

      processed.isBusyNow =
        processed.isActiveToday &&
        startMinutes !== null &&
        endMinutes !== null &&
        currentMinutes >= startMinutes &&
        currentMinutes <
          (endMinutes > startMinutes
            ? endMinutes
            : endMinutes + 1440);

      processed.busyUntil = processed.isBusyNow
        ? processed.endingTimeFormatted
        : null;

      processed.busyFrom = processed.isBusyNow
        ? processed.startingTimeFormatted
        : null;

      processed.remainingBusyMinutes =
        processed.isBusyNow && endMinutes !== null
          ? Math.max(
              0,
              (endMinutes > startMinutes
                ? endMinutes
                : endMinutes + 1440) - currentMinutes
            )
          : 0;

      processed.remainingBusyFormatted = formatDuration(
        processed.remainingBusyMinutes
      );

      processed.isUpcomingToday =
        processed.isActiveToday &&
        startMinutes !== null &&
        currentMinutes < startMinutes;

      processed.durationMinutes = getSessionDuration(
        processed.startingTime,
        processed.endingTime
      );

      processed.durationFormatted = formatDuration(
        processed.durationMinutes
      );

      processedSessions.push(processed);
    }

    // --------------------------------------------------
    // TODAY'S SESSIONS
    // --------------------------------------------------

    const todaySessions = processedSessions.filter(
      (session) => session.isActiveToday
    );

    const currentSessions = todaySessions.filter(
      (session) => session.isBusyNow
    );

    // --------------------------------------------------
    // UPCOMING SESSIONS
    // --------------------------------------------------

    const upcomingSessions = processedSessions
      .filter((session) => {
        if (session.isActiveToday) {
          const start = timeToMinutes(
            session.startingTime
          );

          return (
            start !== null &&
            currentMinutes < start
          );
        }

        return session.isUpcoming;
      })
      .sort((a, b) => {
        const aDate = String(
          a.nextApplicableDate || a.date || ""
        );

        const bDate = String(
          b.nextApplicableDate || b.date || ""
        );

        if (aDate !== bDate) {
          return aDate.localeCompare(bDate);
        }

        return (
          (timeToMinutes(a.startingTime) || 0) -
          (timeToMinutes(b.startingTime) || 0)
        );
      });

    // --------------------------------------------------
    // TODAY TEACHING TIME
    // --------------------------------------------------

    const todayIntervals = todaySessions
      .map((session) => ({
        start: timeToMinutes(session.startingTime),
        end: timeToMinutes(session.endingTime),
      }))
      .filter(
        (interval) =>
          interval.start !== null &&
          interval.end !== null &&
          interval.end > interval.start
      );

    const todayTeachingMinutes =
      calculateUnionDuration(todayIntervals);

    // --------------------------------------------------
    // OCCUPANCY
    // --------------------------------------------------

    const isOccupied = currentSessions.length > 0;

    const currentSession = currentSessions[0] || null;

    const busyUntil = currentSessions.length
      ? currentSessions.reduce((latest, session) => {
          const latestMinutes = timeToMinutes(
            latest.endingTime
          );

          const sessionMinutes = timeToMinutes(
            session.endingTime
          );

          return sessionMinutes > latestMinutes
            ? session
            : latest;
        })
      : null;

    // --------------------------------------------------
    // PROCESSED BATCHES
    // --------------------------------------------------

    const processedBatches = batches.map((batch) => {
      const batchSessions = processedSessions.filter(
        (session) =>
          String(session.batchId) === String(batch._id)
      );

      const activeSessions = batchSessions.filter(
        (session) => session.isBusyNow
      );

      const upcomingBatchSessions = batchSessions.filter(
        (session) =>
          session.isUpcomingToday ||
          session.isUpcoming
      );

      const batchTrainerTools = (
        batch.toolTrainerAssignments || []
      )
        .filter(
          (assignment) =>
            String(assignment.trainerId) === trainerId
        )
        .map((assignment) => {
          const tool = toolMap.get(
            String(assignment.toolId)
          );

          return {
            toolId: String(assignment.toolId),

            tool: tool
              ? {
                  _id: String(tool._id),
                  name: tool.name,
                  shortName: tool.shortName,
                }
              : null,
          };
        })
        .filter((item) => item.tool);

      const course = courseMap.get(
        String(batch.courseId)
      );

      return {
        ...batch,

        _id: String(batch._id),

        isWeekEndBatch: batch.isWeekEndBatch === true,

        workingDays:
          batch.isWeekEndBatch === true
            ? ["Saturday", "Sunday"]
            : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],

        course: course
          ? {
              _id: String(course._id),
              name: course.name,
            }
          : null,

        trainerTools,

        sessions: batchSessions,

        activeSessions,

        upcomingSessions: upcomingBatchSessions,

        isCurrentlyTeaching: activeSessions.length > 0,

        activeSessionCount: activeSessions.length,

        upcomingSessionCount: upcomingBatchSessions.length,
      };
    });

    // --------------------------------------------------
    // STATS
    // --------------------------------------------------

    const totalTrainerSessions = processedSessions.length;

    const activeSessionsCount = currentSessions.length;

    const upcomingSessionsCount = upcomingSessions.length;

    const activeBatches = processedBatches.filter(
      (batch) => batch.isCurrentlyTeaching
    ).length;

    const upcomingBatches = processedBatches.filter(
      (batch) => batch.upcomingSessionCount > 0
    ).length;

    // --------------------------------------------------
    // RESPONSE
    // --------------------------------------------------

    return NextResponse.json({
      success: true,

      today,
      currentTime,
      currentMinutes,

      trainer,

      stats: {
        totalBatches: processedBatches.length,

        activeBatches,
        upcomingBatches,

        totalTrainerSessions,
        activeSessions: activeSessionsCount,
        upcomingSessions: upcomingSessionsCount,

        totalTools: trainerTools.length,

        todayTeachingMinutes,

        todayTeachingTime: formatDuration(
          todayTeachingMinutes
        ),
      },

      // NEW: SCHEDULED WORKLOAD REPORT
      workload: {
        calculationType: "scheduled",

        rules: {
          weekendBatch: "Saturday and Sunday",
          normalBatch: "Monday to Friday",
          overlappingSessions: "Counted only once",
        },

        weekly: weeklyWorkload,

        monthly: monthlyWorkload,
      },

      occupancy: {
        isOccupied,

        status: isOccupied ? "busy" : "available",

        currentSessions,
        currentSession,

        busyFrom:
          currentSession?.startingTimeFormatted || null,

        busyUntil:
          busyUntil?.endingTimeFormatted || null,

        busyUntilTime:
          busyUntil?.endingTime || null,

        remainingBusyMinutes: busyUntil
          ? Math.max(
              0,
              (timeToMinutes(busyUntil.endingTime) || 0) -
                currentMinutes
            )
          : 0,

        totalActiveSessions: currentSessions.length,

        upcomingSessions,

        totalUpcomingSessions: upcomingSessions.length,

        todayTeachingMinutes,

        todayTeachingTime: formatDuration(
          todayTeachingMinutes
        ),
      },

      currentSessions,
      upcomingSessions,

      batches: processedBatches,

      tools: trainerTools,
    });
  } catch (error) {
    console.error("Trainer detail API error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to fetch trainer details",
        error: error.message,
      },
      { status: 500 }
    );
  }
}
