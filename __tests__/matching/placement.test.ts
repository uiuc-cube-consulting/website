import { choiceRank, parsePlacementAction, suggest, summarize, type Placement } from "@/features/08-member-matching/lib/placement";
import type { Preference, Project } from "@/features/08-member-matching/lib/model";

const P1 = "40000000-0000-4000-8000-000000000001", P2 = "40000000-0000-4000-8000-000000000002", P3 = "40000000-0000-4000-8000-000000000003";
const CYCLE = "30000000-0000-4000-8000-000000000001";
const project = (id: string, capacity: number): Project => ({ id, cycle_id: CYCLE, title: id.slice(-1), client: "", summary: "", tags: [], capacity });
const pref = (member_id: string, ranked: string[], updated_at = "2026-09-01T00:00:00Z"): Preference =>
  ({ cycle_id: CYCLE, member_id, ranked_project_ids: ranked, hours_per_week: 5, notes: "", updated_at });
const member = (id: string, full_name = id) => ({ id, full_name });

describe("choiceRank", () => {
  it("is the member's rank for a project, or null", () => {
    const p = pref("a", [P2, P1]);
    expect(choiceRank(p, P2)).toBe(1);
    expect(choiceRank(p, P1)).toBe(2);
    expect(choiceRank(p, P3)).toBeNull();
    expect(choiceRank(undefined, P1)).toBeNull();
  });
});

describe("suggest", () => {
  const projects = [project(P1, 1), project(P2, 2)];
  it("fills 1st choices first, then 2nd, respecting team size", () => {
    const out = suggest({
      members: [member("a"), member("b"), member("c")],
      preferences: [pref("a", [P1, P2]), pref("b", [P1, P2], "2026-09-02T00:00:00Z"), pref("c", [P2])],
      projects, placements: [],
    });
    expect(out).toEqual([
      { member_id: "a", project_id: P1, seat: "consultant" },
      { member_id: "c", project_id: P2, seat: "consultant" },
      { member_id: "b", project_id: P2, seat: "consultant" },
    ]);
  });
  it("breaks ties by earliest submission, then name", () => {
    const later = suggest({ members: [member("a", "Zed"), member("b", "Amy")], preferences: [pref("a", [P1], "2026-09-01T00:00:00Z"), pref("b", [P1], "2026-09-05T00:00:00Z")], projects, placements: [] });
    expect(later.map((p) => p.member_id)).toEqual(["a"]);
    const sameTime = suggest({ members: [member("a", "Zed"), member("b", "Amy")], preferences: [pref("a", [P1]), pref("b", [P1])], projects, placements: [] });
    expect(sameTime.map((p) => p.member_id)).toEqual(["b"]);
  });
  it("leaves people unplaced when their choices are full or they ranked nothing", () => {
    const out = suggest({ members: [member("a"), member("b"), member("c")], preferences: [pref("a", [P1]), pref("b", [P1])], projects, placements: [] });
    expect(out.map((p) => p.member_id)).toEqual(["a"]);
  });
  it("keeps existing placements, counts them against size, and ignores non-roster preferences", () => {
    const existing: Placement[] = [{ member_id: "x", project_id: P1, seat: "project_manager" }];
    const out = suggest({ members: [member("x"), member("a")], preferences: [pref("a", [P1, P2]), pref("ghost", [P2])], projects, placements: existing });
    expect(out).toEqual([existing[0], { member_id: "a", project_id: P2, seat: "consultant" }]);
  });
});

describe("summarize", () => {
  it("reports choice shares, unplaced, and teams off size", () => {
    const projects = [project(P1, 1), project(P2, 3)];
    const s = summarize({
      memberIds: ["a", "b", "c", "d"],
      placements: [{ member_id: "a", project_id: P1, seat: "consultant" }, { member_id: "b", project_id: P1, seat: "consultant" }, { member_id: "c", project_id: P2, seat: "consultant" }],
      preferences: [pref("a", [P1]), pref("b", [P2, P1]), pref("c", [P1])],
      projects,
    });
    expect(s.byChoice).toEqual({ 1: 1, 2: 1, 3: 0, unranked: 1 });
    expect(s.percent).toEqual({ 1: 33, 2: 33, 3: 0, unranked: 33 });
    expect(s.unplaced).toBe(1);
    expect(s.over).toEqual([P1]);
    expect(s.under).toEqual([P2]);
  });
});

describe("parsePlacementAction", () => {
  const A = "10000000-0000-4000-8000-000000000001";
  it("parses a draft and rejects bad seats, ids and double placements", () => {
    const placements = [{ member_id: A, project_id: P1, seat: "senior_consultant" }];
    expect(parsePlacementAction({ action: "save_draft", cycle_id: CYCLE, placements })).toEqual({ action: "save_draft", cycle_id: CYCLE, placements });
    expect(() => parsePlacementAction({ action: "save_draft", cycle_id: CYCLE, placements: [{ ...placements[0], seat: "boss" }] })).toThrow();
    expect(() => parsePlacementAction({ action: "save_draft", cycle_id: CYCLE, placements: [{ ...placements[0], member_id: "x" }] })).toThrow();
    expect(() => parsePlacementAction({ action: "save_draft", cycle_id: CYCLE, placements: [placements[0], { ...placements[0], project_id: P2 }] })).toThrow();
  });
  it("parses publish: cohort, a Monday start, and an explicit override only", () => {
    expect(parsePlacementAction({ action: "publish", cycle_id: CYCLE, cohort: " SP27 ", starts_on: "2027-01-18", allow_over_capacity: "yes" }))
      .toEqual({ action: "publish", cycle_id: CYCLE, cohort: "SP27", starts_on: "2027-01-18", allow_over_capacity: false });
    expect(() => parsePlacementAction({ action: "publish", cycle_id: CYCLE, cohort: "SP27", starts_on: "2027-01-19" })).toThrow(/Monday/);
    expect(() => parsePlacementAction({ action: "publish", cycle_id: CYCLE, cohort: "", starts_on: "2027-01-18" })).toThrow();
    expect(() => parsePlacementAction({ action: "publish", cycle_id: CYCLE, cohort: "<b>", starts_on: "2027-01-18" })).toThrow();
    expect(() => parsePlacementAction({ action: "wipe", cycle_id: CYCLE })).toThrow();
  });
});
