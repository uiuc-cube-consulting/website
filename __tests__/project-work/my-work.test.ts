import { boardHref, centralToday, sortMyWork, type MyWorkItem } from "@/features/10-project-workstreams/lib/model";

const item = (over: Partial<MyWorkItem>): MyWorkItem => ({
  id: "i", title: "Item", status: "todo", due_on: null, project_id: "p", project_name: "Alpha", workstream: null, ...over,
});

describe("sortMyWork", () => {
  const today = "2026-11-10";
  it("puts overdue first, then by deadline, then undated", () => {
    const sorted = sortMyWork([
      item({ title: "undated" }),
      item({ title: "later", due_on: "2026-11-20" }),
      item({ title: "late recent", due_on: "2026-11-09" }),
      item({ title: "today", due_on: "2026-11-10" }),
      item({ title: "late old", due_on: "2026-11-01" }),
    ], today);
    expect(sorted.map((i) => i.title)).toEqual(["late old", "late recent", "today", "later", "undated"]);
  });
  it("breaks ties by project, then title, and doesn't mutate its input", () => {
    const input = [item({ title: "b", project_name: "Beta" }), item({ title: "b", project_name: "Alpha" }), item({ title: "a", project_name: "Alpha" })];
    const copy = [...input];
    expect(sortMyWork(input, today).map((i) => `${i.project_name}/${i.title}`)).toEqual(["Alpha/a", "Alpha/b", "Beta/b"]);
    expect(input).toEqual(copy);
  });
});

it("uses the Central calendar date", () => {
  // 03:00 UTC on Nov 11 is still Nov 10 in Chicago.
  expect(centralToday(new Date("2026-11-11T03:00:00Z"))).toBe("2026-11-10");
  expect(centralToday(new Date("2026-11-11T07:00:00Z"))).toBe("2026-11-11");
});

it("links to the project board with My work on", () => {
  expect(boardHref("20000000-0000-4000-8000-000000000001")).toBe("/portal/projects?project=20000000-0000-4000-8000-000000000001&mine=1");
  expect(boardHref("x", false)).toBe("/portal/projects?project=x");
});
