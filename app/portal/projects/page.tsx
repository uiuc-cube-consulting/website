import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { ProjectWorkspace } from "@/features/10-project-workstreams/components/ProjectWorkspace";
import { UUID } from "@/features/10-project-workstreams/lib/model";
// ?project=<id> opens that project (if the member can see it); ?mine=1 starts
// with My work on. The "My work" card on the portal home links here that way.
export default async function ProjectsPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const session=await auth();
  if(!session?.user?.memberId)redirect("/portal/sign-in");
  const params=await searchParams;
  const project=typeof params.project==="string"&&UUID.test(params.project)?params.project:undefined;
  return <ProjectWorkspace initialProject={project} initialMine={params.mine==="1"}/>;
}
