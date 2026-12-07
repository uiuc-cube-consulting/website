let mockSession: { user: { memberId?: string } } | null;
jest.mock("@/auth", () => ({ auth: jest.fn(async () => mockSession) }));
jest.mock("@/features/08-member-matching/lib/store", () => {
  class StoreError extends Error { constructor(message: string, public status = 503) { super(message); } }
  return { StoreError, currentMember: jest.fn(), loadPlacements: jest.fn(), placeMembers: jest.fn() };
});
import { GET, POST } from "@/app/api/project-matching/placements/route";
import * as store from "@/features/08-member-matching/lib/store";

const ME = "10000000-0000-4000-8000-000000000001";
const CYCLE = "30000000-0000-4000-8000-000000000001";
const get = (q = `?cycle=${CYCLE}`) => GET(new Request(`https://cube.test/api/project-matching/placements${q}`));
const post = (body: unknown, origin = "https://cube.test") => POST(new Request("https://cube.test/api/project-matching/placements", {
  method: "POST", headers: { "Content-Type": "application/json", origin }, body: JSON.stringify(body),
}));
const publish = { action: "publish", cycle_id: CYCLE, cohort: "SP27", starts_on: "2027-01-18" };

beforeEach(() => {
  jest.clearAllMocks();
  mockSession = { user: { memberId: ME } };
  (store.currentMember as jest.Mock).mockResolvedValue({ id: ME, role: "exec" });
  (store.loadPlacements as jest.Mock).mockResolvedValue({ members: [], placements: [], publication: null });
});

it("rejects signed-out members and non-exec, for reads and writes", async () => {
  mockSession = null;
  expect((await get()).status).toBe(401);
  mockSession = { user: { memberId: ME } };
  (store.currentMember as jest.Mock).mockResolvedValue({ id: ME, role: "project_manager" });
  expect((await get()).status).toBe(403);
  expect((await post(publish)).status).toBe(403);
  expect(store.loadPlacements).not.toHaveBeenCalled();
  expect(store.placeMembers).not.toHaveBeenCalled();
});

it("serves the draft to exec, privately, and says when the migration hasn't run", async () => {
  const res = await get();
  expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await res.json()).toEqual({ available: true, members: [], placements: [], publication: null });
  expect((await get("?cycle=nope")).status).toBe(400);
  (store.loadPlacements as jest.Mock).mockResolvedValue(null);
  expect(await (await get()).json()).toEqual({ available: false });
});

it("publishes as the session's exec, never a body-supplied actor", async () => {
  expect((await post({ ...publish, actor: "someone" })).status).toBe(200);
  expect(store.placeMembers).toHaveBeenCalledWith(ME, { ...publish, allow_over_capacity: false });
  expect((await post(publish, "https://evil.test")).status).toBe(403);
  expect((await post({ ...publish, starts_on: "2027-01-19" })).status).toBe(400);
});

it("passes the database's refusal through", async () => {
  (store.placeMembers as jest.Mock).mockRejectedValue(new store.StoreError("Some placed members already hold a seat in this cohort.", 409));
  const res = await post(publish);
  expect(res.status).toBe(409);
  expect((await res.json()).error).toMatch(/already hold a seat/);
});
