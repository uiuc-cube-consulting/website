import { buildStandings, standingFor, type RosterMember } from "@/lib/points";

const roster: RosterMember[] = [
  { id: "a", full_name: "Avery", email: "a@x.test", role: "member" },
  { id: "b", full_name: "Blake", email: "b@x.test", role: "member" },
  { id: "c", full_name: "Casey", email: "c@x.test", role: "member" },
  { id: "d", full_name: "Drew", email: "d@x.test", role: "member" },
  { id: "x", full_name: "Exec", email: "x@x.test", role: "exec" },
];

const board = (points: Record<string, number>) =>
  buildStandings(
    roster,
    Object.entries(points).map(([member_id, delta]) => ({ member_id, delta, category: "social" as const }))
  );

describe("standingFor", () => {
  // a 10, b 10, c 5, d 3 → ranks 1, 1, 3, 4
  const rows = board({ a: 10, b: 10, c: 5, d: 3 });

  test("rank, total, and the score immediately above", () => {
    expect(standingFor(rows, "d")).toMatchObject({
      rank: 4,
      points: 3,
      boardSize: 4,
      tiedWith: 0,
      next: { rank: 3, points: 5, gap: 2 },
    });
  });

  test("a gap to a tied rank points at the shared rank", () => {
    expect(standingFor(rows, "c")?.next).toEqual({ rank: 1, points: 10, gap: 5 });
  });

  test("ties share a rank and nobody is above first place", () => {
    expect(standingFor(rows, "b")).toMatchObject({ rank: 1, tiedWith: 1, next: null });
  });

  test("an all-zero board has everyone first, with no one to catch", () => {
    expect(standingFor(board({}), "c")).toMatchObject({ rank: 1, points: 0, tiedWith: 3, next: null });
  });

  test("the category split comes through", () => {
    expect(standingFor(rows, "a")?.categories.social).toBe(10);
  });

  test("exec and unknown members have no standing", () => {
    expect(standingFor(rows, "x")).toBeNull();
    expect(standingFor(rows, "nobody")).toBeNull();
  });
});
