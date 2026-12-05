import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";
import clientPromise from "@/lib/mongodb";

export const dynamic = "force-dynamic";

const TIMEZONE = "Asia/Kolkata";

// --------------------------------------------------
// DATE HELPERS
// --------------------------------------------------

function getLocalDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const values = Object.fromEntries(
    parts.map(part => [part.type, part.value])
  );

  return `${values.year}-${values.month}-${values.day}`;
}

function addDays(dateString, days) {
  const date = new Date(`${dateString}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function getWeekStart(dateString) {
  const date = new Date(`${dateString}T00:00:00.000Z`);
  const day = date.getUTCDay();
  const difference = day === 0 ? -6 : 1 - day;

  return addDays(dateString, difference);
}

function getMonthStart(dateString) {
  return `${dateString.slice(0, 7)}-01`;
}

function getMonthEnd(dateString) {
  const date = new Date(
    `${dateString.slice(0, 7)}-01T00:00:00.000Z`
  );

  date.setUTCMonth(date.getUTCMonth() + 1);
  date.setUTCDate(0);

  return date.toISOString().slice(0, 10);
}

function isWeekendDate(dateString) {
  const day = new Date(
    `${dateString}T00:00:00.000Z`
  ).getUTCDay();

  return day === 0 || day === 6;
}

// Weekend batch = Saturday and Sunday.
// Regular batch = Monday to Friday.
function isScheduledDay(batch, dateString) {
  return batch.isWeekEndBatch
    ? isWeekendDate(dateString)
    : !isWeekendDate(dateString);
}

// --------------------------------------------------
// TIME HELPERS
// --------------------------------------------------

function getDuration(start, end) {
  if (!start || !end) return 0;

  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);

  if (
    !Number.isFinite(sh) ||
    !Number.isFinite(sm) ||
    !Number.isFinite(eh) ||
    !Number.isFinite(em) ||
    sh < 0 ||
    eh < 0 ||
    sh > 23 ||
    eh > 23 ||
    sm < 0 ||
    em < 0 ||
    sm > 59 ||
    em > 59
  ) {
    return 0;
  }

  let minutes = (eh * 60 + em) - (sh * 60 + sm);

  if (minutes <= 0) {
    minutes += 24 * 60;
  }

  return minutes / 60;
}

function toMinutes(time) {
  if (!time || typeof time !== "string") return null;

  const match = time.match(/^(\d{1,2}):(\d{2})$/);

  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);

  if (
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }

  return hours * 60 + minutes;
}

function getInterval(item) {
  const start = toMinutes(item.startTime);
  let end = toMinutes(item.endTime);

  if (start === null || end === null) {
    return null;
  }

  if (end <= start) {
    end += 24 * 60;
  }

  return { start, end };
}

// Merge overlapping time intervals.
// Example:
// Batch A: 09:00 - 11:00
// Batch B: 10:00 - 12:00
// Total trainer workload = 3 hours, not 4.
function calculateOverlapMinutes(items) {
  const intervals = items
    .map(getInterval)
    .filter(Boolean)
    .sort((a, b) => a.start - b.start);

  if (!intervals.length) return 0;

  let total = 0;
  let currentStart = intervals[0].start;
  let currentEnd = intervals[0].end;

  for (let i = 1; i < intervals.length; i++) {
    const interval = intervals[i];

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

function getUniqueHours(days) {
  const byDate = new Map();

  for (const day of days) {
    if (!byDate.has(day.date)) {
      byDate.set(day.date, []);
    }

    byDate.get(day.date).push(day);
  }

  let totalMinutes = 0;

  for (const items of byDate.values()) {
    totalMinutes += calculateOverlapMinutes(items);
  }

  return totalMinutes / 60;
}

function getBatchSessionDuration(batch) {
  return getDuration(
    batch.startingTime,
    batch.endingTime
  );
}

// --------------------------------------------------
// WEEKLY / MONTHLY WORKLOAD SUMMARY
// --------------------------------------------------

function buildWorkloadSummary(days, periodStart, periodEnd) {
  const filtered = days.filter(day =>
    day.date >= periodStart &&
    day.date <= periodEnd
  );

  const byDate = new Map();

  for (const day of filtered) {
    if (!byDate.has(day.date)) {
      byDate.set(day.date, []);
    }

    byDate.get(day.date).push(day);
  }

  const dailyBreakdown = [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, items]) => {
      const dateObj = new Date(
        `${date}T00:00:00.000Z`
      );

      const isWeekend = isWeekendDate(date);

      const minutes = calculateOverlapMinutes(items);

      const sessionIds = new Set(
        items.flatMap(item => item.sessionIds || [])
      );

      return {
        date,

        day: dateObj.toLocaleDateString("en-IN", {
          weekday: "long",
          timeZone: "UTC"
        }),

        type: isWeekend ? "weekend" : "weekday",

        sessions: sessionIds.size,
        batches: items.length,

        totalMinutes: minutes,
        totalHours: Number(
          (minutes / 60).toFixed(2)
        )
      };
    });

  const weekdayDays = filtered.filter(
    day => !isWeekendDate(day.date)
  );

  const weekendDays = filtered.filter(
    day => isWeekendDate(day.date)
  );

  const totalMinutes = Math.round(
    getUniqueHours(filtered) * 60
  );

  const weekdayMinutes = Math.round(
    getUniqueHours(weekdayDays) * 60
  );

  const weekendMinutes = Math.round(
    getUniqueHours(weekendDays) * 60
  );

  const uniqueSessionIds = new Set(
    filtered.flatMap(day => day.sessionIds || [])
  );

  const weekdaySessionIds = new Set(
    weekdayDays.flatMap(day => day.sessionIds || [])
  );

  const weekendSessionIds = new Set(
    weekendDays.flatMap(day => day.sessionIds || [])
  );

  return {
    period: {
      startDate: periodStart,
      endDate: periodEnd
    },

    totalMinutes,

    totalHours: Number(
      (totalMinutes / 60).toFixed(2)
    ),

    totalScheduledSessions: uniqueSessionIds.size,

    totalTeachingDays: dailyBreakdown.length,

    weekday: {
      totalMinutes: weekdayMinutes,

      totalHours: Number(
        (weekdayMinutes / 60).toFixed(2)
      ),

      sessions: weekdaySessionIds.size,

      teachingDays: new Set(
        weekdayDays.map(day => day.date)
      ).size
    },

    weekend: {
      totalMinutes: weekendMinutes,

      totalHours: Number(
        (weekendMinutes / 60).toFixed(2)
      ),

      sessions: weekendSessionIds.size,

      teachingDays: new Set(
        weekendDays.map(day => day.date)
      ).size
    },

    dailyBreakdown
  };
}

// --------------------------------------------------
// MAIN API
// --------------------------------------------------

export async function GET() {
  try {
    const session = await getServerSession(authOptions);

    if (
      !session?.user ||
      !["trainer", "trainerManager"].includes(
        session.user.role
      )
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Unauthorized access"
        },
        { status: 401 }
      );
    }

    const trainerId = session.user.id;

    if (!ObjectId.isValid(trainerId)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid trainer ID"
        },
        { status: 400 }
      );
    }

    const client = await clientPromise;
    const db = client.db("sales");

    const trainerObjectId = new ObjectId(trainerId);

    const trainerProfile = await db
      .collection("trainers")
      .findOne({
        _id: trainerObjectId
      });

    if (!trainerProfile) {
      return NextResponse.json(
        {
          success: false,
          message: "Trainer profile not found"
        },
        { status: 404 }
      );
    }

    // --------------------------------------------------
    // 1. LEARNING SESSIONS
    // --------------------------------------------------

    const assignedLearningSessions = await db
      .collection("learning_sessions")
      .find({
        trainerId: {
          $in: [trainerId, trainerObjectId]
        }
      })
      .sort({
        startDate: -1,
        createdAt: -1
      })
      .toArray();

    const learningToolIds = [
      ...new Set(
        assignedLearningSessions
          .map(item => item.toolId?.toString())
          .filter(id => id && ObjectId.isValid(id))
      )
    ];

    const learningToolDocs = learningToolIds.length
      ? await db.collection("tools")
          .find({
            _id: {
              $in: learningToolIds.map(
                id => new ObjectId(id)
              )
            }
          })
          .project({
            name: 1,
            shortName: 1,
            status: 1
          })
          .toArray()
      : [];

    const learningToolMap = new Map(
      learningToolDocs.map(tool => [
        tool._id.toString(),
        tool
      ])
    );

    const learningSessions = assignedLearningSessions.map(
      item => {
        const toolId = item.toolId?.toString() || null;

        const tool = toolId
          ? learningToolMap.get(toolId)
          : null;

        return {
          _id: item._id.toString(),

          trainerId:
            item.trainerId?.toString() || trainerId,

          toolId,

          toolName: tool?.name || "Unknown Tool",

          toolShortName: tool?.shortName || "",

          startDate: item.startDate || null,
          endDate: item.endDate || null,

          status: item.status || "started",

          note: item.note || "",

          createdAt: item.createdAt || null,
          updatedAt: item.updatedAt || null,
          completedAt: item.completedAt || null
        };
      }
    );

    // --------------------------------------------------
    // 2. DATE PERIODS
    // --------------------------------------------------

    const today = getLocalDate();

    const weekStart = getWeekStart(today);
    const weekEnd = addDays(weekStart, 6);

    const monthStart = getMonthStart(today);
    const monthEnd = getMonthEnd(today);

    // --------------------------------------------------
    // 3. TRAINER BATCHES
    // --------------------------------------------------

    const batches = await db
      .collection("batches")
      .find({
        $or: [
          { trainers: trainerId },
          {
            "toolTrainerAssignments.trainerId": trainerId
          }
        ],
        status: "active"
      })
      .sort({
        startingDate: -1
      })
      .toArray();

    const batchIds = batches.map(batch => batch._id);

    const batchMap = new Map(
      batches.map(batch => [
        batch._id.toString(),
        batch
      ])
    );

    // --------------------------------------------------
    // 4. TRAINER SESSIONS
    // --------------------------------------------------

    const allSessions = batchIds.length
      ? await db.collection("sessions")
          .find({
            batchId: {
              $in: batchIds
            },
            status: {
              $ne: "cancelled"
            }
          })
          .sort({
            date: 1
          })
          .toArray()
      : [];

    const trainerSessions = [];

    for (const item of allSessions) {
      const batch = batchMap.get(
        item.batchId.toString()
      );

      if (!batch) continue;

      const assignments =
        batch.toolTrainerAssignments || [];

      const hasToolAssignments =
        assignments.length > 0;

      const trainerAssigned = assignments.some(
        assignment =>
          assignment.trainerId?.toString() === trainerId
      );

      const directlyAssigned = (
        batch.trainers || []
      ).some(
        id => id.toString() === trainerId
      );

      if (!trainerAssigned && !directlyAssigned) {
        continue;
      }

      const assignedTools = assignments
        .filter(
          assignment =>
            assignment.trainerId?.toString() === trainerId
        )
        .map(
          assignment => assignment.toolId.toString()
        );

      const toolId = item.toolId?.toString();

      if (
        hasToolAssignments &&
        (!toolId || !assignedTools.includes(toolId))
      ) {
        continue;
      }

      const startDate = item.date;
      const endDate = item.endDate || item.date;

      if (
        !startDate ||
        !endDate ||
        !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(endDate) ||
        endDate < startDate
      ) {
        continue;
      }

      trainerSessions.push({
        _id: item._id,

        batchId: batch._id.toString(),
        batchName: batch.name,

        courseId: batch.courseId,

        startingDate: batch.startingDate,

        isWeekEndBatch: Boolean(
          batch.isWeekEndBatch
        ),

        startDate,
        endDate,

        startTime: batch.startingTime || null,
        endTime: batch.endingTime || null,

        duration: getBatchSessionDuration(batch),

        toolId: toolId || null,

        status: item.status || "scheduled",

        notes: item.notes || ""
      });
    }

    // --------------------------------------------------
    // 5. TOOLS
    // --------------------------------------------------

    const trainerToolIds = new Set();

    (trainerProfile.tools || []).forEach(id => {
      trainerToolIds.add(id.toString());
    });

    trainerSessions.forEach(item => {
      if (item.toolId) {
        trainerToolIds.add(item.toolId);
      }
    });

    const toolIds = [...trainerToolIds]
      .filter(ObjectId.isValid)
      .map(id => new ObjectId(id));

    const tools = toolIds.length
      ? await db.collection("tools")
          .find({
            _id: {
              $in: toolIds
            },
            status: "active"
          })
          .project({
            name: 1,
            shortName: 1,
            status: 1
          })
          .toArray()
      : [];

    const toolMap = new Map(
      tools.map(tool => [
        tool._id.toString(),
        tool
      ])
    );

    // --------------------------------------------------
    // 6. COURSES
    // --------------------------------------------------

    const courseIds = [
      ...new Set(
        batches
          .map(batch => batch.courseId?.toString())
          .filter(id => id && ObjectId.isValid(id))
      )
    ];

    const courses = courseIds.length
      ? await db.collection("offeringCourses")
          .find({
            _id: {
              $in: courseIds.map(
                id => new ObjectId(id)
              )
            }
          })
          .toArray()
      : [];

    const courseMap = new Map(
      courses.map(course => [
        course._id.toString(),
        course
      ])
    );

    // --------------------------------------------------
    // 7. EXPAND SESSION DATE RANGES
    // --------------------------------------------------

    const dailyMap = new Map();

    for (const item of trainerSessions) {
      let currentDate = item.startDate;

      let count = 0;

      const batch = batchMap.get(item.batchId);

      while (
        currentDate <= item.endDate &&
        count < 370
      ) {
        // Apply the batch's actual scheduled days.
        if (batch && isScheduledDay(batch, currentDate)) {
          const key = `${item.batchId}_${currentDate}`;

          if (!dailyMap.has(key)) {
            dailyMap.set(key, {
              date: currentDate,

              batchId: item.batchId,
              batchName: item.batchName,

              startTime: item.startTime,
              endTime: item.endTime,

              duration: item.duration,

              isWeekEndBatch: Boolean(
                batch.isWeekEndBatch
              ),

              tools: new Set(),

              sessionIds: [],
              statuses: []
            });
          }

          const day = dailyMap.get(key);

          if (item.toolId) {
            day.tools.add(item.toolId);
          }

          day.sessionIds.push(
            item._id.toString()
          );

          day.statuses.push(item.status);
        }

        currentDate = addDays(currentDate, 1);
        count++;
      }
    }

    const dailySchedule = [...dailyMap.values()]
      .map(day => ({
        ...day,

        tools: [...day.tools].map(id => ({
          _id: id,

          name:
            toolMap.get(id)?.name || "Unknown Tool",

          shortName:
            toolMap.get(id)?.shortName || ""
        }))
      }))
      .sort((a, b) => {
        return (
          a.date.localeCompare(b.date) ||
          (a.startTime || "").localeCompare(
            b.startTime || ""
          )
        );
      });

    // --------------------------------------------------
    // 8. TODAY / WEEK / MONTH SCHEDULES
    // --------------------------------------------------

    const getDays = (start, end) =>
      dailySchedule.filter(day =>
        day.date >= start &&
        day.date <= end
      );

    const todaySchedule = getDays(today, today);

    const weekSchedule = getDays(
      weekStart,
      weekEnd
    );

    const monthSchedule = getDays(
      monthStart,
      monthEnd
    );

    const getHours = days =>
      days.reduce(
        (sum, day) => sum + day.duration,
        0
      );

    // Trainer totals merge overlapping batches per date.
    const todayHours = getUniqueHours(todaySchedule);

    const weeklyHours = getUniqueHours(weekSchedule);

    const monthlyHours = getUniqueHours(monthSchedule);

    const uniqueTodayHours = todayHours;

    // Weekly workload: Monday to Sunday.
    const weeklyWorkload = buildWorkloadSummary(
      dailySchedule,
      weekStart,
      weekEnd
    );

    // Monthly workload: first to last calendar day.
    const monthlyWorkload = buildWorkloadSummary(
      dailySchedule,
      monthStart,
      monthEnd
    );

    // --------------------------------------------------
    // 9. BATCH-WISE WORKLOAD
    // --------------------------------------------------

    const batchData = batches.map(batch => {
      const batchSessions = trainerSessions.filter(
        item =>
          item.batchId === batch._id.toString()
      );

      const batchDays = dailySchedule.filter(
        day =>
          day.batchId === batch._id.toString()
      );

      const upcoming = batchSessions
        .filter(item => item.endDate >= today)
        .sort((a, b) =>
          a.startDate.localeCompare(b.startDate)
        );

      const assignedToolIds = [
        ...new Set(
          (batch.toolTrainerAssignments || [])
            .filter(
              item =>
                item.trainerId?.toString() === trainerId
            )
            .map(
              item => item.toolId.toString()
            )
        )
      ];

      return {
        _id: batch._id,

        name: batch.name,

        startingDate: batch.startingDate || null,

        startingTime: batch.startingTime || null,

        endingTime: batch.endingTime || null,

        isWeekEndBatch: Boolean(
          batch.isWeekEndBatch
        ),

        status: batch.status,

        batchType: batch.batchType || "regular",

        course:
          courseMap.get(
            batch.courseId?.toString()
          ) || null,

        tools: assignedToolIds.map(id => ({
          _id: id,

          name:
            toolMap.get(id)?.name || "Unknown Tool",

          shortName:
            toolMap.get(id)?.shortName || ""
        })),

        sessionCount: batchSessions.length,

        upcomingSessionCount: upcoming.length,

        scheduledHours: batchDays.reduce(
          (sum, day) => sum + day.duration,
          0
        ),

        todayHours: getHours(
          batchDays.filter(
            day => day.date === today
          )
        ),

        nextSession: upcoming[0] || null
      };
    });

    // --------------------------------------------------
    // 10. WORKLOAD BY TOOL
    // --------------------------------------------------

    const toolWorkload = tools.map(tool => {
      const related = trainerSessions.filter(
        item =>
          item.toolId === tool._id.toString()
      );

      const relatedDays = dailySchedule.filter(
        day =>
          day.tools.some(
            t => t._id === tool._id.toString()
          )
      );

      return {
        _id: tool._id,

        name: tool.name,

        shortName: tool.shortName || "",

        sessionCount: related.length,

        batchCount: new Set(
          related.map(item => item.batchId)
        ).size,

        scheduledHours: relatedDays.reduce(
          (sum, day) => sum + day.duration,
          0
        )
      };
    });

    // --------------------------------------------------
    // 11. STUDENTS
    // --------------------------------------------------

    const assignments = batchIds.length
      ? await db.collection("student_batch_assignments")
          .find({
            batchId: {
              $in: batchIds
            }
          })
          .toArray()
      : [];

    const studentMap = new Map();

    for (const assignment of assignments) {
      const batchId = assignment.batchId.toString();

      const batch = batchMap.get(batchId);

      if (!batch) continue;

      const assignedTools = (
        batch.toolTrainerAssignments || []
      )
        .filter(
          item =>
            item.trainerId?.toString() === trainerId
        )
        .map(
          item => item.toolId.toString()
        );

      const hasToolAssignments = (
        batch.toolTrainerAssignments || []
      ).length > 0;

      const studentTools = (
        assignment.toolIds || []
      ).map(id => id.toString());

      const belongsToTrainer = hasToolAssignments
        ? studentTools.some(id =>
            assignedTools.includes(id)
          )
        : (batch.trainers || []).some(
            id => id.toString() === trainerId
          );

      if (!belongsToTrainer) continue;

      const studentId =
        assignment.studentId?.toString();

      if (!studentId) continue;

      const key = `${studentId}_${batchId}`;

      if (!studentMap.has(key)) {
        studentMap.set(key, {
          studentId,

          batchId,

          batchName: batch.name,

          courseName:
            courseMap.get(
              batch.courseId?.toString()
            )?.name || "N/A",

          paymentStatus:
            assignment.paymentStatus || "N/A",

          totalFee: assignment.totalFee || 0,

          paidFee: assignment.paidFee || 0,

          balanceDue: assignment.balanceDue || 0,

          toolIds: studentTools.filter(id =>
            assignedTools.includes(id)
          )
        });
      }
    }

    const studentIds = [
      ...new Set(
        [...studentMap.values()].map(
          student => student.studentId
        )
      )
    ]
      .filter(ObjectId.isValid)
      .map(id => new ObjectId(id));

    const studentRecords = studentIds.length
      ? await db.collection("dm")
          .find({
            _id: {
              $in: studentIds
            }
          })
          .project({
            name: 1,
            email: 1,
            phone: 1,
            phone10: 1,
            status: 1
          })
          .toArray()
      : [];

    const dmMap = new Map(
      studentRecords.map(student => [
        student._id.toString(),
        student
      ])
    );

    const students = [...studentMap.values()].map(
      item => {
        const student = dmMap.get(item.studentId);

        return {
          ...item,

          name: student?.name || "Student",

          email: student?.email || "",

          phone:
            student?.phone10 ||
            student?.phone ||
            "",

          leadStatus: student?.status || "N/A"
        };
      }
    );

    // --------------------------------------------------
    // 12. SCHEDULE CONFLICTS
    // --------------------------------------------------

    const conflicts = [];

    for (const day of todaySchedule) {
      const dayStart = toMinutes(day.startTime);
      const dayEnd = toMinutes(day.endTime);

      if (
        dayStart === null ||
        dayEnd === null
      ) {
        continue;
      }

      const overlapping = todaySchedule.filter(
        other => {
          if (other.batchId === day.batchId) {
            return false;
          }

          const otherStart = toMinutes(
            other.startTime
          );

          const otherEnd = toMinutes(
            other.endTime
          );

          if (
            otherStart === null ||
            otherEnd === null
          ) {
            return false;
          }

          return (
            dayStart < otherEnd &&
            otherStart < dayEnd
          );
        }
      );

      if (overlapping.length) {
        const exists = conflicts.some(
          conflict =>
            conflict.batchIds.includes(day.batchId)
        );

        if (!exists) {
          const uniqueOverlapping = [
            ...new Map(
              overlapping.map(item => [
                item.batchId,
                item
              ])
            ).values()
          ];

          conflicts.push({
            date: today,

            batchIds: [
              day.batchId,
              ...uniqueOverlapping.map(
                item => item.batchId
              )
            ],

            batchNames: [
              day.batchName,
              ...uniqueOverlapping.map(
                item => item.batchName
              )
            ]
          });
        }
      }
    }

    // --------------------------------------------------
    // 13. UPCOMING SESSIONS
    // --------------------------------------------------

    const upcomingSessions = trainerSessions
      .filter(item => item.endDate >= today)
      .sort((a, b) =>
        a.startDate.localeCompare(b.startDate)
      )
      .slice(0, 10)
      .map(item => ({
        ...item,

        tool:
          toolMap.get(item.toolId) || null,

        course:
          courseMap.get(
            item.courseId?.toString()
          ) || null
      }));

    // --------------------------------------------------
    // 14. FINAL RESPONSE
    // --------------------------------------------------

    return NextResponse.json({
      success: true,

      generatedAt: new Date().toISOString(),

      timezone: TIMEZONE,

      trainer: {
        id: trainerId,

        name:
          session.user.name ||
          trainerProfile.name,

        email: session.user.email || ""
      },

      summary: {
        totalBatches: batchData.length,

        totalStudents: students.length,

        totalTools: tools.length,

        totalLearningSessions:
          learningSessions.length,

        pendingLearningSessions:
          learningSessions.filter(
            item => item.status === "started"
          ).length,

        completedLearningSessions:
          learningSessions.filter(
            item => item.status === "completed"
          ).length,

        totalCourses: new Set(
          batchData
            .map(batch =>
              batch.course?._id?.toString()
            )
            .filter(Boolean)
        ).size,

        todayHours,

        uniqueTodayHours,

        weeklyHours,

        monthlyHours,

        todayClasses: todaySchedule.length,

        weeklyClasses: weekSchedule.length,

        monthlyClasses: monthSchedule.length,

        upcomingSessions:
          trainerSessions.filter(
            item => item.endDate >= today
          ).length,

        activeBatches:
          batchData.filter(
            batch => batch.status === "active"
          ).length,

        scheduleConflicts: conflicts.length
      },

      periods: {
        today,

        weekStart,
        weekEnd,

        monthStart,
        monthEnd
      },

      // New weekly and monthly workload data.
      workload: {
        weekly: weeklyWorkload,
        monthly: monthlyWorkload
      },

      batches: batchData,

      tools,

      courses,

      students,

      // Existing batch/class schedules.
      sessions: trainerSessions,

      // Learning assignments.
      learningSessions,

      upcomingSessions,

      dailySchedule,

      todaySchedule,

      toolWorkload,

      conflicts
    });

  } catch (error) {
    console.error(
      "Trainer Dashboard API Error:",
      error
    );

    return NextResponse.json(
      {
        success: false,

        message: "Failed to load trainer dashboard",

        error:
          process.env.NODE_ENV === "development"
            ? error.message
            : undefined
      },
      { status: 500 }
    );
  }
}