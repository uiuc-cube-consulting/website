// Deadline reminders for the project board (#83): who gets which email, as
// pure functions of the data and a calendar date, so every rule is testable on
// fixed dates. The route (app/api/project-work/remind) loads the data, claims
// ledger keys, and sends.
//
// Dates are Central calendar dates (YYYY-MM-DD), the same rule as the board's
// overdue badge (model.ts overdue / centralToday).

import { STATUS_LABEL, overdue, type Status } from "./model";

export type ReminderItem = {
  id: string; project_id: string; workstream_id: string | null; title: string;
  assignee_id: string | null; due_on: string | null; status: Status; updated_at: string;
  archived_at?: string | null;
};
export type ReminderProject = { id: string; name: string; active: boolean };
export type LeaderSeat = { project_id: string; member_id: string };
export type ReminderKind = "due_soon" | "overdue" | "digest";

/** "Newly overdue" means the deadline passed within this many days, so a long-late item is reminded once, not daily. */
export const OVERDUE_WINDOW_DAYS = 4;
/** A Blocked item goes in the leader digest once it has sat unchanged this long. */
export const BLOCKED_DAYS = 3;

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
/** 0 = Sunday … 6 = Saturday. */
export function weekday(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}
export function isWeekday(date: string): boolean {
  const d = weekday(date);
  return d >= 1 && d <= 5;
}
/** The next Monday–Friday after `date`. On a Friday that is Monday. */
export function nextWeekday(date: string): string {
  let d = addDays(date, 1);
  while (!isWeekday(d)) d = addDays(d, 1);
  return d;
}

export function reminderKey(kind: "due_soon" | "overdue", item: { id: string; due_on: string | null }, memberId: string): string;
export function reminderKey(kind: "digest", projectId: string, memberId: string, date: string): string;
export function reminderKey(kind: ReminderKind, a: { id: string; due_on: string | null } | string, memberId: string, date?: string): string {
  if (kind === "digest") return `digest:${a as string}:${memberId}:${date}`;
  const item = a as { id: string; due_on: string | null };
  return `${kind}:${item.id}:${item.due_on}:${memberId}`;
}

/** Open work: not done, not archived, on an active project. */
function openOn(items: ReminderItem[], projects: ReminderProject[]) {
  const active = new Set(projects.filter((p) => p.active).map((p) => p.id));
  return items.filter((i) => active.has(i.project_id) && i.status !== "done" && !i.archived_at);
}

export type DailyEntry = { item: ReminderItem; kind: "due_soon" | "overdue"; key: string };
export type DailyReminder = { memberId: string; entries: DailyEntry[] };

/**
 * One reminder per assignee per weekday, listing each of their deliverables
 * that is due by the next weekday (so Friday covers the weekend and Monday) or
 * became overdue in the last OVERDUE_WINDOW_DAYS days. Nothing on weekends,
 * nothing for members who opted out, nothing already in `sent`.
 */
export function pickDailyReminders(args: {
  today: string; items: ReminderItem[]; projects: ReminderProject[];
  optedOut: Set<string>; sent: Set<string>;
}): DailyReminder[] {
  const { today, items, projects, optedOut, sent } = args;
  if (!isWeekday(today)) return [];
  const soonUntil = nextWeekday(today);
  const lateFrom = addDays(today, -OVERDUE_WINDOW_DAYS);
  const byMember = new Map<string, DailyEntry[]>();
  for (const item of openOn(items, projects)) {
    if (!item.assignee_id || !item.due_on || optedOut.has(item.assignee_id)) continue;
    const kind = item.due_on > today && item.due_on <= soonUntil ? "due_soon"
      : item.due_on < today && item.due_on >= lateFrom ? "overdue" : null;
    if (!kind) continue;
    const key = reminderKey(kind, item, item.assignee_id);
    if (sent.has(key)) continue;
    const list = byMember.get(item.assignee_id) ?? [];
    list.push({ item, kind, key });
    byMember.set(item.assignee_id, list);
  }
  return [...byMember].map(([memberId, entries]) => ({
    memberId,
    entries: entries.sort((a, b) =>
      Number(b.kind === "overdue") - Number(a.kind === "overdue") ||
      (a.item.due_on! < b.item.due_on! ? -1 : a.item.due_on! > b.item.due_on! ? 1 : 0) ||
      a.item.title.localeCompare(b.item.title)),
  }));
}

export type LeaderDigest = {
  memberId: string; projectId: string; key: string;
  overdue: ReminderItem[]; blocked: ReminderItem[]; unassigned: ReminderItem[];
};

/**
 * Mondays only: one digest per PM/SC seat per project, listing that project's
 * overdue items, items Blocked and unchanged for BLOCKED_DAYS or more, and
 * unassigned items. A project with none of those gets no email.
 *
 * "Blocked for 3 days" uses updated_at, the last change to the item, since the
 * board doesn't record when the status itself changed.
 */
export function pickLeaderDigests(args: {
  today: string; now: Date; items: ReminderItem[]; projects: ReminderProject[];
  leaders: LeaderSeat[]; sent: Set<string>;
}): LeaderDigest[] {
  const { today, now, items, projects, leaders, sent } = args;
  if (weekday(today) !== 1) return [];
  const open = openOn(items, projects);
  const blockedBefore = now.getTime() - BLOCKED_DAYS * 24 * 60 * 60 * 1000;
  const out: LeaderDigest[] = [];
  for (const seat of leaders) {
    if (!projects.some((p) => p.id === seat.project_id && p.active)) continue;
    const key = reminderKey("digest", seat.project_id, seat.member_id, today);
    if (sent.has(key)) continue;
    const mine = open.filter((i) => i.project_id === seat.project_id);
    const digest: LeaderDigest = {
      memberId: seat.member_id, projectId: seat.project_id, key,
      overdue: mine.filter((i) => overdue(i, today)),
      blocked: mine.filter((i) => i.status === "blocked" && Date.parse(i.updated_at) <= blockedBefore),
      unassigned: mine.filter((i) => !i.assignee_id),
    };
    if (digest.overdue.length || digest.blocked.length || digest.unassigned.length) out.push(digest);
  }
  return out;
}

// ── Emails ──────────────────────────────────────────────────────────────────

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function longDate(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}
function firstName(name: string | null | undefined): string {
  return name?.trim().split(/\s+/)[0] || "there";
}
const BUTTON = "display:inline-block;background:#d4a657;color:#15110b;text-decoration:none;font-weight:700;font-size:15px;padding:12px 28px;border-radius:9999px;";

export type Email = { subject: string; html: string; text: string };

/**
 * The assignee's daily email. Every item in it is the recipient's own; the
 * route passes only their entries and only their projects' names and links.
 */
export function dailyEmail(args: {
  recipientName: string | null; entries: DailyEntry[]; today: string;
  projectName: (id: string) => string; boardUrl: (projectId: string) => string; settingsUrl: string;
}): Email {
  const { recipientName, entries, today, projectName, boardUrl, settingsUrl } = args;
  const late = entries.filter((e) => e.kind === "overdue").length;
  const soon = entries.length - late;
  const subject = late && soon
    ? `${late} overdue, ${soon} due soon on your project board`
    : late ? `${late === 1 ? "A deliverable is" : `${late} deliverables are`} overdue`
      : `${soon === 1 ? "A deliverable is" : `${soon} deliverables are`} due ${nextWeekday(today) === addDays(today, 1) ? "tomorrow" : "by Monday"}`;
  const line = (e: DailyEntry) =>
    `${e.item.title} (${projectName(e.item.project_id)}): ${e.kind === "overdue" ? "overdue, was due" : "due"} ${longDate(e.item.due_on!)}, ${STATUS_LABEL[e.item.status]}`;
  const projects = [...new Set(entries.map((e) => e.item.project_id))];
  const text = [
    `Hi ${firstName(recipientName)},`, "",
    "Deliverables assigned to you on the CUBE project board:", "",
    ...entries.map((e) => `- ${line(e)}`), "",
    ...projects.map((p) => `${projectName(p)} board: ${boardUrl(p)}`), "",
    `You get this when a deliverable of yours is due by the next weekday or has just gone overdue. Turn these emails off on your project board: ${settingsUrl}`,
  ].join("\n");
  const html = `
    <p class="eyebrow">Project deadlines</p>
    <h1>${escapeHtml(subject)}</h1>
    <p>Hi ${escapeHtml(firstName(recipientName))},</p>
    <ul>${entries.map((e) => `<li style="margin:6px 0;"><strong>${escapeHtml(e.item.title)}</strong> · ${escapeHtml(projectName(e.item.project_id))}<br/>
      <span style="color:${e.kind === "overdue" ? "#b91c1c" : "#666"};font-size:13px;">${e.kind === "overdue" ? "Overdue · was due" : "Due"} ${longDate(e.item.due_on!)} · ${STATUS_LABEL[e.item.status]}</span></li>`).join("")}</ul>
    ${projects.map((p) => `<p style="margin:20px 0;"><a href="${escapeHtml(boardUrl(p))}" style="${BUTTON}">Open ${escapeHtml(projectName(p))}</a></p>`).join("")}
    <p style="font-size:13px;color:#888;">You get this when a deliverable of yours is due by the next weekday or has just gone overdue.
    <a href="${escapeHtml(settingsUrl)}">Turn these emails off</a> on your project board.</p>`.trim();
  return { subject, html, text };
}

/** The Monday digest for one leader on one project. Only that project's items. */
export function digestEmail(args: {
  recipientName: string | null; digest: LeaderDigest; projectName: string; today: string;
  assigneeName: (memberId: string) => string; boardUrl: string;
}): Email {
  const { recipientName, digest, projectName, today, assigneeName, boardUrl } = args;
  const subject = `${projectName}: weekly delivery check`;
  const who = (i: ReminderItem) => (i.assignee_id ? assigneeName(i.assignee_id) : "Unassigned");
  const sections: [string, ReminderItem[], (i: ReminderItem) => string][] = [
    ["Overdue", digest.overdue, (i) => `${i.title}: ${who(i)}, was due ${longDate(i.due_on!)}`],
    [`Blocked for ${BLOCKED_DAYS}+ days`, digest.blocked, (i) => `${i.title}: ${who(i)}, last changed ${longDate(i.updated_at.slice(0, 10))}`],
    ["Unassigned", digest.unassigned, (i) => `${i.title}${i.due_on ? `: due ${longDate(i.due_on)}` : ""}`],
  ];
  const shown = sections.filter(([, list]) => list.length);
  const text = [
    `Hi ${firstName(recipientName)},`, "",
    `Where ${projectName} stands this week (${longDate(today)}):`,
    ...shown.flatMap(([title, list, fmt]) => ["", `${title} (${list.length})`, ...list.map((i) => `- ${fmt(i)}`)]), "",
    `Open the board: ${boardUrl}`, "",
    "You get this on Mondays as a PM or SC on this project.",
  ].join("\n");
  const html = `
    <p class="eyebrow">Weekly delivery check</p>
    <h1>${escapeHtml(projectName)}</h1>
    <p>Hi ${escapeHtml(firstName(recipientName))}, here's where the project stands this week.</p>
    ${shown.map(([title, list, fmt]) => `<h2 style="font-size:16px;margin:20px 0 6px;">${escapeHtml(title)} (${list.length})</h2>
      <ul>${list.map((i) => `<li style="margin:4px 0;">${escapeHtml(fmt(i))}</li>`).join("")}</ul>`).join("")}
    <p style="margin:24px 0;"><a href="${escapeHtml(boardUrl)}" style="${BUTTON}">Open the board</a></p>
    <p style="font-size:13px;color:#888;">You get this on Mondays as a PM or SC on this project.</p>`.trim();
  return { subject, html, text };
}
