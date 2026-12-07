import { NextRequest } from "next/server";

let mockSession: { user?: { email?: string | null } } | null = null;
const mockFetchEvent = jest.fn();
const mockFetchUpcoming = jest.fn();

jest.mock("@/auth", () => ({ auth: jest.fn(() => Promise.resolve(mockSession)) }));
jest.mock("@/lib/calendar", () => ({
  fetchEvent: (...a: unknown[]) => mockFetchEvent(...a),
  fetchUpcomingEvents: (...a: unknown[]) => mockFetchUpcoming(...a),
}));

import { GET as getOne } from "@/app/api/calendar/[id]/ics/route";
import { GET as getSet } from "@/app/api/calendar/ics/route";

const event = { id: "gm1", title: "Fall GM", start: "2026-09-03T19:00:00-05:00", end: "2026-09-03T20:00:00-05:00", allDay: false };
const one = (id: string) => getOne(new NextRequest(`https://portal.test/api/calendar/${id}/ics`), { params: Promise.resolve({ id }) });

beforeEach(() => {
  mockSession = { user: { email: "member@illinois.edu" } };
  mockFetchEvent.mockReset();
  mockFetchUpcoming.mockReset();
});

describe("GET /api/calendar/[id]/ics", () => {
  test("401 when signed out", async () => {
    mockSession = null;
    expect((await one("gm1")).status).toBe(401);
    expect(mockFetchEvent).not.toHaveBeenCalled();
  });

  test("returns text/calendar with a filename", async () => {
    mockFetchEvent.mockResolvedValue({ ok: true, event });
    const res = await one("gm1");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="Fall GM.ics"');
    expect(await res.text()).toContain("SUMMARY:Fall GM");
  });

  test("404 for a malformed id, without calling Google", async () => {
    expect((await one("../x")).status).toBe(404);
    expect(mockFetchEvent).not.toHaveBeenCalled();
  });

  test("passes through not-found", async () => {
    mockFetchEvent.mockResolvedValue({ ok: false, status: 404, error: "Event not found." });
    expect((await one("gone")).status).toBe(404);
  });
});

describe("GET /api/calendar/ics?set=gms", () => {
  const set = (q = "?set=gms") => getSet(new NextRequest(`https://portal.test/api/calendar/ics${q}`));

  test("401 when signed out", async () => {
    mockSession = null;
    expect((await set()).status).toBe(401);
  });

  test("400 for an unknown set", async () => {
    expect((await set("?set=all")).status).toBe(400);
  });

  test("includes only general meetings", async () => {
    mockFetchUpcoming.mockResolvedValue({
      ok: true,
      events: [event, { ...event, id: "pm", title: "PM sync" }, { ...event, id: "gm2", title: "GBM #4" }],
    });
    const body = await (await set()).text();
    expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(body).not.toContain("PM sync");
  });
});
