import { semesterFor, semesterLabel, semesterRange, semesters } from "@/lib/semester";

test("the semester turns over at midnight Central, not UTC", () => {
  expect(semesterFor(new Date("2028-01-01T05:59:00Z"))).toBe("fa27");
  expect(semesterFor(new Date("2028-01-01T06:00:00Z"))).toBe("sp28");
  expect(semesterFor(new Date("2027-08-01T04:59:00Z"))).toBe("sp27");
  expect(semesterFor(new Date("2027-08-01T05:00:00Z"))).toBe("fa27");
});

test("Spring 2027 opened a day early", () => {
  expect(semesterFor(new Date("2026-12-31T05:59:00Z"))).toBe("fa26");
  expect(semesterFor(new Date("2026-12-31T06:00:00Z"))).toBe("sp27");
  expect(semesterFor(new Date("2027-01-15T12:00:00Z"))).toBe("sp27");
});

test("ranges meet exactly, so every entry counts in one semester", () => {
  expect(semesterRange("fa26")).toEqual({ start: "2026-08-01T05:00:00.000Z", end: "2026-12-31T06:00:00.000Z" });
  expect(semesterRange("sp27").start).toBe(semesterRange("fa26").end);
  expect(semesterRange("fa27").start).toBe(semesterRange("sp27").end);
});

test("lists semesters newest first", () => {
  expect(semesters(new Date("2026-12-30T20:00:00Z"))).toEqual(["fa26"]);
  expect(semesters(new Date("2027-09-01T00:00:00Z"))).toEqual(["fa27", "sp27", "fa26"]);
  expect(semesterLabel("sp27")).toBe("Spring 2027");
});
