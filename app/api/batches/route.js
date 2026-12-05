import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";

const COLLECTION = "batches";

const VALID_STATUSES = [
  "active",
  "inactive",
  "upcoming",
  "completed",
];

// Batch type: "regular" is the default (also used for older batches without a type)
const VALID_BATCH_TYPES = ["regular", "special"];
const DEFAULT_BATCH_TYPE = "regular";

async function getCollection() {
  const client = await clientPromise;
  const db = client.db("sales");

  return {
    db,
    collection: db.collection(COLLECTION),
  };
}

function validateBatch(body) {
  const name =
    typeof body.name === "string" ? body.name.trim() : "";

  const courseId = String(body.courseId || "");
  const startingDate = body.startingDate;
  const startingTime = body.startingTime;
  const endingTime = body.endingTime;
  const status = body.status ?? "upcoming";
  const tools = body.tools;
  const assignments = body.toolTrainerAssignments;

  // Missing / empty type falls back to "regular"
  const batchType =
    body.batchType === undefined ||
    body.batchType === null ||
    body.batchType === ""
      ? DEFAULT_BATCH_TYPE
      : String(body.batchType).trim().toLowerCase();

  // Weekend batch flag. Missing / empty value falls back to false (older batches).
  let isWeekEndBatch = false;
  const rawWeekend = body.isWeekEndBatch;

  if (
    rawWeekend !== undefined &&
    rawWeekend !== null &&
    rawWeekend !== ""
  ) {
    if (typeof rawWeekend === "boolean") {
      isWeekEndBatch = rawWeekend;
    } else if (rawWeekend === "true") {
      isWeekEndBatch = true;
    } else if (rawWeekend === "false") {
      isWeekEndBatch = false;
    } else {
      return { error: "isWeekEndBatch must be true or false" };
    }
  }

  if (!name) {
    return { error: "Batch name is required" };
  }

  if (!ObjectId.isValid(courseId)) {
    return { error: "A valid course is required" };
  }

  if (
    typeof startingDate !== "string" ||
    !startingDate.trim() ||
    !/^\d{4}-\d{2}-\d{2}$/.test(startingDate) ||
    Number.isNaN(Date.parse(`${startingDate}T00:00:00`))
  ) {
    return { error: "A valid starting date is required" };
  }

  if (
    typeof startingTime !== "string" ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(startingTime)
  ) {
    return { error: "A valid starting time is required" };
  }

  if (
    typeof endingTime !== "string" ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(endingTime)
  ) {
    return { error: "A valid ending time is required" };
  }

  if (endingTime <= startingTime) {
    return {
      error: "Ending time must be later than starting time",
    };
  }

  if (
    !Array.isArray(tools) ||
    tools.length === 0 ||
    !tools.every(
      (id) => typeof id === "string" && ObjectId.isValid(id)
    )
  ) {
    return { error: "Select at least one valid tool" };
  }

  const uniqueTools = [...new Set(tools)];

  if (uniqueTools.length !== tools.length) {
    return { error: "Duplicate tools are not allowed" };
  }

  if (!Array.isArray(assignments)) {
    return { error: "Tool-trainer assignments are required" };
  }

  const normalizedAssignments = [];
  const assignedToolIds = new Set();

  for (const item of assignments) {
    if (
      !item ||
      typeof item.toolId !== "string" ||
      typeof item.trainerId !== "string" ||
      !ObjectId.isValid(item.toolId) ||
      !ObjectId.isValid(item.trainerId)
    ) {
      return {
        error: "Every assignment must have valid tool and trainer IDs",
      };
    }

    if (!uniqueTools.includes(item.toolId)) {
      return {
        error: "A trainer is assigned to a tool not selected for this batch",
      };
    }

    if (assignedToolIds.has(item.toolId)) {
      return {
        error: "Each tool can have only one assigned trainer",
      };
    }

    assignedToolIds.add(item.toolId);

    normalizedAssignments.push({
      toolId: item.toolId,
      trainerId: item.trainerId,
    });
  }

  for (const toolId of uniqueTools) {
    if (!assignedToolIds.has(toolId)) {
      return {
        error: "Assign a trainer to every selected tool",
      };
    }
  }

  if (!VALID_STATUSES.includes(status)) {
    return {
      error: "Status must be active, inactive, upcoming, or completed",
    };
  }

  if (!VALID_BATCH_TYPES.includes(batchType)) {
    return {
      error: "Batch type must be regular or special",
    };
  }

  const trainers = [
    ...new Set(normalizedAssignments.map((item) => item.trainerId)),
  ];

  return {
    data: {
      name,
      courseId,
      tools: uniqueTools,
      trainers,
      toolTrainerAssignments: normalizedAssignments,
      startingDate,
      startingTime,
      endingTime,
      status,
      batchType,
      isWeekEndBatch,
    },
  };
}

// Validate course, tools and trainers
async function validateReferences(db, batch) {
  const course = await db.collection("offeringCourses").findOne({
    _id: new ObjectId(batch.courseId),
  });

  if (!course) {
    return "Selected course does not exist";
  }

  const toolIds = batch.tools.map(
    (id) => new ObjectId(id)
  );

  const foundTools = await db.collection("tools").countDocuments({
    _id: { $in: toolIds },
  });

  if (foundTools !== toolIds.length) {
    return "One or more selected tools do not exist";
  }

  const trainerIds = batch.trainers.map(
    (id) => new ObjectId(id)
  );

  const foundTrainers = await db.collection("trainers")
    .find({
      _id: { $in: trainerIds },
    })
    .toArray();

  if (foundTrainers.length !== trainerIds.length) {
    return "One or more selected trainers do not exist";
  }

  const trainerMap = new Map(
    foundTrainers.map((trainer) => [
      String(trainer._id),
      trainer,
    ])
  );

  for (const assignment of batch.toolTrainerAssignments) {
    const trainer = trainerMap.get(assignment.trainerId);

    if (!trainer) {
      return "Assigned trainer does not exist";
    }

    if (trainer.status !== "active") {
      return `Trainer "${trainer.name}" must be active`;
    }

    const teachesTool = (trainer.tools || []).some(
      (id) => String(id) === assignment.toolId
    );

    if (!teachesTool) {
      return `Trainer "${trainer.name}" does not teach the assigned tool`;
    }
  }

  return null;
}

// Find duplicate batch names
async function findDuplicateName(
  collection,
  name,
  excludeId = null
) {
  const escapedName = name.replace(
    /[.*+?^${}()|[\]\\]/g,
    "\\$&"
  );

  const filter = {
    name: {
      $regex: `^${escapedName}$`,
      $options: "i",
    },
  };

  if (excludeId) {
    filter._id = { $ne: excludeId };
  }

  return collection.findOne(filter);
}


export async function GET(request) {
  try {
    // =========================================
    // AUTHENTICATION
    // =========================================

    const session = await getServerSession(authOptions);

    if (!session?.user) {
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 401 }
      );
    }

    const isTrainer = session.user.role === "trainer";
    const trainerId = session.user.id?.toString();

    if (isTrainer && !trainerId) {
      return NextResponse.json(
        { success: false, message: "Trainer ID not found" },
        { status: 401 }
      );
    }

    // =========================================
    // QUERY PARAMETERS
    // =========================================

    const { searchParams } = new URL(request.url);

    const id = searchParams.get("id");
    const status = searchParams.get("status");
    const courseId = searchParams.get("courseId");
    const batchType = searchParams.get("batchType");
    const isWeekEndParam = searchParams.get("isWeekEndBatch"); // "true" | "false"

    const { collection } = await getCollection();

    // =========================================
    // VALIDATION
    // =========================================

    if (id && !ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, message: "Invalid batch ID" },
        { status: 400 }
      );
    }

    if (status && !VALID_STATUSES.includes(status)) {
      return NextResponse.json(
        { success: false, message: "Invalid batch status" },
        { status: 400 }
      );
    }

    if (courseId && !ObjectId.isValid(courseId)) {
      return NextResponse.json(
        { success: false, message: "Invalid course ID" },
        { status: 400 }
      );
    }

    if (batchType && !VALID_BATCH_TYPES.includes(batchType)) {
      return NextResponse.json(
        { success: false, message: "Invalid batch type" },
        { status: 400 }
      );
    }

    if (
      isWeekEndParam !== null &&
      !["true", "false"].includes(isWeekEndParam)
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid isWeekEndBatch value" },
        { status: 400 }
      );
    }

    // =========================================
    // BUILD FILTER
    // =========================================

    const filter = {};

    if (id) {
      filter._id = new ObjectId(id);
    }

    if (status) {
      filter.status = status;
    }

    if (courseId) {
      filter.courseId = courseId;
    }

    // Trainer can only see assigned batches.
    // Supports trainer IDs stored as strings or ObjectIds.
    if (isTrainer) {
      const trainerIds = [trainerId];

      if (ObjectId.isValid(trainerId)) {
        trainerIds.push(new ObjectId(trainerId));
      }

      filter.$or = [
        {
          trainers: { $in: trainerIds },
        },
        {
          "toolTrainerAssignments.trainerId": {
            $in: trainerIds,
          },
        },
      ];
    }

    // Older batches without batchType count as regular
    if (batchType === "special") {
      filter.batchType = "special";
    } else if (batchType === "regular") {
      filter.batchType = { $ne: "special" };
    }

    // Older batches without isWeekEndBatch count as weekday batches
    if (isWeekEndParam === "true") {
      filter.isWeekEndBatch = true;
    } else if (isWeekEndParam === "false") {
      filter.isWeekEndBatch = { $ne: true };
    }

    // =========================================
    // COMMON SESSION PIPELINE
    // =========================================

    const buildSessionPipeline = (sessionStatus, sortOrder) => [
      {
        $match: {
          $expr: {
            $and: [
              {
                $eq: ["$batchId", "$$batchObjectId"],
              },
              {
                $eq: ["$status", sessionStatus],
              },
            ],
          },
        },
      },

      {
        $sort: sortOrder,
      },

      {
        $limit: 1,
      },

      // TOOL LOOKUP
      {
        $lookup: {
          from: "tools",
          let: {
            sessionToolId: "$toolId",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $eq: [
                    { $toString: "$_id" },
                    "$$sessionToolId",
                  ],
                },
              },
            },
            {
              $project: {
                _id: 1,
                name: 1,
              },
            },
          ],
          as: "toolDetails",
        },
      },

      // TRAINER LOOKUP
      {
        $lookup: {
          from: "trainers",
          let: {
            sessionToolId: "$toolId",
            assignments: "$$batchAssignments",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $in: [
                    { $toString: "$_id" },
                    {
                      $map: {
                        input: {
                          $filter: {
                            input: {
                              $ifNull: ["$$assignments", []],
                            },
                            as: "assignment",
                            cond: {
                              $eq: [
                                "$$assignment.toolId",
                                "$$sessionToolId",
                              ],
                            },
                          },
                        },
                        as: "assignment",
                        in: {
                          $toString: "$$assignment.trainerId",
                        },
                      },
                    },
                  ],
                },
              },
            },
            {
              $limit: 1,
            },
            {
              $project: {
                _id: 1,
                name: 1,
              },
            },
          ],
          as: "trainerDetails",
        },
      },

      // FORMAT SESSION
      {
        $project: {
          _id: 1,
          batchId: 1,
          date: 1,

          endDate: {
            $ifNull: ["$endDate", "$date"],
          },

          time: 1,
          toolId: 1,
          status: 1,
          notes: 1,
          completedAt: 1,

          toolName: {
            $ifNull: [
              { $arrayElemAt: ["$toolDetails.name", 0] },
              "N/A",
            ],
          },

          trainerName: {
            $ifNull: [
              { $arrayElemAt: ["$trainerDetails.name", 0] },
              "N/A",
            ],
          },

          trainerId: {
            $ifNull: [
              { $arrayElemAt: ["$trainerDetails._id", 0] },
              null,
            ],
          },
        },
      },
    ];

    // =========================================
    // FETCH BATCHES
    // =========================================

    const batches = await collection
      .aggregate([
        {
          $match: filter,
        },

        // =========================================
        // STUDENT ASSIGNMENTS + FINANCIAL SUMMARY
        // =========================================

        {
          $lookup: {
            from: "student_batch_assignments",
            let: {
              batchObjectId: "$_id",
            },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $eq: ["$batchId", "$$batchObjectId"],
                  },
                },
              },
              {
                $project: {
                  isOldStudent: 1,
                  totalFee: 1,
                  paidFee: 1,
                  legacyPaidFee: 1,
                  payments: 1,
                },
              },
            ],
            as: "batchStudentAssignments",
          },
        },

        // =========================================
        // UPCOMING SESSION
        // =========================================

        {
          $lookup: {
            from: "sessions",
            let: {
              batchObjectId: "$_id",
              batchAssignments: {
                $ifNull: ["$toolTrainerAssignments", []],
              },
            },
            pipeline: buildSessionPipeline("upcoming", {
              date: 1,
              time: 1,
            }),
            as: "upcomingSessions",
          },
        },

        // =========================================
        // ONGOING SESSION
        // =========================================

        {
          $lookup: {
            from: "sessions",
            let: {
              batchObjectId: "$_id",
              batchAssignments: {
                $ifNull: ["$toolTrainerAssignments", []],
              },
            },
            pipeline: buildSessionPipeline("ongoing", {
              date: -1,
              time: -1,
            }),
            as: "ongoingSessions",
          },
        },

        // =========================================
        // COMPLETED SESSION
        // =========================================

        {
          $lookup: {
            from: "sessions",
            let: {
              batchObjectId: "$_id",
              batchAssignments: {
                $ifNull: ["$toolTrainerAssignments", []],
              },
            },
            pipeline: buildSessionPipeline("completed", {
              completedAt: -1,
              date: -1,
              time: -1,
            }),
            as: "completedSessions",
          },
        },

        // =========================================
        // ADD SESSION DATA + DEFAULT BATCH TYPE
        // + DEFAULT WEEKEND FLAG
        // =========================================

        {
          $addFields: {
            latestUpcomingSession: {
              $ifNull: [
                { $arrayElemAt: ["$upcomingSessions", 0] },
                null,
              ],
            },

            latestOngoingSession: {
              $ifNull: [
                { $arrayElemAt: ["$ongoingSessions", 0] },
                null,
              ],
            },

            latestCompletedSession: {
              $ifNull: [
                { $arrayElemAt: ["$completedSessions", 0] },
                null,
              ],
            },

            batchType: {
              $cond: [
                { $eq: ["$batchType", "special"] },
                "special",
                DEFAULT_BATCH_TYPE,
              ],
            },

            // Always return a real boolean, even for older documents
            isWeekEndBatch: {
              $eq: ["$isWeekEndBatch", true],
            },
          },
        },

        // =========================================
        // SORT BATCHES
        // =========================================

        {
          $sort: {
            createdAt: -1,
          },
        },
      ])
      .toArray();

    // =========================================
    // CALCULATE STUDENT + FINANCIAL SUMMARY
    // Same payment logic as Batch Details API
    // =========================================

    const enrichedBatches = batches.map((batch) => {
      const assignments = batch.batchStudentAssignments || [];

      let totalFees = 0;
      let totalPaid = 0;
      let totalBalance = 0;

      let oldStudentCount = 0;
      let newStudentCount = 0;

      for (const assignment of assignments) {
        const payments = Array.isArray(assignment.payments)
          ? assignment.payments
          : [];

        const legacyPaid =
          Number(
            assignment.legacyPaidFee ??
              (assignment.payments ? 0 : assignment.paidFee)
          ) || 0;

        const paymentTotal = payments.reduce(
          (sum, payment) =>
            sum + (Number(payment.amount) || 0),
          0
        );

        const totalFee = Number(assignment.totalFee) || 0;
        const paidFee = legacyPaid + paymentTotal;

        const balanceDue = Math.max(totalFee - paidFee, 0);

        totalFees += totalFee;
        totalPaid += paidFee;
        totalBalance += balanceDue;

        if (assignment.isOldStudent === true) {
          oldStudentCount++;
        } else {
          newStudentCount++;
        }
      }

      const {
        batchStudentAssignments,
        ...batchData
      } = batch;

      return {
        ...batchData,

        // Student counts
        studentCount: assignments.length,
        newStudentCount,
        oldStudentCount,

        // Financial summary
        financials: isTrainer
          ? undefined
          : {
              totalFees,
              totalPaid,
              totalBalance,
            },
      };
    });

    // =========================================
    // SINGLE BATCH RESPONSE
    // =========================================

    if (id) {
      if (!enrichedBatches.length) {
        return NextResponse.json(
          {
            success: false,
            message: "Batch not found",
          },
          { status: 404 }
        );
      }

      return NextResponse.json({
        success: true,
        data: enrichedBatches[0],
      });
    }

    // =========================================
    // ALL BATCHES RESPONSE
    // =========================================

    return NextResponse.json({
      success: true,
      count: enrichedBatches.length,
      data: enrichedBatches,
    });

  } catch (error) {
    console.error("Get batches error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to fetch batches",
        error:
          process.env.NODE_ENV === "development"
            ? error.message
            : undefined,
      },
      { status: 500 }
    );
  }
}


// POST /api/batches

export async function POST(request) {
  try {
    const body = await request.json();
    const validation = validateBatch(body);

    if (validation.error) {
      return NextResponse.json(
        {
          success: false,
          message: validation.error,
        },
        { status: 400 }
      );
    }

    const { db, collection } = await getCollection();
    const batchData = validation.data;

    const referenceError = await validateReferences(
      db,
      batchData
    );

    if (referenceError) {
      return NextResponse.json(
        {
          success: false,
          message: referenceError,
        },
        { status: 400 }
      );
    }

    const duplicate = await findDuplicateName(
      collection,
      batchData.name
    );

    if (duplicate) {
      return NextResponse.json(
        {
          success: false,
          message: "A batch with this name already exists",
        },
        { status: 409 }
      );
    }

    const now = new Date();

    // batchData already includes the validated batchType and isWeekEndBatch
    const batch = {
      ...batchData,
      studentIds: [],
      createdAt: now,
      updatedAt: now,
    };

    const result = await collection.insertOne(batch);

    return NextResponse.json(
      {
        success: true,
        message: "Batch created successfully",
        data: {
          _id: result.insertedId,
          ...batch,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create batch error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to create batch",
      },
      { status: 500 }
    );
  }
}

// PATCH /api/batches?id=BATCH_ID

export async function PATCH(request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id || !ObjectId.isValid(id)) {
      return NextResponse.json(
        {
          success: false,
          message: "A valid batch ID is required",
        },
        { status: 400 }
      );
    }

    const { db, collection } = await getCollection();
    const objectId = new ObjectId(id);

    const existing = await collection.findOne({
      _id: objectId,
    });

    if (!existing) {
      return NextResponse.json(
        {
          success: false,
          message: "Batch not found",
        },
        { status: 404 }
      );
    }

    const body = await request.json();

    // Status-only updates (batch type and weekend flag are left untouched)
    const suppliedKeys = Object.keys(body);
    const statusOnly =
      suppliedKeys.length === 1 &&
      suppliedKeys[0] === "status";

    if (statusOnly) {
      if (!VALID_STATUSES.includes(body.status)) {
        return NextResponse.json(
          {
            success: false,
            message: "Invalid batch status",
          },
          { status: 400 }
        );
      }

      await collection.updateOne(
        { _id: objectId },
        {
          $set: {
            status: body.status,
            updatedAt: new Date(),
          },
        }
      );

      const updatedBatch = await collection.findOne({
        _id: objectId,
      });

      return NextResponse.json({
        success: true,
        message: "Batch status updated successfully",
        data: updatedBatch,
      });
    }

    // Merge existing data with incoming data
    const mergedBody = {
      ...existing,
      ...body,
      name: body.name ?? existing.name,
      courseId: body.courseId ?? existing.courseId,
      startingDate: body.startingDate ?? existing.startingDate,
      startingTime: body.startingTime ?? existing.startingTime,
      endingTime: body.endingTime ?? existing.endingTime,
      tools: body.tools ?? existing.tools,
      toolTrainerAssignments:
        body.toolTrainerAssignments ??
        existing.toolTrainerAssignments,
      status: body.status ?? existing.status,
      // Keep the saved type if none is sent; old batches default to "regular"
      batchType:
        body.batchType ?? existing.batchType ?? DEFAULT_BATCH_TYPE,
      // Keep the saved flag if none is sent; old batches default to false
      isWeekEndBatch:
        body.isWeekEndBatch ?? existing.isWeekEndBatch ?? false,
    };

    const validation = validateBatch(mergedBody);

    if (validation.error) {
      return NextResponse.json(
        {
          success: false,
          message: validation.error,
        },
        { status: 400 }
      );
    }

    const batchData = validation.data;

    const referenceError = await validateReferences(
      db,
      batchData
    );

    if (referenceError) {
      return NextResponse.json(
        {
          success: false,
          message: referenceError,
        },
        { status: 400 }
      );
    }

    const duplicate = await findDuplicateName(
      collection,
      batchData.name,
      objectId
    );

    if (duplicate) {
      return NextResponse.json(
        {
          success: false,
          message: "A batch with this name already exists",
        },
        { status: 409 }
      );
    }

    await collection.updateOne(
      { _id: objectId },
      {
        $set: {
          ...batchData,
          updatedAt: new Date(),
        },
      }
    );

    const updatedBatch = await collection.findOne({
      _id: objectId,
    });

    return NextResponse.json({
      success: true,
      message: "Batch updated successfully",
      data: updatedBatch,
    });
  } catch (error) {
    console.error("Update batch error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to update batch",
      },
      { status: 500 }
    );
  }
}

// DELETE /api/batches?id=BATCH_ID

export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id || !ObjectId.isValid(id)) {
      return NextResponse.json(
        {
          success: false,
          message: "A valid batch ID is required",
        },
        { status: 400 }
      );
    }

    const { collection } = await getCollection();

    const result = await collection.deleteOne({
      _id: new ObjectId(id),
    });

    if (!result.deletedCount) {
      return NextResponse.json(
        {
          success: false,
          message: "Batch not found",
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Batch deleted successfully",
    });
  } catch (error) {
    console.error("Delete batch error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to delete batch",
      },
      { status: 500 }
    );
  }
}