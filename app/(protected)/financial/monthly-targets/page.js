
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/authOptions";
import MonthlyTargetsPage from "@/component/NewComp/MonthTarget";
import UnAuthorised from "@/component/Unauthorised";


export default async function CoursesPage({params}) {
  const session = await getServerSession(authOptions)
    if(session.user.role !=='admin'){
      return <UnAuthorised />
    }
  return (
    <div className="p-6">
        <MonthlyTargetsPage session={session} />
    </div>
  );
}