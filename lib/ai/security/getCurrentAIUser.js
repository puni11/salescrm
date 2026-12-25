
import { getServerSession } from "next-auth";
import { ObjectId } from "mongodb";
import { authOptions } from "@/lib/authOptions";
import clientPromise from "@/lib/mongodb";

export async function getCurrentAIUser() {
  try {
    // 1. Read the authenticated NextAuth session.
    const session = await getServerSession(authOptions);

    if (!session?.user?.id || !session?.user?.role) {
      return null;
    }

    const userId = String(session.user.id);
    const sessionRole = String(session.user.role).toLowerCase();

    // 2. Validate the MongoDB connection.
    if (!clientPromise) {
      throw new Error("MongoDB connection is not configured");
    }

    const client = await clientPromise;

    if (!client) {
      throw new Error("MongoDB client is unavailable");
    }

    // 3. Trainer accounts are stored in sales.trainers.
    if (sessionRole === "trainer") {
      const trainerId = String(session.user.trainerId || userId);

      if (!ObjectId.isValid(trainerId)) {
        return null;
      }

      const db = client.db("sales");

      const trainer = await db.collection("trainers").findOne(
        {
          _id: new ObjectId(trainerId),
        },
        {
          projection: {
            name: 1,
            username: 1,
            role: 1,
            status: 1,
          },
        }
      );

      if (!trainer || trainer.status !== "active") {
        return null;
      }

      return {
        id: trainer._id.toString(),
        name: trainer.name || "Trainer",
        username: trainer.username || null,
        role: "trainer",
        trainerId: trainer._id.toString(),
        sessionId: session.sessionId || null,
      };
    }

    // 4. Admin, counsellor and other staff accounts
    // are stored in internal.users.
    if (!ObjectId.isValid(userId)) {
      return null;
    }

    const db = client.db("internal");

    const user = await db.collection("users").findOne(
      {
        _id: new ObjectId(userId),
      },
      {
        projection: {
          name: 1,
          email: 1,
          role: 1,
          isBlocked: 1,
        },
      }
    );

    if (!user || user.isBlocked === true) {
      return null;
    }

    if (!user.role) {
      return null;
    }

    // 5. Return the database role, not a role supplied by the model.
    return {
      id: user._id.toString(),
      name: user.name || "",
      email: user.email || null,
      role: String(user.role).toLowerCase(),
      trainerId: null,
      sessionId: session.sessionId || null,
    };
  } catch (error) {
    console.error("AI USER AUTHENTICATION ERROR:", error);

    // Fail closed: never allow AI operations when identity
    // cannot be verified.
    return null;
  }
}
