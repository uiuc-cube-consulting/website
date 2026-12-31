-- Run AFTER features/09-cube-network/db/schema.sql. Safe to re-run.
--
-- Gives every active member an ordinary directory record, so exec can fill in
-- and review it exactly like an alum's. `member_id` is what makes a record
-- "Active". When someone leaves `members` it goes null and the same record,
-- with its LinkedIn and review, stays on as an alumni entry.
begin;

alter table alumni add column if not exists member_id uuid unique references members(id) on delete set null;

-- Officer mailboxes (…@cubeconsulting.org) are positions, not people.
create or replace function add_member_directory_record() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.email not ilike '%@cubeconsulting.org' then
    insert into alumni (member_id, full_name, campus_status, source)
    values (new.id, coalesce(nullif(trim(new.full_name), ''), 'CUBE member'), 'on_campus', 'manual')
    on conflict (member_id) do nothing;
  end if;
  return new;
end $$;

drop trigger if exists members_directory_record on members;
create trigger members_directory_record after insert on members
  for each row execute function add_member_directory_record();

-- Everyone already on the roster, starting from whatever they chose to share.
insert into alumni (member_id, full_name, linkedin_url, major, open_to_mentor, campus_status, source)
select m.id, coalesce(nullif(trim(m.full_name), ''), 'CUBE member'),
       nullif(p.linkedin, ''), nullif(p.major, ''), coalesce(p.open_to_mentor, false), 'on_campus', 'manual'
from members m
left join member_profiles p on p.member_id = m.id and p.directory_visible
where m.email not ilike '%@cubeconsulting.org'
on conflict do nothing;

-- Reviews now hang off the record, so they survive the member leaving.
update directory_reviews r set alumni_id = a.id, member_id = null
from alumni a
where a.member_id = r.member_id
  and not exists (select 1 from directory_reviews x where x.alumni_id = a.id);

commit;
