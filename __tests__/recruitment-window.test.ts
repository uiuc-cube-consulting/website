import { applicationsOpen, parseDeadline } from "@/lib/recruitment-window";
import { RECRUITMENT } from "@/lib/content";

describe("parseDeadline", () => {
  test("reads the copy as Central time (CDT in August)", () => {
    expect(parseDeadline("08/28/26", "11:59 PM")?.toISOString()).toBe("2026-08-29T04:59:00.000Z");
  });

  test("uses CST in winter", () => {
    expect(parseDeadline("01/15/2027", "9:00 AM")?.toISOString()).toBe("2027-01-15T15:00:00.000Z");
  });

  test("12 AM and 12 PM", () => {
    expect(parseDeadline("08/28/26", "12:00 AM")?.toISOString()).toBe("2026-08-28T05:00:00.000Z");
    expect(parseDeadline("08/28/26", "12:30 PM")?.toISOString()).toBe("2026-08-28T17:30:00.000Z");
  });

  test("unrecognised copy is null", () => {
    expect(parseDeadline("Aug 28", "11:59 PM")).toBeNull();
    expect(parseDeadline("08/28/26", "midnight")).toBeNull();
  });
});

describe("applicationsOpen", () => {
  const opens = parseDeadline(RECRUITMENT.appsOpen, RECRUITMENT.appsOpenTime)!;
  const deadline = parseDeadline(RECRUITMENT.appsDue, RECRUITMENT.appsDueTime)!;

  test("closed until applications open", () => {
    expect(applicationsOpen(new Date(opens.getTime() - 60_000))).toBe(false);
    expect(applicationsOpen(opens)).toBe(true);
  });

  test("open up to the deadline, closed after", () => {
    expect(applicationsOpen(new Date(deadline.getTime() - 60_000))).toBe(true);
    expect(applicationsOpen(deadline)).toBe(true);
    expect(applicationsOpen(new Date(deadline.getTime() + 60_000))).toBe(false);
  });
});
