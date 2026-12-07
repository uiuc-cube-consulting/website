-- DISPOSABLE database only, after the work schema, archive-and-workstreams.sql
-- and comments-and-history.sql. Fictional fixtures; rolls back.
begin;
insert into members(id,full_name,email,role) values
('10000000-0000-4000-8000-000000000002','Example PM','pm@example.com','project_manager'),
('10000000-0000-4000-8000-000000000003','Example Consultant','c1@example.com','member'),
('10000000-0000-4000-8000-000000000004','Example Consultant Two','c2@example.com','member'),
('10000000-0000-4000-8000-000000000005','Example Outsider','outside@example.com','member');
insert into projects(id,name,cohort,starts_on) values
('20000000-0000-4000-8000-000000000001','Example project','TEST','2026-01-01'),
('20000000-0000-4000-8000-000000000002','Other project','TEST','2026-01-01');
insert into project_members(project_id,member_id,seat) values
('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','project_manager'),
('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003','consultant'),
('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000004','consultant'),
('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000005','consultant');
do $$
declare
  pm uuid:='10000000-0000-4000-8000-000000000002';
  c1 uuid:='10000000-0000-4000-8000-000000000003';
  c2 uuid:='10000000-0000-4000-8000-000000000004';
  outsider uuid:='10000000-0000-4000-8000-000000000005';
  pid uuid:='20000000-0000-4000-8000-000000000001';
  other uuid:='20000000-0000-4000-8000-000000000002';
  sid uuid; tid uuid; rev timestamptz; cid uuid; kinds text;
  base jsonb;
begin
  perform project_work_mutate(pm,jsonb_build_object('action','create_stream','project_id',pid,'title','Research','description',''));
  select id into sid from project_workstreams where project_id=pid;
  base:=jsonb_build_object('action','create_task','project_id',pid,'workstream_id',sid,'assignee_id',c1,'title','Brief','description','','due_on','2026-11-15','status','todo','deliverable_url','');
  perform project_work_mutate(pm,base);
  select id,updated_at into tid,rev from project_work_items where project_id=pid;

  -- Every mutation path writes its event.
  perform project_work_mutate(c1,jsonb_build_object('action','progress','project_id',pid,'task_id',tid,'expected_updated_at',rev,'status','blocked','deliverable_url','https://example.com/doc'));
  select updated_at into rev from project_work_items where id=tid;
  perform project_work_mutate(pm,base||jsonb_build_object('action','edit_task','task_id',tid,'expected_updated_at',rev,'assignee_id',c2,'due_on','2026-11-20','status','blocked','deliverable_url','https://example.com/doc','description','Two sources'));
  select updated_at into rev from project_work_items where id=tid;
  perform project_work_mutate(pm,jsonb_build_object('action','delete_stream','project_id',pid,'stream_id',sid));
  select updated_at into rev from project_work_items where id=tid;
  perform project_work_mutate(pm,jsonb_build_object('action','archive_task','project_id',pid,'task_id',tid,'expected_updated_at',rev));
  select updated_at into rev from project_work_items where id=tid;
  perform project_work_mutate(pm,jsonb_build_object('action','restore_task','project_id',pid,'task_id',tid,'expected_updated_at',rev));
  select string_agg(kind,',' order by id) into kinds from project_work_events where item_id=tid;
  if kinds<>'created,status,link,assignee,due,details,workstream,archived,restored' then raise exception 'FAIL: events were %',kinds; end if;
  if (select from_value||'>'||to_value from project_work_events where item_id=tid and kind='status')<>'todo>blocked' then raise exception 'FAIL: status event values'; end if;
  if (select from_value from project_work_events where item_id=tid and kind='workstream')<>'Research' then raise exception 'FAIL: workstream event should keep the removed title'; end if;
  if (select actor_id from project_work_events where item_id=tid and kind='status')<>c1 then raise exception 'FAIL: event actor'; end if;

  -- Comments: anyone on the project; not outsiders.
  perform project_work_mutate(c1,jsonb_build_object('action','comment','project_id',pid,'task_id',tid,'body','  Blocked on client data  '));
  select id into cid from project_work_comments where item_id=tid;
  if (select body from project_work_comments where id=cid)<>'Blocked on client data' then raise exception 'FAIL: comment not trimmed'; end if;
  begin
    perform project_work_mutate(outsider,jsonb_build_object('action','comment','project_id',pid,'task_id',tid,'body','hi'));
    raise exception 'FAIL: non-member commented';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
  begin
    perform project_work_mutate(outsider,jsonb_build_object('action','comment','project_id',other,'task_id',tid,'body','hi'));
    raise exception 'FAIL: commented through another project';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
  begin
    perform project_work_mutate(c1,jsonb_build_object('action','comment','project_id',pid,'task_id',tid,'body','   '));
    raise exception 'FAIL: blank comment';
  exception when check_violation then null; end;

  -- Deleting: own comment, or any as PM/SC.
  begin
    perform project_work_mutate(c2,jsonb_build_object('action','delete_comment','project_id',pid,'comment_id',cid));
    raise exception 'FAIL: member deleted someone else''s comment';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
  perform project_work_mutate(c1,jsonb_build_object('action','delete_comment','project_id',pid,'comment_id',cid));
  if exists(select 1 from project_work_comments where id=cid) then raise exception 'FAIL: own comment not deleted'; end if;
  perform project_work_mutate(c2,jsonb_build_object('action','comment','project_id',pid,'task_id',tid,'body','Second source added'));
  select id into cid from project_work_comments where item_id=tid;
  perform project_work_mutate(pm,jsonb_build_object('action','delete_comment','project_id',pid,'comment_id',cid));
  if exists(select 1 from project_work_comments where id=cid) then raise exception 'FAIL: PM could not moderate'; end if;

  -- Archived deliverables and archived projects reject comments.
  select updated_at into rev from project_work_items where id=tid;
  perform project_work_mutate(pm,jsonb_build_object('action','archive_task','project_id',pid,'task_id',tid,'expected_updated_at',rev));
  begin
    perform project_work_mutate(c1,jsonb_build_object('action','comment','project_id',pid,'task_id',tid,'body','hi'));
    raise exception 'FAIL: commented on an archived deliverable';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
  update projects set active=false where id=pid;
  begin
    perform project_work_mutate(c1,jsonb_build_object('action','comment','project_id',pid,'task_id',tid,'body','hi'));
    raise exception 'FAIL: archived project accepted a comment';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
end;
$$;
set local role anon;
do $$ begin
  begin perform * from project_work_comments;raise exception 'FAIL: anonymous comment read';exception when insufficient_privilege then null;end;
  begin perform * from project_work_events;raise exception 'FAIL: anonymous event read';exception when insufficient_privilege then null;end;
end;$$;
reset role;
rollback;
