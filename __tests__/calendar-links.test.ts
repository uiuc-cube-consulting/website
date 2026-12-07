import type { CalendarEvent } from "@/lib/calendar-format";
import {
  escapeIcsText,
  foldIcsLine,
  googleCalendarUrl,
  icsFilename,
  isEventId,
  isGeneralMeeting,
  outlookUrl,
  plainText,
  semesterEnd,
  toIcs,
  toIcsCalendar,
} from "@/lib/calendar-links";

const NOW = new Date("2026-09-01T12:00:00Z");

const timed: CalendarEvent = {
  id: "gm1",
  title: "Fall GM",
  description: "Bring a laptop, please; doors at 6",
  location: "Noyes 100, Urbana",
  // 7–8:30pm CDT
  start: "2026-09-03T19:00:00-05:00",
  end: "2026-09-03T20:30:00-05:00",
  allDay: false,
};

const oneDay: CalendarEvent = { id: "quad", title: "Quad Day", start: "2026-08-23", end: "2026-08-24", allDay: true };
const retreat: CalendarEvent = { id: "ret", title: "Retreat", start: "2026-10-09", end: "2026-10-12", allDay: true };

const ics = (e: CalendarEvent) => toIcs(e, { now: NOW });
const unfold = (s: string) => s.replace(/\r\n /g, "");

describe("googleCalendarUrl", () => {
  test("timed events are UTC instants", () => {
    const u = new URL(googleCalendarUrl(timed));
    expect(u.origin + u.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(u.searchParams.get("action")).toBe("TEMPLATE");
    expect(u.searchParams.get("dates")).toBe("20260904T000000Z/20260904T013000Z");
    expect(u.searchParams.get("text")).toBe("Fall GM");
    expect(u.searchParams.get("location")).toBe("Noyes 100, Urbana");
  });

  test("a one-day all-day event ends the next day (exclusive)", () => {
    expect(new URL(googleCalendarUrl(oneDay)).searchParams.get("dates")).toBe("20260823/20260824");
  });

  test("an all-day event with no real end still covers its day", () => {
    const u = new URL(googleCalendarUrl({ ...oneDay, end: oneDay.start }));
    expect(u.searchParams.get("dates")).toBe("20260823/20260824");
  });

  test("a multi-day event keeps its whole span", () => {
    expect(new URL(googleCalendarUrl(retreat)).searchParams.get("dates")).toBe("20261009/20261012");
  });
});

describe("outlookUrl", () => {
  test("timed events", () => {
    const u = new URL(outlookUrl(timed));
    expect(u.hostname).toBe("outlook.office.com");
    expect(u.searchParams.get("startdt")).toBe("2026-09-04T00:00:00.000Z");
    expect(u.searchParams.get("enddt")).toBe("2026-09-04T01:30:00.000Z");
    expect(u.searchParams.get("allday")).toBeNull();
  });

  test("all-day events", () => {
    const u = new URL(outlookUrl(retreat));
    expect(u.searchParams.get("startdt")).toBe("2026-10-09");
    expect(u.searchParams.get("enddt")).toBe("2026-10-12");
    expect(u.searchParams.get("allday")).toBe("true");
  });
});

describe("toIcs", () => {
  test("timed events use UTC DTSTART/DTEND", () => {
    const body = ics(timed);
    expect(body).toContain("DTSTART:20260904T000000Z\r\n");
    expect(body).toContain("DTEND:20260904T013000Z\r\n");
    expect(body).toContain("DTSTAMP:20260901T120000Z\r\n");
    expect(body).toContain("UID:gm1@cubeconsulting.org\r\n");
  });

  test("all-day events use VALUE=DATE with an exclusive end", () => {
    const body = ics(oneDay);
    expect(body).toContain("DTSTART;VALUE=DATE:20260823\r\n");
    expect(body).toContain("DTEND;VALUE=DATE:20260824\r\n");
  });

  test("multi-day all-day events", () => {
    expect(ics(retreat)).toContain("DTEND;VALUE=DATE:20261012\r\n");
  });

  test("escapes commas, semicolons, backslashes, and newlines", () => {
    expect(escapeIcsText("a,b;c\\d\ne")).toBe("a\\,b\;c\\\\d\\ne");
    const body = unfold(ics(timed));
    expect(body).toContain("LOCATION:Noyes 100\\, Urbana\r\n");
    expect(body).toContain("DESCRIPTION:Bring a laptop\\, please\; doors at 6\r\n");
  });

  test("uses CRLF and wraps one VEVENT per event in a VCALENDAR", () => {
    const body = toIcsCalendar([timed, oneDay], { now: NOW, name: "GMs" });
    expect(body.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(body.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(body).not.toMatch(/[^\r]\n/);
  });

  test("HTML descriptions become plain text", () => {
    expect(plainText("Line one<br>Line <b>two</b> &amp; more")).toBe("Line one\nLine two & more");
  });
});

describe("foldIcsLine", () => {
  const octets = (s: string) => new TextEncoder().encode(s).length;

  test("folds lines longer than 75 octets", () => {
    const line = "DESCRIPTION:" + "x".repeat(200);
    const folded = foldIcsLine(line);
    for (const part of folded.split("\r\n")) expect(octets(part)).toBeLessThanOrEqual(75);
    expect(folded.split("\r\n").slice(1).every((p) => p.startsWith(" "))).toBe(true);
    expect(folded.replace(/\r\n /g, "")).toBe(line);
  });

  test("never splits a multi-byte character", () => {
    const line = "SUMMARY:" + "é—".repeat(40);
    const folded = foldIcsLine(line);
    for (const part of folded.split("\r\n")) expect(octets(part)).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, "")).toBe(line);
  });

  test("short lines are unchanged", () => {
    expect(foldIcsLine("SUMMARY:GM")).toBe("SUMMARY:GM");
  });
});

describe("helpers", () => {
  test("icsFilename", () => {
    expect(icsFilename('Fall GM: "Kickoff" / Q&A')).toBe("Fall GM Kickoff Q A.ics");
    expect(icsFilename("🎉")).toBe("event.ics");
  });

  test("isEventId accepts Google ids and recurring instances only", () => {
    expect(isEventId("abc123")).toBe(true);
    expect(isEventId("abc123_20260903T230000Z")).toBe(true);
    expect(isEventId("../secrets")).toBe(false);
    expect(isEventId("")).toBe(false);
  });

  test("isGeneralMeeting", () => {
    expect(isGeneralMeeting({ title: "Fall GM #3" })).toBe(true);
    expect(isGeneralMeeting({ title: "GBM" })).toBe(true);
    expect(isGeneralMeeting({ title: "General Body Meeting" })).toBe(true);
    expect(isGeneralMeeting({ title: "PM sync" })).toBe(false);
    expect(isGeneralMeeting({ title: "Algorithms study" })).toBe(false);
  });

  test("semesterEnd", () => {
    expect(semesterEnd(new Date("2026-09-15T00:00:00Z")).toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(semesterEnd(new Date("2026-02-15T00:00:00Z")).toISOString()).toBe("2026-06-01T00:00:00.000Z");
    expect(semesterEnd(new Date("2026-06-15T00:00:00Z")).toISOString()).toBe("2026-08-01T00:00:00.000Z");
  });
});
