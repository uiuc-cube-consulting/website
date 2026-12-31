// When applications close, from the copy in lib/content.ts (RECRUITMENT),
// so "Applications open" on the share card turns itself off after the deadline.

import { RECRUITMENT } from "./content";

const ZONE = "America/Chicago";

/** Offset of `zone` from UTC at `at`, in minutes (e.g. -300 for CDT). */
function offsetMinutes(at: Date, zone: string): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName")?.value;
  const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(name ?? "");
  if (!m) return 0;
  const mins = Number(m[2]) * 60 + Number(m[3] ?? 0);
  return m[1] === "-" ? -mins : mins;
}

/**
 * "08/28/26" + "11:59 PM", Central time, as an instant. Null if the copy isn't
 * in that format, in which case nothing claims applications are open.
 */
export function parseDeadline(date: string, time: string): Date | null {
  const d = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(date.trim());
  const t = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(time.trim());
  if (!d || !t) return null;
  const year = d[3].length === 2 ? 2000 + Number(d[3]) : Number(d[3]);
  let hour = Number(t[1]) % 12;
  if (t[3].toUpperCase() === "PM") hour += 12;
  // Wall-clock time as if it were UTC, then shift by Central's offset that day.
  const wall = Date.UTC(year, Number(d[1]) - 1, Number(d[2]), hour, Number(t[2]));
  const offset = offsetMinutes(new Date(wall), ZONE);
  return new Date(wall - offset * 60_000);
}

export function applicationsDeadline(): Date | null {
  return parseDeadline(RECRUITMENT.appsDue, RECRUITMENT.appsDueTime);
}

export function applicationsOpenAt(): Date | null {
  return parseDeadline(RECRUITMENT.appsOpen, RECRUITMENT.appsOpenTime);
}

export function applicationsOpen(now: Date = new Date()): boolean {
  const opens = applicationsOpenAt();
  const deadline = applicationsDeadline();
  return opens !== null && deadline !== null && now >= opens && now <= deadline;
}
