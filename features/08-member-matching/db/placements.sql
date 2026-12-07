-- Placement board (#87): draft teams from preferences, then publish them as
-- real project seats. Run after features/08-member-matching/db/schema.sql and
-- features/05-accountability-tracker/db/schema.sql. Idempotent.
--
-- matching_placements is a DRAFT, visible to exec only (service role; the API
-- rechecks exec). Nothing touches projects / project_members until publish.
-- One row per member per semester, so a draft can't seat anyone twice.
--
-- matching_place(actor, payload) is exec-only, rechecked here:
--   save_draft  { cycle_id, placements: [{member_id, project_id, seat}] }
--               replaces the semester's whole draft atomically
--   publish     { cycle_id, cohort, starts_on, allow_over_capacity }
--               in one transaction: creates missing `projects` rows for the
--               cohort, inserts the seats, records the publication. Refuses,
--               changing nothing, if:
--                 - preferences are still open (close them first)
--                 - the semester was already published
--                 - any placed member already holds a seat in that cohort
--                   (always; remove them from the draft or their current team)
--                 - a team is over its planned size, unless
--                   allow_over_capacity is true (exec confirmed in the UI)
begin;

create table if not exists matching_placements (
  cycle_id   uuid not null references matching_cycles(id) on delete cascade,
  member_id  uuid not null references members(id) on delete cascade,
  project_id uuid not null references matching_projects(id) on delete cascade,
  seat       text not null default 'consultant' check (seat in ('project_manager', 'senior_consultant', 'consultant')),
  updated_by uuid references members(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (cycle_id, member_id)
);
create index if not exists matching_placements_project on matching_placements(project_id);

create table if not exists matching_publications (
  cycle_id     uuid primary key references matching_cycles(id) on delete cascade,
  cohort       text not null check (length(trim(cohort)) between 1 and 20),
  starts_on    date not null,
  seats        integer not null,
  published_by uuid references members(id) on delete set null,
  published_at timestamptz not null default now()
);

alter table matching_placements enable row level security;
alter table matching_publications enable row level security;
revoke all on matching_placements, matching_publications from anon, authenticated;
grant all on matching_placements, matching_publications to service_role;

create or replace function matching_place(actor uuid, payload jsonb)
returns void language plpgsql security invoker set search_path = public as $$
declare
  c matching_cycles;
  op text := payload->>'action';
  rows jsonb := coalesce(payload->'placements', '[]'::jsonb);
  target_cohort text := trim(payload->>'cohort');
  start date;
  seat_count integer;
begin
  if not exists (select 1 from members where id = actor and role = 'exec') then
    raise exception using errcode = 'P0001', message = 'Exec access required.';
  end if;
  select * into c from matching_cycles where id = (payload->>'cycle_id')::uuid for update;
  if not found then raise exception using errcode = 'P0001', message = 'Semester not found.'; end if;
  if exists (select 1 from matching_publications where cycle_id = c.id) then
    raise exception using errcode = 'P0001', message = 'This semester''s placements are already published.';
  end if;

  if op = 'save_draft' then
    if jsonb_typeof(rows) <> 'array' then raise exception using errcode = 'P0001', message = 'Expected a list of placements.'; end if;
    if exists (select 1 from jsonb_array_elements(rows) r
               where not exists (select 1 from matching_projects p where p.id = (r->>'project_id')::uuid and p.cycle_id = c.id)) then
      raise exception using errcode = 'P0001', message = 'Place members only on this semester''s projects.';
    end if;
    if exists (select 1 from jsonb_array_elements(rows) r where not exists (select 1 from members m where m.id = (r->>'member_id')::uuid)) then
      raise exception using errcode = 'P0001', message = 'A placed member is no longer on the roster. Reload.';
    end if;
    if (select count(*) from jsonb_array_elements(rows)) <> (select count(distinct r->>'member_id') from jsonb_array_elements(rows) r) then
      raise exception using errcode = 'P0001', message = 'Each member can be placed on one project.';
    end if;
    delete from matching_placements where cycle_id = c.id;
    insert into matching_placements(cycle_id, member_id, project_id, seat, updated_by)
      select c.id, (r->>'member_id')::uuid, (r->>'project_id')::uuid, coalesce(r->>'seat', 'consultant'), actor
      from jsonb_array_elements(rows) r;
    return;
  end if;

  if op <> 'publish' then raise exception using errcode = 'P0001', message = 'Unknown action.'; end if;
  if c.status <> 'closed' then
    raise exception using errcode = 'P0001', message = 'Close preferences for this semester before publishing placements.';
  end if;
  if target_cohort is null or length(target_cohort) not between 1 and 20 then
    raise exception using errcode = 'P0001', message = 'Name the cohort, e.g. SP27.';
  end if;
  start := (payload->>'starts_on')::date;
  if start is null or extract(isodow from start) <> 1 then
    raise exception using errcode = 'P0001', message = 'Week 1 must start on a Monday.';
  end if;
  select count(*) into seat_count from matching_placements where cycle_id = c.id;
  if seat_count = 0 then raise exception using errcode = 'P0001', message = 'Place at least one member before publishing.'; end if;

  -- Hold off concurrent seat edits while checking and writing.
  lock table project_members in share row exclusive mode;
  if exists (select 1 from matching_placements mp
             join project_members pm on pm.member_id = mp.member_id
             join projects p on p.id = pm.project_id
             where mp.cycle_id = c.id and p.cohort = target_cohort) then
    raise exception using errcode = 'P0001', message = 'Some placed members already hold a seat in this cohort. Remove them from the draft or from their current team, then publish.';
  end if;
  if not coalesce((payload->>'allow_over_capacity')::boolean, false) and exists (
    select 1 from matching_placements mp join matching_projects p on p.id = mp.project_id
    where mp.cycle_id = c.id group by p.id, p.capacity having count(*) > p.capacity) then
    raise exception using errcode = 'P0001', message = 'A team is over its planned size. Confirm the override to publish anyway.';
  end if;

  insert into projects(name, client, cohort, starts_on)
    select p.title, nullif(p.client, ''), target_cohort, start
    from matching_projects p
    where p.cycle_id = c.id and exists (select 1 from matching_placements mp where mp.project_id = p.id)
    on conflict (lower(name), cohort) do nothing;
  insert into project_members(project_id, member_id, seat)
    select pr.id, mp.member_id, mp.seat
    from matching_placements mp
    join matching_projects p on p.id = mp.project_id
    join projects pr on lower(pr.name) = lower(p.title) and pr.cohort = target_cohort
    where mp.cycle_id = c.id;
  insert into matching_publications(cycle_id, cohort, starts_on, seats, published_by)
    values (c.id, target_cohort, start, seat_count, actor);
end;
$$;
revoke all on function matching_place(uuid, jsonb) from public, anon, authenticated;
grant execute on function matching_place(uuid, jsonb) to service_role;
commit;
