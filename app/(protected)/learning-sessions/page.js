
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/authOptions";
import LearningSessions from "@/component/LearningSessions";

export const dynamic = "force-dynamic";

export default async function LearningSessionsPage() {
  const session = await getServerSession(authOptions);

  if (!session?.user) {
    redirect("/login");
  }

  const role = session.user.role;

  if (!["trainer", "admin", "trainerManager"].includes(role)) {
    redirect("/unauthorized");
  }

  return (
    <LearningSessions
      role={role}
      trainerId={session.user.trainerId || session.user.id}
    />
  );
}
