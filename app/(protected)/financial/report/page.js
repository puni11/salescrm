
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/authOptions";
import CounsellorAchievementPage from "@/component/Report";
import AdminAchievementPage from "@/component/NewComp/FinanceReport";


export default async function CoursesPage({params}) {
  const session = await getServerSession(authOptions)
    if(!session){
      redirect('/login')
    }
  return (
    <div className="p-6">
        <AdminAchievementPage session={session} />
    </div>
  );
}