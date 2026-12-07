# Project workspaces

`/portal/projects` is an internal workstream/deliverable board for existing
accountability project teams. It does not read or expose accountability ratings.

## Enable

Apply `db/schema.sql`, `features/05-accountability-tracker/db/schema.sql`, then
`features/10-project-workstreams/db/schema.sql`, then
`features/10-project-workstreams/db/archive-and-workstreams.sql`. Existing `projects` and
`project_members` rosters are reused; a matching preference is **not** a project
seat. The migration is additive/idempotent and seeds no actual tasks.

## Workflow

PMs and SCs holding those **seats on the selected project** can create
workstreams, define deliverables/success criteria, assign a current teammate,
set deadlines and edit assignments. Exec can manage every active project.
A club-wide PM/SC title without the corresponding project seat grants no access.

Every teammate can view the shared board. Members can change only their own
assigned deliverables' status and document link; they cannot change owner,
deadline or scope. Statuses: To do, In progress, Blocked, In review, Done.
The board supports My work, workstream, owner and overdue filters. Deadlines are
calendar dates and overdue uses the Central date; today's work is not late.
Archived projects remain readable but all writes are blocked.

Cards can be **dragged between status columns**. A drop saves through the same
`progress` action as the editor, with the card's revision, so a stale drag is
refused and the card snaps back with the error. Leaders can drag any card,
members only their own; the editor stays available for keyboard and touch.

Leaders can **archive** a deliverable (an `archived_at` stamp; the row is kept)
and restore it. Archived items are hidden unless "Show archived" is on, don't
count toward the completed/overdue totals, and can't be edited until restored.
Leaders can **rename or remove a workstream**: removing one moves its items to
General and deletes no work. Until `archive-and-workstreams.sql` has run, the
board still loads and these controls are hidden.

The portal home has a **My work** card (`GET /api/project-work/mine`): the
signed-in member's open deliverables across every active project they hold a
seat on, overdue first, then by deadline, then undated. Done and archived items
are left out. Each links to `/portal/projects?project=<id>&mine=1`, which opens
that board with My work on. The card hides itself when these tables don't
exist yet, and exec only see it when something is assigned to them.

Existing document/provider sharing rules still apply to linked deliverables.
No files are uploaded, no messages are sent, no final assignments or ratings
are changed, and no notifications are implied by changing a status.

## Access boundaries

The API rechecks membership and current role. Reads are scoped before
fetching a project's work. The service-only database function rechecks live
project seats and locks the relevant rows; an assignee and workstream must
belong to that project. Stale edit revisions conflict rather than overwriting
someone else's progress. Request bodies cannot choose an actor.

New tables have RLS with no anon/authenticated access. This uses NextAuth
sessions, not Supabase client JWTs. Missing configuration/migrations produce
an unavailable state, never a fake saved item.

## Verification

Run `npx tsc --noEmit`, targeted ESLint and `npm test -- --runInBand`.
`__tests__/project-work/schema.test.sql` and `archive-and-workstreams.test.sql`
are for a **disposable** test database only after the schemas above. They check
project-seat authority, other-team rejection, assignment scope, member-owned
progress, stale edits, archived projects, archive/restore and workstream edits,
and denied anonymous access. They use fictional fixtures and roll back.
