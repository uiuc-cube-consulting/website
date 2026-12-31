let mockSession: { user: { email: string; role: string; memberId: string } } | null = null;
jest.mock("@/auth", () => ({ auth: jest.fn(() => Promise.resolve(mockSession)) }));

const mockSubmissions = jest.fn();
jest.mock("@/lib/point-submissions-store", () => ({
  listSubmissions: (...a: unknown[]) => mockSubmissions(...a),
}));

const db = {
  members: [
    { id: "m-1", full_name: "Avery Example", email: "avery@x.test", role: "member" },
    { id: "m-2", full_name: "Blake Example", email: "blake@x.test", role: "member" },
    { id: "e-1", full_name: "Exec Example", email: "exec@x.test", role: "exec" },
  ],
  entries: [
    { id: "1", member_id: "m-2", delta: 6, reason: "Blake's private reason", category: "social", created_at: "2026-09-12" },
    { id: "2", member_id: "m-1", delta: 2, reason: "GM attendance", category: "fundamentals", created_at: "2026-09-11" },
  ],
  ledgerError: null as null | { code: string; message: string },
};

jest.mock("@/lib/supabase/server", () => ({
  createServerClient: () => ({
    from: (table: string) => {
      const result = () =>
        table === "members"
          ? { data: db.members, error: null }
          : db.ledgerError
            ? { data: null, error: db.ledgerError }
            : { data: db.entries, error: null };
      const chain = {
        select: () => chain,
        order: () => chain,
        gte: () => chain,
        lt: () => chain,
        then: <T,>(f: (v: unknown) => T) => Promise.resolve(result()).then(f),
      };
      return chain;
    },
  }),
}));

import { GET } from "@/app/api/points/me/route";

beforeEach(() => {
  mockSession = { user: { email: "avery@x.test", role: "member", memberId: "m-1" } };
  db.ledgerError = null;
  mockSubmissions.mockResolvedValue({
    ok: true,
    rows: [
      { id: "s1", status: "pending", event_label: "Case workshop", category: "professional", points: 1, created_at: "2026-09-13" },
      { id: "s2", status: "approved", event_label: "GM", category: "fundamentals", points: 1, created_at: "2026-09-01" },
    ],
  });
});

describe("GET /api/points/me", () => {
  test("401 when signed out", async () => {
    mockSession = null;
    expect((await GET()).status).toBe(401);
  });

  test("exec aren't on the board", async () => {
    mockSession = { user: { email: "exec@x.test", role: "exec", memberId: "e-1" } };
    expect(await (await GET()).json()).toEqual({ onBoard: false });
  });

  test("returns the caller's standing, own entries, and pending submissions only", async () => {
    const body = await (await GET()).json();
    expect(body.standing).toMatchObject({ rank: 2, points: 2, next: { rank: 1, points: 6, gap: 4 } });
    expect(body.recent).toEqual([
      { id: "2", delta: 2, reason: "GM attendance", category: "fundamentals", created_at: "2026-09-11" },
    ]);
    expect(body.pending.map((p: { id: string }) => p.id)).toEqual(["s1"]);
    expect(mockSubmissions).toHaveBeenCalledWith({ memberId: "m-1" });
    // Nothing about other members beyond the score above.
    const text = JSON.stringify(body);
    expect(text).not.toContain("Blake");
    expect(text).not.toContain("private reason");
  });

  test("a missing ledger table is reported, not a 500", async () => {
    db.ledgerError = { code: "42P01", message: "relation does not exist" };
    expect(await (await GET()).json()).toEqual({ onBoard: true, ledgerMissing: true });
  });

  test("submissions not set up yet: standing still loads", async () => {
    mockSubmissions.mockResolvedValue({ ok: false, missing: true, error: "missing" });
    const body = await (await GET()).json();
    expect(body.submissionsAvailable).toBe(false);
    expect(body.pending).toEqual([]);
    expect(body.standing.rank).toBe(2);
  });
});
