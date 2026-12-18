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

  // Optional batch notes
  const notes =
    body.notes === undefined || body.notes === null
      ? ""
      : typeof body.notes === "string"
        ? body.notes.trim()
        : null;

  if (notes === null) {
    return { error: "Notes must be a string" };
  }

  const batchType =
    body.batchType === undefined ||
    body.batchType === null ||
    body.batchType === ""
      ? DEFAULT_BATCH_TYPE
      : String(body.batchType).trim().toLowerCase();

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

  // Validate selected tools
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

  // Trainer assignment is optional.
  const assignmentList = Array.isArray(assignments)
    ? assignments
    : [];

  const assignmentByTool = new Map();

  for (const item of assignmentList) {
    if (
      !item ||
      typeof item.toolId !== "string" ||
      !ObjectId.isValid(item.toolId) ||
      (item.trainerId !== undefined &&
        typeof item.trainerId !== "string")
    ) {
      return {
        error: "Invalid tool-trainer assignment",
      };
    }

    if (!uniqueTools.includes(item.toolId)) {
      return {
        error: "A trainer is assigned to a tool not selected for this batch",
      };
    }

    if (assignmentByTool.has(item.toolId)) {
      return {
        error: "Each tool can have only one assigned trainer",
      };
    }

    const trainerId = item.trainerId || "";

    if (trainerId && !ObjectId.isValid(trainerId)) {
      return {
        error: "A valid trainer ID is required",
      };
    }

    assignmentByTool.set(item.toolId, trainerId);
  }

  // Create an assignment record for every selected tool.
  // Empty trainerId means no trainer has been assigned yet.
  const normalizedAssignments = uniqueTools.map((toolId) => ({
    toolId,
    trainerId: assignmentByTool.get(toolId) || "",
  }));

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
    ...new Set(
      normalizedAssignments
        .map((item) => item.trainerId)
        .filter(Boolean)
    ),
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
      notes,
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

  // Validate tools
  const toolIds = batch.tools.map(
    (id) => new ObjectId(id)
  );

  const foundTools = await db.collection("tools").countDocuments({
    _id: { $in: toolIds },
  });

  if (foundTools !== toolIds.length) {
    return "One or more selected tools do not exist";
  }

  // Only validate trainers that are actually assigned.
  const assignedTrainerIds = [
    ...new Set(
      batch.toolTrainerAssignments
        .map((item) => item.trainerId)
        .filter(Boolean)
    ),
  ];

  const trainerIds = assignedTrainerIds.map(
    (id) => new ObjectId(id)
  );

  const foundTrainers = trainerIds.length
    ? await db.collection("trainers")
        .find({
          _id: { $in: trainerIds },
        })
        .toArray()
    : [];

  if (foundTrainers.length !== trainerIds.length) {
    return "One or more selected trainers do not exist";
  }

  const trainerMap = new Map(
    foundTrainers.map((trainer) => [
      String(trainer._id),
      trainer,
    ])
  );

  // Validate assigned trainers only.
  for (const assignment of batch.toolTrainerAssignments) {
    if (!assignment.trainerId) {
      continue;
    }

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

// GET /api/batches
export async function GET(request) {
  try {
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

    const { searchParams } = new URL(request.url);

    const id = searchParams.get("id");
    const status = searchParams.get("status");
    const courseId = searchParams.get("courseId");
    const batchType = searchParams.get("batchType");
    const isWeekEndParam = searchParams.get("isWeekEndBatch");

    const { collection } = await getCollection();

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

    if (batchType === "special") {
      filter.batchType = "special";
    } else if (batchType === "regular") {
      filter.batchType = { $ne: "special" };
    }

    if (isWeekEndParam === "true") {
      filter.isWeekEndBatch = true;
    } else if (isWeekEndParam === "false") {
      filter.isWeekEndBatch = { $ne: true };
    }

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

    const batches = await collection
      .aggregate([
        {
          $match: filter,
        },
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
            isWeekEndBatch: {
              $eq: ["$isWeekEndBatch", true],
            },
          },
        },
        {
          $sort: {
            createdAt: -1,
          },
        },
      ])
      .toArray();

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
        studentCount: assignments.length,
        newStudentCount,
        oldStudentCount,
        financials: isTrainer
          ? undefined
          : {
              totalFees,
              totalPaid,
              totalBalance,
            },
      };
    });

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

    // Status-only updates leave all other fields untouched.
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
      batchType:
        body.batchType ?? existing.batchType ?? DEFAULT_BATCH_TYPE,
      isWeekEndBatch:
        body.isWeekEndBatch ?? existing.isWeekEndBatch ?? false,

      // Preserve existing notes when omitted.
      // Sending an empty string clears the notes.
      notes: body.notes ?? existing.notes ?? "",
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