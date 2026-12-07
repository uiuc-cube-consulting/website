// "Add to calendar" for portal events: Google and Outlook links, and an
// iCalendar (.ics) file for Apple Calendar and everything else. Pure, so it is
// safe in client components and testable.
//
// The club calendar is private, so Google's own htmlLink usually doesn't open
// for members (see lib/calendar.ts). These copy the event into the member's own
// calendar instead.
//
// Times. A timed event is an instant and is written in UTC ("…Z"); each app
// converts to the member's zone. An all-day event is a bare date and is written
// as one, never converted, or it slides a day for anyone west of UTC.
//
// All-day ends are EXCLUSIVE in Google's API, in iCalendar, and in both link
// formats: a one-day event on the 3rd ends on the 4th. CalendarEvent already
// stores the exclusive end; a missing or non-advancing end is treated as one day.

import type { CalendarEvent } from "./calendar-format";

/** UID domain for .ics events, so re-importing updates rather than duplicates. */
const UID_DOMAIN = "cubeconsulting.org";

function compactDate(ymd: string): string {
  return ymd.slice(0, 10).replace(/-/g, "");
}

function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** YYYYMMDDTHHMMSSZ */
export function utcStamp(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/** The all-day end, exclusive, never before the day after the start. */
function allDayEnd(event: CalendarEvent): string {
  const start = event.start.slice(0, 10);
  const end = event.end.slice(0, 10);
  return end > start ? end : addDays(start, 1);
}

/** A timed end, never before the start. */
function timedEnd(event: CalendarEvent): string {
  return new Date(event.end).getTime() >= new Date(event.start).getTime() ? event.end : event.start;
}

/** Google Calendar descriptions may carry HTML; .ics and Outlook want text. */
export function plainText(s: string): string {
  return s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function googleCalendarUrl(event: CalendarEvent): string {
  const dates = event.allDay
    ? `${compactDate(event.start)}/${compactDate(allDayEnd(event))}`
    : `${utcStamp(event.start)}/${utcStamp(timedEnd(event))}`;
  const params = new URLSearchParams({ action: "TEMPLATE", text: event.title, dates });
  if (event.description) params.set("details", event.description);
  if (event.location) params.set("location", event.location);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/**
 * Outlook on the web. outlook.office.com is the Microsoft 365 host, which is
 * what university accounts use; personal Outlook.com accounts are redirected.
 */
export function outlookUrl(event: CalendarEvent): string {
  const params = new URLSearchParams({
    path: "/calendar/action/compose",
    rru: "addevent",
    subject: event.title,
  });
  if (event.allDay) {
    params.set("startdt", event.start.slice(0, 10));
    params.set("enddt", allDayEnd(event));
    params.set("allday", "true");
  } else {
    params.set("startdt", new Date(event.start).toISOString());
    params.set("enddt", new Date(timedEnd(event)).toISOString());
  }
  if (event.description) params.set("body", plainText(event.description));
  if (event.location) params.set("location", event.location);
  return `https://outlook.office.com/calendar/0/action/compose?${params.toString()}`;
}

/** RFC 5545 §3.3.11: backslash, semicolon, comma, and newlines are escaped. */
export function escapeIcsText(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/**
 * RFC 5545 §3.1: lines longer than 75 octets are folded with CRLF + a space.
 * Counted in UTF-8 bytes, and never splitting a multi-byte character.
 */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    // The first line may hold 75 octets; continuations start with a space, so 74.
    const limit = out.length === 0 ? 75 : 74;
    if (bytes + size > limit) {
      out.push(current);
      current = "";
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join("\r\n ");
}

function vevent(event: CalendarEvent, now: Date): string[] {
  const lines = [
    "BEGIN:VEVENT",
    `UID:${event.id}@${UID_DOMAIN}`,
    `DTSTAMP:${utcStamp(now)}`,
  ];
  if (event.allDay) {
    lines.push(`DTSTART;VALUE=DATE:${compactDate(event.start)}`);
    lines.push(`DTEND;VALUE=DATE:${compactDate(allDayEnd(event))}`);
  } else {
    lines.push(`DTSTART:${utcStamp(event.start)}`);
    lines.push(`DTEND:${utcStamp(timedEnd(event))}`);
  }
  lines.push(`SUMMARY:${escapeIcsText(event.title)}`);
  if (event.location) lines.push(`LOCATION:${escapeIcsText(event.location)}`);
  if (event.description) lines.push(`DESCRIPTION:${escapeIcsText(plainText(event.description))}`);
  lines.push("END:VEVENT");
  return lines;
}

/** A complete .ics file holding these events (one, or a set such as "all GMs"). */
export function toIcsCalendar(events: CalendarEvent[], opts: { now?: Date; name?: string } = {}): string {
  const now = opts.now ?? new Date();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CUBE Consulting//Portal Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...(opts.name ? [`X-WR-CALNAME:${escapeIcsText(opts.name)}`] : []),
    ...events.flatMap((e) => vevent(e, now)),
    "END:VCALENDAR",
  ];
  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}

export function toIcs(event: CalendarEvent, opts: { now?: Date } = {}): string {
  return toIcsCalendar([event], opts);
}

/** A safe download name: "Fall GM.ics". */
export function icsFilename(title: string): string {
  const base = title.replace(/[^A-Za-z0-9 ._-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  return `${base || "event"}.ics`;
}

/** Google Calendar event ids, including recurring instances ("abc_20260903T230000Z"). */
export function isEventId(id: string): boolean {
  return /^[A-Za-z0-9_-]{1,256}$/.test(id);
}

/** General body meetings, however the calendar titles them. */
export function isGeneralMeeting(event: Pick<CalendarEvent, "title">): boolean {
  return /\b(GMs?|GBMs?|general (body )?meetings?)\b/i.test(event.title);
}

/** The end of the club semester containing `now`: May 31, July 31, or Dec 31. */
export function semesterEnd(now: Date): Date {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth(); // 0-based
  const endMonth = m <= 4 ? 5 : m <= 6 ? 7 : 12; // exclusive month index
  return new Date(Date.UTC(y, endMonth, 1));
}
