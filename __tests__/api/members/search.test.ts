/**
 * GET /api/members/search: the member picker behind strikes and other forms.
 */

import { NextRequest } from "next/server";
import { likeEscape } from "@/lib/supabase/like";

let mockSession: Record<string, unknown> | null = null;
jest.mock("@/auth", () => ({
  auth: jest.fn(() => Promise.resolve(mockSession)),
}));

const mockIlike = jest.fn();
let mockResult: { data: unknown[] | null; error: unknown } = { data: [], error: null };
jest.mock("@/lib/supabase/server", () => ({
  createServerClient: () => ({
    from: () => {
      const chain = {
        select: () => chain,
        ilike: (col: string, pattern: string) => {
          mockIlike(col, pattern);
          return chain;
        },
        limit: () => Promise.resolve(mockResult),
      };
      return chain;
    },
  }),
}));

import { GET } from "@/app/api/members/search/route";
import { MAX_QUERY_LENGTH } from "@/lib/member-search";

function search(q: string) {
  return GET(new NextRequest(`http://localhost/api/members/search?q=${encodeURIComponent(q)}`));
}

beforeEach(() => {
  mockSession = { user: { email: "member@illinois.edu" } };
  mockResult = { data: [], error: null };
  mockIlike.mockClear();
});

describe("likeEscape", () => {
  it("escapes %, _ and the escape character", () => {
    expect(likeEscape("50%_off\\")).toBe("50\\%\\_off\\\\");
  });

  it("leaves ordinary text alone", () => {
    expect(likeEscape("Ada Lovelace")).toBe("Ada Lovelace");
  });
});

describe("GET /api/members/search", () => {
  it("returns 401 when signed out", async () => {
    mockSession = null;
    const res = await search("Ada");
    expect(res.status).toBe(401);
    expect(mockIlike).not.toHaveBeenCalled();
  });

  it("escapes wildcards so % and _ match literally", async () => {
    await search("a_%");
    expect(mockIlike).toHaveBeenCalledWith("full_name", "%a\\_\\%%");
  });

  it("does not query for a lone wildcard", async () => {
    const res = await search("%");
    expect(await res.json()).toEqual({ members: [] });
    expect(mockIlike).not.toHaveBeenCalled();
  });

  it("returns nothing for a query shorter than two characters", async () => {
    const res = await search(" a ");
    expect(await res.json()).toEqual({ members: [] });
    expect(mockIlike).not.toHaveBeenCalled();
  });

  it("returns nothing for an overlong query", async () => {
    const res = await search("x".repeat(MAX_QUERY_LENGTH + 1));
    expect(await res.json()).toEqual({ members: [] });
    expect(mockIlike).not.toHaveBeenCalled();
  });

  it("maps rows to { id, name, email }", async () => {
    mockResult = { data: [{ id: "m1", full_name: "Ada Lovelace", email: "ada@example.com" }], error: null };
    const res = await search("Ada");
    expect(await res.json()).toEqual({
      members: [{ id: "m1", name: "Ada Lovelace", email: "ada@example.com" }],
    });
  });

  it("returns 500 when the query fails", async () => {
    mockResult = { data: null, error: { message: "boom" } };
    jest.spyOn(console, "error").mockImplementation(() => {});
    const res = await search("Ada");
    expect(res.status).toBe(500);
  });
});
