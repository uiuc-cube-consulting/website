import { createServerClient } from "@/lib/supabase/server";
import { WorkError, canManage, type Project, type Board, type Action, type Teammate, type Workstream, type WorkItem, type MyWorkItem, type Status, type Discussion, type Comment, type WorkEvent } from "./model";
export type Actor = { id: string; role: string };
export const TASK_COLUMNS="id,project_id,workstream_id,title,description,assignee_id,due_on,status,deliverable_url,updated_at";
export const UNDEFINED_COLUMN="42703";
/** Tables (PGRST205/42P01) and functions this feature adds; missing means the migration hasn't run. */
const MISSING=["PGRST205","PGRST202","42P01","42883"];
export function db() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new WorkError("Project workspaces are not configured yet.",503);
  return createServerClient();
}
export function check(error: { code?: string } | null) {
  if (!error) return;
  if (["PGRST205","PGRST202","42P01","42883"].includes(error.code??"")) throw new WorkError("Exec must apply the workstream migration to enable this workspace.",503);
  if (error.code==="P0001" || error.code==="23505") throw new WorkError("This change conflicts with the latest project, task or roster. Reload and check your access, assignee and workstream.",409);
  throw new WorkError("Could not load or save project work. Please try again.",503);
}
export async function liveActor(id: string): Promise<Actor|null> {
  const {data,error}=await db().from("members").select("id,role").eq("id",id).maybeSingle();
  check(error); return data;
}
/** Projects running now. Past semesters' projects (`active` false) stay in the database but off the page. */
export async function listProjects(actor: Actor): Promise<Project[]> {
  const client=db();
  let ids:string[]|null=null;
  if(actor.role!=="exec"){
    const seats=await client.from("project_members").select("project_id").eq("member_id",actor.id);
    check(seats.error);
    ids=(seats.data??[]).map((s)=>s.project_id);
    if(!ids.length)return [];
  }
  let query=client.from("projects").select("id,name,client,cohort,active").eq("active",true).order("cohort",{ascending:false}).order("name");
  if(ids)query=query.in("id",ids);
  const result=await query;check(result.error);return (result.data??[]) as Project[];
}
export async function loadBoard(actor: Actor, projectId: string): Promise<Board> {
  // Scope before reading any work/roster records, including for direct API URLs.
  const project=(await listProjects(actor)).find((p)=>p.id===projectId);
  if(!project)throw new WorkError("Project not found.",404);
  const client=db();
  const readTasks=(columns:string)=>client.from("project_work_items").select(columns).eq("project_id",projectId).order("due_on",{nullsFirst:false}).order("created_at");
  const [team,streams,withArchive]=await Promise.all([
    client.from("project_members").select("member_id,seat,members(full_name)").eq("project_id",projectId),
    client.from("project_workstreams").select("id,project_id,title,description").eq("project_id",projectId).order("created_at"),
    readTasks(`${TASK_COLUMNS},archived_at`),
  ]);
  // archived_at arrives with db/archive-and-workstreams.sql, which is run by
  // hand. Until then, read without it (42703 = undefined column) so the board
  // still loads and only the archive controls are hidden.
  const archive_available=withArchive.error?.code!==UNDEFINED_COLUMN;
  const tasks=archive_available?withArchive:await readTasks(TASK_COLUMNS);
  [team.error,streams.error,tasks.error].forEach(check);
  // Comment counts for the cards. The table arrives with comments-and-history.sql.
  const comments=await client.from("project_work_comments").select("item_id").eq("project_id",projectId);
  const discussion_available=!(comments.error&&MISSING.includes(comments.error.code??""));
  if(discussion_available)check(comments.error);
  const comment_counts:Record<string,number>={};
  for(const c of comments.data??[])comment_counts[c.item_id as string]=(comment_counts[c.item_id as string]??0)+1;
  const members=(team.data??[]).map((m)=>({
    member_id:m.member_id,seat:m.seat,
    full_name:(m.members as unknown as {full_name:string|null}|null)?.full_name??"CUBE member",
  })) as Teammate[];
  return {project,member_id:actor.id,can_manage:project.active&&canManage(actor.role,members.find((m)=>m.member_id===actor.id)?.seat??null),
    members,workstreams:(streams.data??[]) as Workstream[],tasks:(tasks.data??[]) as unknown as WorkItem[],archive_available,comment_counts,discussion_available};
}
export async function mutateWork(actor: Actor, action: Action) {
  const {error}=await db().rpc("project_work_mutate",{actor:actor.id,payload:action});check(error);
}


/**
 * Open deliverables assigned to `actor` on active projects where they hold a
 * seat right now. Done and archived items are left out. Returns null when the
 * feature-10 tables don't exist yet, so the portal home can hide the card
 * rather than show an error.
 *
 * Scoped to the actor's own seats and own assignments: never another
 * member's items, and never a project they've since left.
 */
export async function listMyWork(actor: Actor): Promise<MyWorkItem[]|null> {
  const client=db();
  const seats=await client.from("project_members").select("project_id").eq("member_id",actor.id);
  check(seats.error);
  const seated=(seats.data??[]).map((s)=>s.project_id as string);
  if(!seated.length)return [];
  const projects=await client.from("projects").select("id,name").in("id",seated).eq("active",true);
  check(projects.error);
  const names=new Map((projects.data??[]).map((p)=>[p.id as string,p.name as string]));
  if(!names.size)return [];
  const read=(columns:string,archive:boolean)=>{
    let q=client.from("project_work_items").select(columns).eq("assignee_id",actor.id).in("project_id",[...names.keys()]).neq("status","done");
    if(archive)q=q.is("archived_at",null);
    return q;
  };
  let items=await read(`id,title,status,due_on,project_id,workstream_id`,true);
  // Before db/archive-and-workstreams.sql there is no archived_at column, and so nothing archived.
  if(items.error?.code===UNDEFINED_COLUMN)items=await read(`id,title,status,due_on,project_id,workstream_id`,false);
  if(items.error&&MISSING.includes(items.error.code??""))return null;
  check(items.error);
  const rows=(items.data??[]) as unknown as {id:string;title:string;status:Status;due_on:string|null;project_id:string;workstream_id:string|null}[];
  const streamIds=[...new Set(rows.map((r)=>r.workstream_id).filter((id):id is string=>Boolean(id)))];
  const streams=new Map<string,string>();
  if(streamIds.length){
    const result=await client.from("project_workstreams").select("id,title").in("id",streamIds);
    check(result.error);
    for(const w of result.data??[])streams.set(w.id as string,w.title as string);
  }
  return rows.map((r)=>({id:r.id,title:r.title,status:r.status,due_on:r.due_on,project_id:r.project_id,
    project_name:names.get(r.project_id)??"Project",workstream:r.workstream_id?streams.get(r.workstream_id)??null:null}));
}

/**
 * Comments and history for one deliverable. Scoped like loadBoard: the
 * project must be one the actor can see, and the item must belong to it.
 */
export async function loadDiscussion(actor: Actor, projectId: string, taskId: string): Promise<Discussion> {
  const project=(await listProjects(actor)).find((p)=>p.id===projectId);
  if(!project)throw new WorkError("Project not found.",404);
  const client=db();
  const item=await client.from("project_work_items").select("id").eq("id",taskId).eq("project_id",projectId).maybeSingle();
  check(item.error);
  if(!item.data)throw new WorkError("Work item not found.",404);
  const [comments,events]=await Promise.all([
    client.from("project_work_comments").select("id,author_id,body,created_at,members(full_name)").eq("item_id",taskId).eq("project_id",projectId).order("created_at"),
    client.from("project_work_events").select("id,actor_id,kind,from_value,to_value,created_at,members(full_name)").eq("item_id",taskId).eq("project_id",projectId).order("created_at"),
  ]);
  [comments.error,events.error].forEach(check);
  const nameOf=(m:unknown)=>(m as {full_name:string|null}|null)?.full_name??"Former team member";
  return {
    comments:(comments.data??[]).map(({members,...c})=>({...c,author_name:nameOf(members)})) as Comment[],
    events:(events.data??[]).map(({members,...e})=>({...e,actor_name:nameOf(members)})) as WorkEvent[],
  };
}
