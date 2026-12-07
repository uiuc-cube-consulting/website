import { canManage, describeEvent, parseAction, overdue, timeAgo, type WorkItem } from "@/features/10-project-workstreams/lib/model";
const ID="10000000-0000-4000-8000-000000000001";
const task={action:"create_task",project_id:ID,workstream_id:null,assignee_id:null,title:"Research brief",description:"Five supported findings",due_on:"2026-11-15",status:"todo",deliverable_url:""};
it("uses project seats, not a global PM/SC title, for assignment authority",()=>{
  expect(canManage("project_manager",null)).toBe(false);
  expect(canManage("senior_consultant","consultant")).toBe(false);
  expect(canManage("returning_member","senior_consultant")).toBe(true);
  expect(canManage("member","project_manager")).toBe(true);
  expect(canManage("exec",null)).toBe(true);
});
it("accepts explicit, optional assignment/deadline/workstream fields",()=>{
  expect(parseAction(task)).toEqual(task);
  expect(parseAction({...task,due_on:null})).toMatchObject({due_on:null});
});
it.each(["2026-02-30","not a date","2026-1-2","2026-11-15T00:00:00Z"])("rejects invalid calendar deadline %s",(due_on)=>{
  expect(()=>parseAction({...task,due_on})).toThrow();
});
it.each(["javascript:alert(1)","data:text/html,hi","https://user:password@example.com"])("rejects unsafe deliverable link %s",(deliverable_url)=>{
  expect(()=>parseAction({...task,deliverable_url})).toThrow();
});
it("strips identity and assignment fields from progress-only requests",()=>{
  const result=parseAction({...task,action:"progress",task_id:ID,expected_updated_at:"2026-10-30T00:00:00.123456+00:00",actor:"spoof",assignee_id:ID,title:"spoof"});
  expect(result).not.toHaveProperty("actor");
  expect(result).not.toHaveProperty("assignee_id");
  expect(result).not.toHaveProperty("title");
  expect(result).toHaveProperty("expected_updated_at","2026-10-30T00:00:00.123456+00:00");
});
it("requires a revision for edits and limits workstream/task text",()=>{
  expect(()=>parseAction({...task,action:"edit_task",task_id:ID})).toThrow();
  expect(()=>parseAction({...task,title:""})).toThrow();
  expect(()=>parseAction({...task,description:"x".repeat(2001)})).toThrow();
  expect(()=>parseAction({action:"create_stream",project_id:ID,title:"x".repeat(121),description:""})).toThrow();
  expect(()=>parseAction({...task,status:"magic"})).toThrow();
  expect(()=>parseAction({...task,assignee_id:"not-a-member-id"})).toThrow();
});
it("marks overdue by calendar date, never marks a completed task late",()=>{
  expect(overdue({...task,status:"todo",due_on:"2026-10-29"} as unknown as WorkItem,"2026-10-30")).toBe(true);
  expect(overdue({...task,status:"todo",due_on:"2026-10-30"} as unknown as WorkItem,"2026-10-30")).toBe(false);
  expect(overdue({...task,status:"done",due_on:"2026-10-29"} as unknown as WorkItem,"2026-10-30")).toBe(false);
});
describe("archive and workstream actions",()=>{
  const REV="2026-10-30T00:00:00.123456+00:00";
  it("parses archive and restore with a revision, and nothing else",()=>{
    expect(parseAction({action:"archive_task",project_id:ID,task_id:ID,expected_updated_at:REV,title:"spoof",actor:"spoof"}))
      .toEqual({action:"archive_task",project_id:ID,task_id:ID,expected_updated_at:REV});
    expect(parseAction({action:"restore_task",project_id:ID,task_id:ID,expected_updated_at:REV}).action).toBe("restore_task");
    expect(()=>parseAction({action:"archive_task",project_id:ID,task_id:ID})).toThrow();
    expect(()=>parseAction({action:"archive_task",project_id:ID,task_id:"nope",expected_updated_at:REV})).toThrow();
  });
  it("parses workstream edits and removals",()=>{
    expect(parseAction({action:"edit_stream",project_id:ID,stream_id:ID,title:" Discovery ",description:"Interviews"}))
      .toEqual({action:"edit_stream",project_id:ID,stream_id:ID,title:"Discovery",description:"Interviews"});
    expect(parseAction({action:"delete_stream",project_id:ID,stream_id:ID})).toEqual({action:"delete_stream",project_id:ID,stream_id:ID});
    expect(()=>parseAction({action:"edit_stream",project_id:ID,stream_id:ID,title:"",description:""})).toThrow();
    expect(()=>parseAction({action:"edit_stream",project_id:ID,stream_id:ID,title:"x".repeat(121),description:""})).toThrow();
    expect(()=>parseAction({action:"delete_stream",project_id:ID})).toThrow();
  });
});
describe("comments and history",()=>{
  it("parses comments, trimming and limiting the body, and nothing else",()=>{
    expect(parseAction({action:"comment",project_id:ID,task_id:ID,body:"  Needs a second source  ",actor:"spoof"}))
      .toEqual({action:"comment",project_id:ID,task_id:ID,body:"Needs a second source"});
    expect(()=>parseAction({action:"comment",project_id:ID,task_id:ID,body:"   "})).toThrow();
    expect(()=>parseAction({action:"comment",project_id:ID,task_id:ID,body:"x".repeat(2001)})).toThrow();
    expect(parseAction({action:"delete_comment",project_id:ID,comment_id:ID})).toEqual({action:"delete_comment",project_id:ID,comment_id:ID});
    expect(()=>parseAction({action:"delete_comment",project_id:ID,comment_id:"nope"})).toThrow();
  });
  it("describes every event kind",()=>{
    const names=(id:string)=>id===ID?"Alex":undefined;
    const d=(kind:string,from_value:string|null,to_value:string|null)=>describeEvent({kind,from_value,to_value} as Parameters<typeof describeEvent>[0],names);
    expect(d("created",null,"Brief")).toBe("created this deliverable");
    expect(d("status","todo","in_review")).toBe("moved this to In review");
    expect(d("assignee",null,ID)).toBe("assigned this to Alex");
    expect(d("assignee",ID,"someone-gone")).toBe("assigned this to a former team member");
    expect(d("assignee",ID,null)).toBe("unassigned Alex");
    expect(d("due",null,"2026-11-15")).toBe("set the deadline to Nov 15");
    expect(d("due","2026-11-15","2026-11-20")).toBe("moved the deadline from Nov 15 to Nov 20");
    expect(d("due","2026-11-15",null)).toBe("removed the deadline");
    expect(d("link",null,"https://x")).toBe("added a deliverable link");
    expect(d("link","https://x",null)).toBe("removed the deliverable link");
    expect(d("workstream","Research",null)).toBe("moved this out of Research to General");
    expect(d("workstream",null,"Research")).toBe("moved this to the Research workstream");
    expect(d("details","Old","New")).toBe("renamed this from “Old”");
    expect(d("details","Same","Same")).toBe("edited the success criteria");
    expect(d("archived",null,null)).toBe("archived this deliverable");
  });
  it("says how long ago",()=>{
    const now=new Date("2026-11-10T12:00:00Z");
    expect(timeAgo("2026-11-10T11:59:30Z",now)).toBe("just now");
    expect(timeAgo("2026-11-10T11:55:00Z",now)).toBe("5m ago");
    expect(timeAgo("2026-11-10T10:00:00Z",now)).toBe("2h ago");
    expect(timeAgo("2026-11-07T12:00:00Z",now)).toBe("3d ago");
    expect(timeAgo("2026-10-01T12:00:00Z",now)).toBe("Oct 1, 2026");
  });
});
