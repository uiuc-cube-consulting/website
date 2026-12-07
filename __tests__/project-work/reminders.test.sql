-- DISPOSABLE database only, after the work schema and reminders.sql. Rolls back.
begin;
insert into members(id,full_name,email,role) values ('10000000-0000-4000-8000-000000000004','Example Consultant','consultant@example.com','member');
insert into projects(id,name,cohort,starts_on) values ('20000000-0000-4000-8000-000000000001','Example project','TEST','2026-01-01');
do $$
declare n int;
begin
  insert into project_work_reminders(key,member_id,project_id,kind,sent_on)
    values ('due_soon:x:2026-11-11:m','10000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000001','due_soon','2026-11-10');
  -- A second claim of the same key inserts nothing (what the route relies on).
  with ins as (
    insert into project_work_reminders(key,member_id,project_id,kind,sent_on)
      values ('due_soon:x:2026-11-11:m','10000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000001','due_soon','2026-11-10')
      on conflict (key) do nothing returning key)
  select count(*) into n from ins;
  if n<>0 then raise exception 'FAIL: duplicate claim inserted'; end if;
  begin
    insert into project_work_reminders(key,member_id,project_id,kind,sent_on)
      values ('k2','10000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000001','weekly','2026-11-10');
    raise exception 'FAIL: unknown kind accepted';
  exception when check_violation then null; end;
  insert into project_work_reminder_prefs(member_id,daily_email) values ('10000000-0000-4000-8000-000000000004',false);
  if (select daily_email from project_work_reminder_prefs) then raise exception 'FAIL: pref not saved'; end if;
end;
$$;
set local role anon;
do $$ begin
  begin perform * from project_work_reminders;raise exception 'FAIL: anonymous ledger read';exception when insufficient_privilege then null;end;
  begin perform * from project_work_reminder_prefs;raise exception 'FAIL: anonymous prefs read';exception when insufficient_privilege then null;end;
end;$$;
reset role;
rollback;
