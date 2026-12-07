-- DISPOSABLE database only, after db/schema.sql, the accountability schema,
-- features/08-member-matching/db/schema.sql and placements.sql. Fictional; rolls back.
begin;
insert into members(id,full_name,email,role) values
('10000000-0000-4000-8000-000000000001','Example Exec','exec@example.com','exec'),
('10000000-0000-4000-8000-000000000002','Example A','a@example.com','member'),
('10000000-0000-4000-8000-000000000003','Example B','b@example.com','member'),
('10000000-0000-4000-8000-000000000004','Example C','c@example.com','project_manager');
insert into matching_cycles(id,name,status) values ('30000000-0000-4000-8000-000000000001','Test semester','closed');
insert into matching_projects(id,cycle_id,title,summary,capacity) values
('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','Alpha engagement','Fictional',1),
('40000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000001','Beta engagement','Fictional',3);
do $$
declare
  ex uuid:='10000000-0000-4000-8000-000000000001';
  a uuid:='10000000-0000-4000-8000-000000000002';
  b uuid:='10000000-0000-4000-8000-000000000003';
  pmm uuid:='10000000-0000-4000-8000-000000000004';
  cyc uuid:='30000000-0000-4000-8000-000000000001';
  alpha uuid:='40000000-0000-4000-8000-000000000001';
  beta uuid:='40000000-0000-4000-8000-000000000002';
  draft jsonb; pub jsonb;
begin
  draft:=jsonb_build_object('action','save_draft','cycle_id',cyc,'placements',jsonb_build_array(
    jsonb_build_object('member_id',a,'project_id',alpha,'seat','consultant'),
    jsonb_build_object('member_id',b,'project_id',alpha,'seat','consultant'),
    jsonb_build_object('member_id',pmm,'project_id',beta,'seat','project_manager')));
  pub:=jsonb_build_object('action','publish','cycle_id',cyc,'cohort','TST1','starts_on','2027-01-18');

  -- Non-exec can't draft or publish.
  begin perform matching_place(a,draft); raise exception 'FAIL: member saved a draft';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
  begin perform matching_place(pmm,pub); raise exception 'FAIL: PM published';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;

  -- Draft validation.
  begin
    perform matching_place(ex,jsonb_set(draft,'{placements}',(draft->'placements')||jsonb_build_array(jsonb_build_object('member_id',a,'project_id',beta))));
    raise exception 'FAIL: member placed twice';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
  begin
    perform matching_place(ex,jsonb_build_object('action','save_draft','cycle_id',cyc,'placements',jsonb_build_array(jsonb_build_object('member_id',a,'project_id',gen_random_uuid()))));
    raise exception 'FAIL: placed on a project from another semester';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
  perform matching_place(ex,draft);
  if (select count(*) from matching_placements where cycle_id=cyc)<>3 then raise exception 'FAIL: draft not saved'; end if;
  if exists (select 1 from project_members) or exists (select 1 from projects) then raise exception 'FAIL: draft touched live seats'; end if;
  -- Saving again replaces, not appends.
  perform matching_place(ex,jsonb_set(draft,'{placements}',jsonb_build_array(draft->'placements'->0,draft->'placements'->1,draft->'placements'->2)));
  if (select count(*) from matching_placements where cycle_id=cyc)<>3 then raise exception 'FAIL: draft appended'; end if;

  -- Publish refuses: open preferences, non-Monday, over capacity (without override), existing seat in cohort.
  update matching_cycles set status='open' where id=cyc;
  begin perform matching_place(ex,pub); raise exception 'FAIL: published while preferences open';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
  update matching_cycles set status='closed' where id=cyc;
  begin perform matching_place(ex,pub||'{"starts_on":"2027-01-19"}'); raise exception 'FAIL: non-Monday start';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
  begin perform matching_place(ex,pub); raise exception 'FAIL: over-capacity published without override';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
  if exists (select 1 from projects) then raise exception 'FAIL: refused publish left projects behind'; end if;

  insert into projects(id,name,cohort,starts_on) values ('50000000-0000-4000-8000-000000000001','Hand-made team','TST1','2027-01-18');
  insert into project_members(project_id,member_id,seat) values ('50000000-0000-4000-8000-000000000001',b,'consultant');
  begin perform matching_place(ex,pub||'{"allow_over_capacity":true}'); raise exception 'FAIL: double seat published';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
  if (select count(*) from project_members)<>1 or (select count(*) from projects)<>1 then raise exception 'FAIL: refused publish was not atomic'; end if;
  -- A seat in another cohort doesn't block.
  update projects set cohort='OTHER' where id='50000000-0000-4000-8000-000000000001';

  perform matching_place(ex,pub||'{"allow_over_capacity":true}');
  if (select count(*) from projects where cohort='TST1')<>2 then raise exception 'FAIL: projects not created'; end if;
  if (select count(*) from project_members pm join projects p on p.id=pm.project_id where p.cohort='TST1')<>3 then raise exception 'FAIL: seats not created'; end if;
  if (select seat from project_members pm join projects p on p.id=pm.project_id where p.cohort='TST1' and pm.member_id=pmm)<>'project_manager' then raise exception 'FAIL: seat kind lost'; end if;
  if (select starts_on from projects where name='Alpha engagement')<>'2027-01-18' then raise exception 'FAIL: start date'; end if;

  -- Published semesters are frozen.
  begin perform matching_place(ex,pub); raise exception 'FAIL: published twice';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
  begin perform matching_place(ex,draft); raise exception 'FAIL: edited a published draft';
  exception when sqlstate 'P0001' then if sqlerrm like 'FAIL:%' then raise; end if; end;
end;
$$;
set local role anon;
do $$ begin
  begin perform * from matching_placements;raise exception 'FAIL: anonymous draft read';exception when insufficient_privilege then null;end;
  begin perform matching_place('10000000-0000-4000-8000-000000000001','{}');raise exception 'FAIL: anonymous publish';exception when insufficient_privilege then null;end;
end;$$;
set local role authenticated;
do $$ begin
  begin perform * from matching_placements;raise exception 'FAIL: authenticated draft read';exception when insufficient_privilege then null;end;
end;$$;
reset role;
rollback;
