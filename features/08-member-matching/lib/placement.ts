// Placement board (#87): pure logic for drafting teams from preferences.
// Server and client share it; nothing here reads or writes the database.
import { InputError, UUID, type Member, type Preference, type Project } from "./model";

export const SEATS = ["project_manager", "senior_consultant", "consultant"] as const;
export type Seat = typeof SEATS[number];
export const SEAT_LABEL: Record<Seat, string> = { project_manager: "PM", senior_consultant: "SC", consultant: "Consultant" };
export type Placement = { member_id: string; project_id: string; seat: Seat };
export type Publication = { cycle_id: string; cohort: string; starts_on: string; seats: number; published_at: string };
export type PlacementBoardData = {
  members: Member[]; placements: Placement[]; publication: Publication | null;
};

/** 1, 2 or 3 when the member ranked this project; null when they didn't. */
export function choiceRank(pref: Pick<Preference, "ranked_project_ids"> | undefined, projectId: string): 1 | 2 | 3 | null {
  const i = pref?.ranked_project_ids.indexOf(projectId) ?? -1;
  return i >= 0 && i < 3 ? ((i + 1) as 1 | 2 | 3) : null;
}

export type Summary = {
  members: number; placed: number; unplaced: number;
  byChoice: { 1: number; 2: number; 3: number; unranked: number };
  /** Share of placed members on that choice, 0–100, rounded. */
  percent: { 1: number; 2: number; 3: number; unranked: number };
  under: string[]; over: string[];
};
export function summarize(args: { memberIds: string[]; placements: Placement[]; preferences: Preference[]; projects: Project[] }): Summary {
  const { memberIds, placements, preferences, projects } = args;
  const prefOf = new Map(preferences.map((p) => [p.member_id, p]));
  const byChoice = { 1: 0, 2: 0, 3: 0, unranked: 0 };
  for (const p of placements) byChoice[choiceRank(prefOf.get(p.member_id), p.project_id) ?? "unranked"]++;
  const placed = placements.length;
  const pct = (n: number) => (placed ? Math.round((n / placed) * 100) : 0);
  const size = (id: string) => placements.filter((p) => p.project_id === id).length;
  return {
    members: memberIds.length, placed, unplaced: memberIds.filter((id) => !placements.some((p) => p.member_id === id)).length,
    byChoice, percent: { 1: pct(byChoice[1]), 2: pct(byChoice[2]), 3: pct(byChoice[3]), unranked: pct(byChoice.unranked) },
    under: projects.filter((p) => size(p.id) < p.capacity).map((p) => p.id),
    over: projects.filter((p) => size(p.id) > p.capacity).map((p) => p.id),
  };
}

export const SUGGEST_EXPLANATION =
  "Suggest keeps everyone already placed and fills the rest in rounds: first everyone's 1st choice, then 2nd, then 3rd, never past a team's planned size. When more people want a team than it has seats left in a round, whoever submitted preferences first gets the seat (then alphabetical). People with no preferences, or whose choices are all full, stay Unplaced. Everyone is placed as a consultant; set PM and SC seats yourself.";

/** A transparent greedy fill. See SUGGEST_EXPLANATION. Returns a new placement list; never removes anyone. */
export function suggest(args: { members: Pick<Member, "id" | "full_name">[]; preferences: Preference[]; projects: Project[]; placements: Placement[] }): Placement[] {
  const { members, preferences, projects, placements } = args;
  const out = [...placements];
  const placed = new Set(out.map((p) => p.member_id));
  const left = new Map(projects.map((p) => [p.id, p.capacity - out.filter((x) => x.project_id === p.id).length]));
  const nameOf = new Map(members.map((m) => [m.id, m.full_name ?? ""]));
  const queue = preferences
    .filter((p) => nameOf.has(p.member_id) && !placed.has(p.member_id))
    .sort((a, b) => a.updated_at.localeCompare(b.updated_at) || (nameOf.get(a.member_id) ?? "").localeCompare(nameOf.get(b.member_id) ?? "") || a.member_id.localeCompare(b.member_id));
  for (let round = 0; round < 3; round++) {
    for (const pref of queue) {
      if (placed.has(pref.member_id)) continue;
      const project = pref.ranked_project_ids[round];
      if (!project || (left.get(project) ?? 0) <= 0) continue;
      out.push({ member_id: pref.member_id, project_id: project, seat: "consultant" });
      placed.add(pref.member_id);
      left.set(project, (left.get(project) ?? 0) - 1);
    }
  }
  return out;
}

// ── Request parsing ────────────────────────────────────────────────────────
export type PlacementAction =
  | { action: "save_draft"; cycle_id: string; placements: Placement[] }
  | { action: "publish"; cycle_id: string; cohort: string; starts_on: string; allow_over_capacity: boolean };

function id(value: unknown, label: string): string {
  if (typeof value !== "string" || !UUID.test(value)) throw new InputError(`Invalid ${label}.`);
  return value;
}
export function parsePlacementAction(value: unknown): PlacementAction {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new InputError("Expected an object.");
  const v = value as Record<string, unknown>;
  const cycle_id = id(v.cycle_id, "semester");
  if (v.action === "save_draft") {
    if (!Array.isArray(v.placements) || v.placements.length > 500) throw new InputError("Expected up to 500 placements.");
    const placements = v.placements.map((p) => {
      const r = (p ?? {}) as Record<string, unknown>;
      if (!(SEATS as readonly unknown[]).includes(r.seat)) throw new InputError("Choose PM, SC or consultant for each seat.");
      return { member_id: id(r.member_id, "member"), project_id: id(r.project_id, "project"), seat: r.seat as Seat };
    });
    if (new Set(placements.map((p) => p.member_id)).size !== placements.length) throw new InputError("Each member can be placed on one project.");
    return { action: "save_draft", cycle_id, placements };
  }
  if (v.action === "publish") {
    const cohort = typeof v.cohort === "string" ? v.cohort.trim() : "";
    if (!/^[A-Za-z0-9 _-]{1,20}$/.test(cohort)) throw new InputError("Name the cohort with up to 20 letters or numbers, e.g. SP27.");
    const starts_on = typeof v.starts_on === "string" ? v.starts_on : "";
    const day = new Date(`${starts_on}T12:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(starts_on) || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== starts_on) throw new InputError("Choose the Monday of Week 1.");
    if (day.getUTCDay() !== 1) throw new InputError("Week 1 must start on a Monday.");
    return { action: "publish", cycle_id, cohort, starts_on, allow_over_capacity: v.allow_over_capacity === true };
  }
  throw new InputError("Unknown placement action.");
}
