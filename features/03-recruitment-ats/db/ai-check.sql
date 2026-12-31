-- AI-writing check on written applications. Additive migration on top of
-- db/schema.sql. Run once in the Supabase SQL editor; safe to re-run.
--
-- One row per applicant, written by the server after the application arrives
-- (lib/ai-check-store.ts). The per-essay breakdown lives in `responses` so the
-- profile can say WHICH answer tripped the flag. The flag itself is NOT stored:
-- it is `ai_score >= AI_FLAG_THRESHOLD` (lib/ai-check.ts), computed on read, so
-- moving the line re-flags every application consistently instead of leaving
-- old rows judged by the old number.
--
-- Until this has run, the check simply does not happen: reads come back empty
-- and the sweep reports the missing table. Nothing else in recruiting breaks.

create table if not exists applicant_ai_checks (
  applicant_id  uuid primary key references applicants(id) on delete cascade,
  status        text not null check (status in ('done', 'error', 'no_text')),
  ai_score      numeric check (ai_score is null or (ai_score >= 0 and ai_score <= 1)),
  responses     jsonb not null default '[]'::jsonb,  -- [{ key, words, ai, human, mixed, predicted }]
  provider      text not null default 'gptzero',
  model_version text,
  error         text,
  checked_at    timestamptz not null default now(),
  attempts      integer not null default 1
);

-- "Show me everything over the line" for one cohort is a join on applicants;
-- this keeps the score side of it cheap.
create index if not exists applicant_ai_checks_score_idx on applicant_ai_checks (ai_score);

alter table applicant_ai_checks enable row level security;
-- Same posture as the rest of the ATS: deny-by-default for anon; the service
-- role (server only) bypasses. All access goes through the API, behind NextAuth.
