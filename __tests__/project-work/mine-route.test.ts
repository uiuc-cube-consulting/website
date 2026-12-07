let mockSession: { user: { memberId?: string; role?: string } } | null;
jest.mock("@/auth", () => ({ auth: jest.fn(async () => mockSession) }));
jest.mock("@/features/10-project-workstreams/lib/store", () => ({ liveActor: jest.fn(), listMyWork: jest.fn() }));
import { GET } from "@/app/api/project-work/mine/route";
import * as store from "@/features/10-project-workstreams/lib/store";
import { WorkError } from "@/features/10-project-workstreams/lib/model";

const ME = "10000000-0000-4000-8000-000000000001";
beforeEach(() => {
  jest.clearAllMocks();
  mockSession = { user: { memberId: ME, role: "member" } };
  (store.liveActor as jest.Mock).mockResolvedValue({ id: ME, role: "member" });
  (store.listMyWork as jest.Mock).mockResolvedValue([]);
});

it("rejects signed-out and removed members", async () => {
  mockSession = null;
  expect((await GET()).status).toBe(401);
  mockSession = { user: { memberId: "not-a-uuid" } };
  expect((await GET()).status).toBe(401);
  mockSession = { user: { memberId: ME } };
  (store.liveActor as jest.Mock).mockResolvedValue(null);
  expect((await GET()).status).toBe(401);
  expect(store.listMyWork).not.toHaveBeenCalled();
});

it("scopes to the session's live member, never one from the request", async () => {
  await GET();
  expect(store.liveActor).toHaveBeenCalledWith(ME);
  expect(store.listMyWork).toHaveBeenCalledWith({ id: ME, role: "member" });
});

it("returns items sorted overdue-first, privately", async () => {
  (store.listMyWork as jest.Mock).mockResolvedValue([
    { id: "b", title: "Later", status: "todo", due_on: "2999-01-01", project_id: "p", project_name: "P", workstream: null },
    { id: "a", title: "Late", status: "blocked", due_on: "2000-01-01", project_id: "p", project_name: "P", workstream: "Research" },
  ]);
  const res = await GET();
  expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  const body = await res.json();
  expect(body.available).toBe(true);
  expect(body.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(body.items.map((i: { id: string }) => i.id)).toEqual(["a", "b"]);
});

it("hides the card (200, unavailable) when the feature-10 tables are missing or unconfigured", async () => {
  (store.listMyWork as jest.Mock).mockResolvedValue(null);
  let res = await GET();
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ available: false, items: [] });
  (store.listMyWork as jest.Mock).mockRejectedValue(new WorkError("Project workspaces are not configured yet.", 503));
  res = await GET();
  expect(res.status).toBe(200);
  expect((await res.json()).available).toBe(false);
});
