// Supabase reads and writes for deadline reminders (#83). Server only.
import { WorkError } from "./model";
import { UNDEFINED_COLUMN, check, db } from "./store";
import type { LeaderSeat, ReminderItem, ReminderKind, ReminderProject } from "./reminders";

const MISSING = ["PGRST205", "PGRST202", "42P01", "42883"];
const NEEDS_MIGRATION = "Run features/10-project-workstreams/db/reminders.sql to turn on deadline reminders.";

export type Recipient = { id: string; full_name: string | null; email: string };
export type ReminderData = {
  projects: ReminderProject[]; items: ReminderItem[]; leaders: LeaderSeat[];
  optedOut: Set<string>; members: Map<string, Recipient>;
};

/** Everything the pickers need: active projects, their open work, leader seats, opt-outs, and the people involved. */
export async function loadReminderData(): Promise<ReminderData> {
  const client = db();
  const projects = await client.from("projects").select("id,name,active").eq("active", true);
  check(projects.error);
  const active = (projects.data ?? []) as ReminderProject[];
  const empty = { projects: active, items: [], leaders: [], optedOut: new Set<string>(), members: new Map() };
  if (!active.length) return empty;
  const ids = active.map((p) => p.id);

  const cols = "id,project_id,workstream_id,title,assignee_id,due_on,status,updated_at";
  const read = (columns: string) => client.from("project_work_items").select(columns).in("project_id", ids).neq("status", "done");
  let items = await read(`${cols},archived_at`);
  if (items.error?.code === UNDEFINED_COLUMN) items = await read(cols); // before archive-and-workstreams.sql
  check(items.error);

  const [seats, prefs] = await Promise.all([
    client.from("project_members").select("project_id,member_id").in("project_id", ids).in("seat", ["project_manager", "senior_consultant"]),
    client.from("project_work_reminder_prefs").select("member_id").eq("daily_email", false),
  ]);
  check(seats.error);
  if (prefs.error) {
    if (MISSING.includes(prefs.error.code ?? "")) throw new WorkError(NEEDS_MIGRATION, 503);
    check(prefs.error);
  }
  const work = (items.data ?? []) as unknown as ReminderItem[];
  const leaders = (seats.data ?? []) as LeaderSeat[];
  const people = [...new Set([...work.map((i) => i.assignee_id), ...leaders.map((l) => l.member_id)].filter((id): id is string => Boolean(id)))];
  const members = new Map<string, Recipient>();
  if (people.length) {
    const result = await client.from("members").select("id,full_name,email").in("id", people);
    check(result.error);
    for (const m of (result.data ?? []) as Recipient[]) members.set(m.id, m);
  }
  return { projects: active, items: work, leaders, members, optedOut: new Set((prefs.data ?? []).map((p) => p.member_id as string)) };
}

export type Claim = { key: string; member_id: string; project_id: string; kind: ReminderKind; sent_on: string };

/**
 * Write ledger rows before sending, ignoring keys already there, and return
 * the keys this call inserted. Only those get sent, so two overlapping runs
 * (a cron retry, a manual run) can't both send the same reminder.
 */
export async function claimReminders(rows: Claim[]): Promise<Set<string>> {
  if (!rows.length) return new Set();
  const { data, error } = await db().from("project_work_reminders")
    .upsert(rows, { onConflict: "key", ignoreDuplicates: true }).select("key");
  if (error && MISSING.includes(error.code ?? "")) throw new WorkError(NEEDS_MIGRATION, 503);
  check(error);
  return new Set((data ?? []).map((r) => r.key as string));
}

/** Give claims back after a failed send, so the next run retries them. */
export async function releaseReminders(keys: string[]): Promise<void> {
  if (!keys.length) return;
  const { error } = await db().from("project_work_reminders").delete().in("key", keys);
  if (error) console.error("Could not release reminder claims; they won't be retried:", error.message);
}

/** The member's daily-email setting. null when reminders.sql hasn't run. */
export async function getDailyEmailPref(memberId: string): Promise<boolean | null> {
  const { data, error } = await db().from("project_work_reminder_prefs").select("daily_email").eq("member_id", memberId).maybeSingle();
  if (error && MISSING.includes(error.code ?? "")) return null;
  check(error);
  return data?.daily_email ?? true;
}

export async function setDailyEmailPref(memberId: string, daily: boolean): Promise<void> {
  const { error } = await db().from("project_work_reminder_prefs")
    .upsert({ member_id: memberId, daily_email: daily, updated_at: new Date().toISOString() }, { onConflict: "member_id" });
  if (error && MISSING.includes(error.code ?? "")) throw new WorkError(NEEDS_MIGRATION, 503);
  check(error);
}
