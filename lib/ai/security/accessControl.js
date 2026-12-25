
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";


function toObjectId(id) {
  if (!id || !ObjectId.isValid(String(id))) {
    return null;
  }

  return new ObjectId(String(id));
}


function isAdmin(user) {
  return String(user?.role || "").toLowerCase() === "admin";
}

export function getLeadAccessFilter(user) {
  if (!user?.id || !user?.role) {
    throw new Error("Authenticated AI user is required");
  }

  if (isAdmin(user)) {
    return {};
  }

  const role = String(user.role).toLowerCase();

  if (role === "counsellor") {
    const userObjectId = toObjectId(user.id);

    if (!userObjectId) {
      throw new Error("Invalid counsellor ID");
    }

    return {
      "assignedTo._id": userObjectId,
    };
  }

  throw new Error(
    `Lead access is not configured for role: ${role}`
  );
}


export async function canAccessLead(user, leadId) {
  if (!user?.id || !user?.role || !leadId) {
    return false;
  }

  const leadObjectId = toObjectId(leadId);

  if (!leadObjectId) {
    return false;
  }

  try {
    const client = await clientPromise;
    const db = client.db("sales");

    const filter = {
      _id: leadObjectId,
      ...getLeadAccessFilter(user),
    };

    const lead = await db.collection("dm").findOne(
      filter,
      {
        projection: {
          _id: 1,
        },
      }
    );

    return Boolean(lead);
  } catch (error) {
    console.error("AI LEAD ACCESS CHECK ERROR:", error);
    return false;
  }
}

export async function canAccessBatch(user, batchId) {
  if (!user?.id || !user?.role || !batchId) {
    return false;
  }

  const batchObjectId = toObjectId(batchId);

  if (!batchObjectId) {
    return false;
  }

  if (isAdmin(user)) {
    return true;
  }

  const role = String(user.role).toLowerCase();

  if (role !== "trainer") {
    return false;
  }

  const trainerId = toObjectId(user.trainerId || user.id);

  if (!trainerId) {
    return false;
  }

  try {
    const client = await clientPromise;
    const db = client.db("sales");

    const batch = await db.collection("batches").findOne(
      {
        _id: batchObjectId,
        "toolTrainerAssignments.trainerId": {
          $in: [trainerId, trainerId.toString()],
        },
      },
      {
        projection: {
          _id: 1,
        },
      }
    );

    return Boolean(batch);
  } catch (error) {
    console.error("AI BATCH ACCESS CHECK ERROR:", error);
    return false;
  }
}



export async function canAccessStudent(user, studentId, batchId) {
  if (!user?.id || !user?.role || !studentId) {
    return false;
  }

  const studentObjectId = toObjectId(studentId);

  if (!studentObjectId) {
    return false;
  }

  if (isAdmin(user)) {
    return true;
  }

  const role = String(user.role).toLowerCase();

  if (role !== "trainer" || !batchId) {
    return false;
  }

  const batchObjectId = toObjectId(batchId);

  if (!batchObjectId) {
    return false;
  }

  try {
    const client = await clientPromise;
    const db = client.db("sales");

    const assignment = await db
      .collection("student_batch_assignments")
      .findOne(
        {
          studentId: studentObjectId,
          batchId: batchObjectId,
        },
        {
          projection: {
            _id: 1,
          },
        }
      );

    if (!assignment) {
      return false;
    }

    return await canAccessBatch(user, batchId);
  } catch (error) {
    console.error("AI STUDENT ACCESS CHECK ERROR:", error);
    return false;
  }
}
