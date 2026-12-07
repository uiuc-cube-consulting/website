-- Project board deadline reminders (#83).
-- Run after features/10-project-workstreams/db/schema.sql. Idempotent.
--
-- project_work_reminders is the ledger: one row per reminder that went out,
-- keyed so a cron retry or a manual re-run never sends the same thing twice.
-- The key is built in the app (features/10-project-workstreams/lib/reminders.ts):
--   due_soon:<item>:<due_on>:<member>       "due by tomorrow" for one deadline
--   overdue:<item>:<due_on>:<member>        "newly overdue" for one deadline
--   digest:<project>:<member>:<monday>      the leader digest for one week
-- Including the deadline means moving a deadline makes the item eligible again.
--
-- project_work_reminder_prefs holds the per-member opt-out from the daily email.
-- No row means the default: daily email on. The leader digest has no opt-out.
--
-- The reminder route refuses to send anything until this file has run.
begin;

create table if not exists project_work_reminders (
  key        text primary key check (length(key) <= 200),
  member_id  uuid not null references members(id) on delete cascade,
  project_id uuid not null references projects(id) on delete cascade,
  kind       text not null check (kind in ('due_soon', 'overdue', 'digest')),
  sent_on    date not null,
  created_at timestamptz not null default now()
);
create index if not exists project_work_reminders_sent_on on project_work_reminders(sent_on);

create table if not exists project_work_reminder_prefs (
  member_id   uuid primary key references members(id) on delete cascade,
  daily_email boolean not null default true,
  updated_at  timestamptz not null default now()
);

alter table project_work_reminders enable row level security;
alter table project_work_reminder_prefs enable row level security;
revoke all on project_work_reminders, project_work_reminder_prefs from anon, authenticated;
grant all on project_work_reminders, project_work_reminder_prefs to service_role;

commit;
