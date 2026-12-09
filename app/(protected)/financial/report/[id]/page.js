import BatchManager from "@/component/BatchManager";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/authOptions";
import CounsellorAchievementPage from "@/component/Report";


export default async function CoursesPage({params}) {
    const {id} =  await params
  const session = await getServerSession(authOptions)
    if(!session){
      redirect('/login')
    }
  return (
    <div className="p-6">
      <CounsellorAchievementPage id={id} session={session} />
    </div>
  );
}