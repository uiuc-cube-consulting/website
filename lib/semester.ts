// Which semester a date belongs to. The points board counts one semester at a
// time, so everyone starts from zero on Jan 1 and Aug 1 (Central) without
// anything being deleted: older entries stay in the ledger and can be viewed by
// picking their semester.
//
//   Spring: Jan 1 – Jul 31 (summer counts toward spring)
//   Fall:   Aug 1 – Dec 31

import { parseDeadline } from "./recruitment-window";

/** "fa26", "sp27": the same keys recruiting cycles use. */
export type SemesterKey = string;

/** The first semester with points in the ledger. */
const FIRST: SemesterKey = "fa26";

/** Semesters exec opened early, as MM/DD/YY. Everything else follows the calendar above. */
const OPENED_EARLY: Record<SemesterKey, string> = { sp27: "12/31/26" };

const KEY = /^(sp|fa)(\d{2})$/;

export function semesterFor(at: Date = new Date()): SemesterKey {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    year: "2-digit",
    month: "numeric",
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  const key = `${Number(get("month")) >= 8 ? "fa" : "sp"}${get("year")}`;
  const upcoming = next(key);
  return at.toISOString() >= startOf(upcoming) ? upcoming : key;
}

export function semesterLabel(key: SemesterKey): string {
  const m = KEY.exec(key);
  return m ? `${m[1] === "fa" ? "Fall" : "Spring"} 20${m[2]}` : key;
}

function next(key: SemesterKey): SemesterKey {
  const [, term, yy] = KEY.exec(key)!;
  return term === "sp" ? `fa${yy}` : `sp${String(Number(yy) + 1).padStart(2, "0")}`;
}

function startOf(key: SemesterKey): string {
  const [, term, yy] = KEY.exec(key)!;
  const day = OPENED_EARLY[key] ?? `${term === "sp" ? "01" : "08"}/01/${yy}`;
  return parseDeadline(day, "12:00 AM")!.toISOString();
}

/** `start` is inclusive, `end` exclusive. */
export function semesterRange(key: SemesterKey): { start: string; end: string } {
  return { start: startOf(key), end: startOf(next(key)) };
}

/** Every semester from the first with points to the current one, newest first. */
export function semesters(now: Date = new Date()): SemesterKey[] {
  const { end } = semesterRange(semesterFor(now));
  const out: SemesterKey[] = [];
  for (let key = FIRST; startOf(key) < end; key = next(key)) out.unshift(key);
  return out;
}
