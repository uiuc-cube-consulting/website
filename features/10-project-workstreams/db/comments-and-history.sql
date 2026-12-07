-- Project board: comments and activity history on deliverables (#86).
-- Run after features/10-project-workstreams/db/archive-and-workstreams.sql
-- (this redefines project_work_mutate and keeps its archive actions). Idempotent.
--
-- project_work_comments: anyone seated on the project (or exec) can comment on
-- a deliverable. Authors delete their own; PM/SC seats delete any on their
-- project. No comments on archived deliverables or archived projects.
--
-- project_work_events: written only by project_work_mutate, in the same
-- transaction as the change it records, never by the client. Kinds:
--   created     to = title
--   status      from/to = status key
--   assignee    from/to = member id (null = unassigned)
--   due         from/to = date (null = no deadline)
--   link        from/to = deliverable URL (null = none)
--   workstream  from/to = workstream *title* (null = General); titles, so the
--               history still reads after a workstream is removed
--   details     from/to = title, when the title or success criteria changed
--   archived / restored
--
-- Both tables: RLS on, no anon/authenticated access, service role only.
begin;

create table if not exists project_work_comments (
  id         uuid primary key default gen_random_uuid(),
  item_id    uuid not null references project_work_items(id) on delete cascade,
  project_id uuid not null references projects(id) on delete cascade,
  author_id  uuid references members(id) on delete set null,
  body       text not null check (length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists project_work_comments_item on project_work_comments(item_id, created_at);
create index if not exists project_work_comments_project on project_work_comments(project_id);

create table if not exists project_work_events (
  id         bigint generated always as identity primary key,
  item_id    uuid not null references project_work_items(id) on delete cascade,
  project_id uuid not null references projects(id) on delete cascade,
  actor_id   uuid references members(id) on delete set null,
  kind       text not null check (kind in ('created','status','assignee','due','link','workstream','details','archived','restored')),
  from_value text,
  to_value   text,
  created_at timestamptz not null default now()
);
create index if not exists project_work_events_item on project_work_events(item_id, created_at);

alter table project_work_comments enable row level security;
alter table project_work_events enable row level security;
revoke all on project_work_comments, project_work_events from anon, authenticated;
grant all on project_work_comments, project_work_events to service_role;

-- Records one event, skipping changes that didn't change anything.
create or replace function project_work_log(item uuid, pid uuid, actor uuid, k text, before text, after text)
returns void language sql security invoker set search_path = public as $$
  insert into project_work_events(item_id, project_id, actor_id, kind, from_value, to_value)
  select item, pid, actor, k, before, after
  where k in ('created', 'archived', 'restored') or before is distinct from after;
$$;
revoke all on function project_work_log(uuid,uuid,uuid,text,text,text) from public, anon, authenticated;
grant execute on function project_work_log(uuid,uuid,uuid,text,text,text) to service_role;

create or replace function project_work_mutate(actor uuid,payload jsonb)
returns void language plpgsql security invoker set search_path=public as $$
declare
  actor_role text; actor_seat text; leader boolean;
  pid uuid := (payload->>'project_id')::uuid;
  op text := payload->>'action';
  task project_work_items; note project_work_comments;
  assignee uuid; stream uuid; new_id uuid;
begin
  select role into actor_role from members where id=actor for share;
  if not found then raise exception using errcode='P0001',message='Current membership required.'; end if;
  perform 1 from projects where id=pid and active for share;
  if not found then raise exception using errcode='P0001',message='Active project required.'; end if;
  select seat into actor_seat from project_members where project_id=pid and member_id=actor for share;
  if actor_role<>'exec' and actor_seat is null then raise exception using errcode='P0001',message='Project membership required.'; end if;
  leader := actor_role='exec' or coalesce(actor_seat in ('project_manager','senior_consultant'),false);

  -- Comments: anyone on the project.
  if op='comment' then
    select * into task from project_work_items where id=(payload->>'task_id')::uuid and project_id=pid for share;
    if not found then raise exception using errcode='P0001',message='Work item not found.'; end if;
    if task.archived_at is not null then raise exception using errcode='P0001',message='Restore this deliverable before commenting.'; end if;
    insert into project_work_comments(item_id,project_id,author_id,body) values(task.id,pid,actor,trim(payload->>'body'));
    return;
  end if;
  if op='delete_comment' then
    select * into note from project_work_comments where id=(payload->>'comment_id')::uuid and project_id=pid for update;
    if not found then raise exception using errcode='P0001',message='Comment not found.'; end if;
    if not leader and note.author_id is distinct from actor then raise exception using errcode='P0001',message='Only your own comments may be deleted.'; end if;
    delete from project_work_comments where id=note.id;
    return;
  end if;

  -- Workstreams.
  if op in ('create_stream','edit_stream','delete_stream') then
    if not leader then raise exception using errcode='P0001',message='A PM/SC seat on this project is required.'; end if;
    if op='create_stream' then
      insert into project_workstreams(project_id,title,description,created_by) values(pid,payload->>'title',payload->>'description',actor);
      return;
    end if;
    stream := (payload->>'stream_id')::uuid;
    perform 1 from project_workstreams where id=stream and project_id=pid for update;
    if not found then raise exception using errcode='P0001',message='Workstream not found.'; end if;
    if op='edit_stream' then
      update project_workstreams set title=payload->>'title',description=payload->>'description' where id=stream;
    else
      -- Never deletes work: the items move to General (no workstream), and say so in their history.
      insert into project_work_events(item_id,project_id,actor_id,kind,from_value,to_value)
        select i.id,pid,actor,'workstream',w.title,null from project_work_items i join project_workstreams w on w.id=i.workstream_id
        where i.workstream_id=stream and i.project_id=pid;
      update project_work_items set workstream_id=null,updated_by=actor,updated_at=clock_timestamp() where workstream_id=stream and project_id=pid;
      delete from project_workstreams where id=stream;
    end if;
    return;
  end if;

  if op not in ('create_task','edit_task','progress','archive_task','restore_task') then
    raise exception using errcode='P0001',message='Unknown action.';
  end if;
  if op<>'create_task' then
    select * into task from project_work_items where id=(payload->>'task_id')::uuid and project_id=pid for update;
    if not found then raise exception using errcode='P0001',message='Work item not found.'; end if;
    if (payload->>'expected_updated_at') is null or task.updated_at<>(payload->>'expected_updated_at')::timestamptz then
      raise exception using errcode='P0001',message='This item changed. Reload before saving.';
    end if;
  end if;

  if op in ('archive_task','restore_task') then
    if not leader then raise exception using errcode='P0001',message='A PM/SC seat on this project is required.'; end if;
    update project_work_items
      set archived_at=case when op='archive_task' then clock_timestamp() end,
          archived_by=case when op='archive_task' then actor end,
          updated_by=actor,updated_at=clock_timestamp()
      where id=task.id;
    perform project_work_log(task.id,pid,actor,case when op='archive_task' then 'archived' else 'restored' end,null,null);
    return;
  end if;
  if op<>'create_task' and task.archived_at is not null then
    raise exception using errcode='P0001',message='Restore this deliverable before changing it.';
  end if;

  if op='progress' then
    if not leader and task.assignee_id is distinct from actor then raise exception using errcode='P0001',message='Only your own task status may be updated.'; end if;
    update project_work_items set status=payload->>'status',deliverable_url=payload->>'deliverable_url',updated_by=actor,updated_at=clock_timestamp() where id=task.id;
    perform project_work_log(task.id,pid,actor,'status',task.status,payload->>'status');
    perform project_work_log(task.id,pid,actor,'link',nullif(task.deliverable_url,''),nullif(payload->>'deliverable_url',''));
    return;
  end if;
  if not leader then raise exception using errcode='P0001',message='A PM/SC seat on this project is required.'; end if;
  assignee := (payload->>'assignee_id')::uuid;
  stream := (payload->>'workstream_id')::uuid;
  if assignee is not null then
    perform 1 from project_members where project_id=pid and member_id=assignee for share;
    if not found then raise exception using errcode='P0001',message='Assignee must be on this project.'; end if;
  end if;
  if stream is not null and not exists(select 1 from project_workstreams where id=stream and project_id=pid) then
    raise exception using errcode='P0001',message='Choose a workstream from this project.';
  end if;
  if op='create_task' then
    insert into project_work_items(project_id,workstream_id,title,description,assignee_id,due_on,status,deliverable_url,created_by,updated_by)
      values(pid,stream,payload->>'title',payload->>'description',assignee,(payload->>'due_on')::date,payload->>'status',payload->>'deliverable_url',actor,actor)
      returning id into new_id;
    perform project_work_log(new_id,pid,actor,'created',null,payload->>'title');
  else
    update project_work_items set workstream_id=stream,title=payload->>'title',description=payload->>'description',assignee_id=assignee,
      due_on=(payload->>'due_on')::date,status=payload->>'status',deliverable_url=payload->>'deliverable_url',updated_by=actor,updated_at=clock_timestamp() where id=task.id;
    perform project_work_log(task.id,pid,actor,'status',task.status,payload->>'status');
    perform project_work_log(task.id,pid,actor,'assignee',task.assignee_id::text,assignee::text);
    perform project_work_log(task.id,pid,actor,'due',task.due_on::text,(payload->>'due_on')::date::text);
    perform project_work_log(task.id,pid,actor,'link',nullif(task.deliverable_url,''),nullif(payload->>'deliverable_url',''));
    perform project_work_log(task.id,pid,actor,'workstream',
      (select title from project_workstreams where id=task.workstream_id),(select title from project_workstreams where id=stream));
    -- Logged directly: a description-only edit has the same title on both sides.
    if task.title is distinct from payload->>'title' or task.description is distinct from payload->>'description' then
      insert into project_work_events(item_id,project_id,actor_id,kind,from_value,to_value) values(task.id,pid,actor,'details',task.title,payload->>'title');
    end if;
  end if;
end;
$$;
revoke all on function project_work_mutate(uuid,jsonb) from public,anon,authenticated;
grant execute on function project_work_mutate(uuid,jsonb) to service_role;
commit;
