-- DISPOSABLE database only, after the work schema and archive-and-workstreams.sql.
-- Fictional fixtures; rolls back.
begin;
insert into members(id,full_name,email,role) values
('10000000-0000-4000-8000-000000000002','Example PM','pm@example.com','project_manager'),
('10000000-0000-4000-8000-000000000004','Example Consultant','consultant@example.com','member'),
('10000000-0000-4000-8000-000000000005','Example Outsider','outside@example.com','project_manager');
insert into projects(id,name,cohort,starts_on) values
('20000000-0000-4000-8000-000000000001','Example project','TEST','2026-01-01'),
('20000000-0000-4000-8000-000000000002','Other project','TEST','2026-01-01');
insert into project_members(project_id,member_id,seat) values
('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','project_manager'),
('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000004','consultant'),
('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000005','project_manager');
do $$
declare
  pm uuid:='10000000-0000-4000-8000-000000000002';
  consultant uuid:='10000000-0000-4000-8000-000000000004';
  outsider uuid:='10000000-0000-4000-8000-000000000005';
  pid uuid:='20000000-0000-4000-8000-000000000001';
  other uuid:='20000000-0000-4000-8000-000000000002';
  sid uuid; tid uuid; rev timestamptz;
begin
  perform project_work_mutate(pm,jsonb_build_object('action','create_stream','project_id',pid,'title','Research','description',''));
  select id into sid from project_workstreams where project_id=pid;
  perform project_work_mutate(pm,jsonb_build_object('action','create_task','project_id',pid,'workstream_id',sid,'assignee_id',consultant,'title','Brief','description','','due_on',null,'status','todo','deliverable_url',''));
  select id,updated_at into tid,rev from project_work_items where project_id=pid;

  -- Archive: leaders only, seat-checked, revision-checked.
  begin
    perform project_work_mutate(consultant,jsonb_build_object('action','archive_task','project_id',pid,'task_id',tid,'expected_updated_at',rev));
    raise exception 'FAIL: consultant archived a deliverable';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
  begin
    perform project_work_mutate(outsider,jsonb_build_object('action','archive_task','project_id',pid,'task_id',tid,'expected_updated_at',rev));
    raise exception 'FAIL: another team''s PM archived a deliverable';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
  perform project_work_mutate(pm,jsonb_build_object('action','archive_task','project_id',pid,'task_id',tid,'expected_updated_at',rev));
  if (select archived_at from project_work_items where id=tid) is null then raise exception 'FAIL: not archived'; end if;
  if (select count(*) from project_work_items where id=tid)<>1 then raise exception 'FAIL: archive deleted the row'; end if;
  select updated_at into rev from project_work_items where id=tid;

  -- An archived deliverable can't be progressed until restored.
  begin
    perform project_work_mutate(consultant,jsonb_build_object('action','progress','project_id',pid,'task_id',tid,'expected_updated_at',rev,'status','done','deliverable_url',''));
    raise exception 'FAIL: archived deliverable progressed';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
  perform project_work_mutate(pm,jsonb_build_object('action','restore_task','project_id',pid,'task_id',tid,'expected_updated_at',rev));
  if (select archived_at from project_work_items where id=tid) is not null then raise exception 'FAIL: not restored'; end if;

  -- Workstream edits: leaders on this project only.
  begin
    perform project_work_mutate(consultant,jsonb_build_object('action','edit_stream','project_id',pid,'stream_id',sid,'title','Renamed','description',''));
    raise exception 'FAIL: consultant renamed a workstream';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
  begin
    perform project_work_mutate(outsider,jsonb_build_object('action','delete_stream','project_id',other,'stream_id',sid));
    raise exception 'FAIL: removed a workstream through another project';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
  perform project_work_mutate(pm,jsonb_build_object('action','edit_stream','project_id',pid,'stream_id',sid,'title','Discovery','description','Interviews'));
  if (select title from project_workstreams where id=sid)<>'Discovery' then raise exception 'FAIL: rename not saved'; end if;

  -- Removing a workstream moves its items to General and deletes nothing else.
  perform project_work_mutate(pm,jsonb_build_object('action','delete_stream','project_id',pid,'stream_id',sid));
  if exists(select 1 from project_workstreams where id=sid) then raise exception 'FAIL: workstream not removed'; end if;
  if (select workstream_id from project_work_items where id=tid) is not null then raise exception 'FAIL: item not moved to General'; end if;
  if (select count(*) from project_work_items where project_id=pid)<>1 then raise exception 'FAIL: removing a workstream deleted work'; end if;

  -- Archived projects are read-only for the new actions too.
  update projects set active=false where id=pid;
  select updated_at into rev from project_work_items where id=tid;
  begin
    perform project_work_mutate(pm,jsonb_build_object('action','archive_task','project_id',pid,'task_id',tid,'expected_updated_at',rev));
    raise exception 'FAIL: archived project accepted an archive';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
end;
$$;
rollback;
