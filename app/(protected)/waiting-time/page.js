
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/authOptions";
import UnAuthorised from "@/component/Unauthorised";
import LeadWaitingTimePage from "@/component/NewComp/WaitingTime";

export default async function BatchPage() {
  const session = await getServerSession(authOptions)
      if(!session){
        redirect('/login')
      }
      if(session.user.role!=='admin'){
        return <UnAuthorised />
      }

  return <LeadWaitingTimePage />;
}