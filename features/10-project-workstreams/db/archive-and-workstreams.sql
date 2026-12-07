-- Project board: archive deliverables, edit and remove workstreams (#84).
-- Run after features/10-project-workstreams/db/schema.sql. Idempotent.
--
-- Adds `archived_at` to deliverables (archived rows are kept, never deleted)
-- and four actions to project_work_mutate, all PM/SC (or exec) only and
-- seat-checked live like the existing ones:
--   archive_task / restore_task   hide or bring back a deliverable
--   edit_stream                   rename a workstream or change its goal
--   delete_stream                 remove a workstream; its items move to General
-- An archived deliverable can't be edited or progressed until it is restored.
--
-- The app reads `archived_at` with a fallback, so deploying the code before
-- running this file only hides the archive controls.
begin;

alter table project_work_items add column if not exists archived_at timestamptz;
alter table project_work_items add column if not exists archived_by uuid references members(id) on delete set null;

create or replace function project_work_mutate(actor uuid,payload jsonb)
returns void language plpgsql security invoker set search_path=public as $$
declare
  actor_role text; actor_seat text; leader boolean;
  pid uuid := (payload->>'project_id')::uuid;
  op text := payload->>'action';
  task project_work_items; assignee uuid; stream uuid;
begin
  select role into actor_role from members where id=actor for share;
  if not found then raise exception using errcode='P0001',message='Current membership required.'; end if;
  perform 1 from projects where id=pid and active for share;
  if not found then raise exception using errcode='P0001',message='Active project required.'; end if;
  select seat into actor_seat from project_members where project_id=pid and member_id=actor for share;
  if actor_role<>'exec' and actor_seat is null then raise exception using errcode='P0001',message='Project membership required.'; end if;
  leader := actor_role='exec' or coalesce(actor_seat in ('project_manager','senior_consultant'),false);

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
      -- Never deletes work: the items move to General (no workstream).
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
    return;
  end if;
  if op<>'create_task' and task.archived_at is not null then
    raise exception using errcode='P0001',message='Restore this deliverable before changing it.';
  end if;

  if op='progress' then
    if not leader and task.assignee_id is distinct from actor then raise exception using errcode='P0001',message='Only your own task status may be updated.'; end if;
    update project_work_items set status=payload->>'status',deliverable_url=payload->>'deliverable_url',updated_by=actor,updated_at=clock_timestamp() where id=task.id;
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
      values(pid,stream,payload->>'title',payload->>'description',assignee,(payload->>'due_on')::date,payload->>'status',payload->>'deliverable_url',actor,actor);
  else
    update project_work_items set workstream_id=stream,title=payload->>'title',description=payload->>'description',assignee_id=assignee,
      due_on=(payload->>'due_on')::date,status=payload->>'status',deliverable_url=payload->>'deliverable_url',updated_by=actor,updated_at=clock_timestamp() where id=task.id;
  end if;
end;
$$;
revoke all on function project_work_mutate(uuid,jsonb) from public,anon,authenticated;
grant execute on function project_work_mutate(uuid,jsonb) to service_role;
commit;
