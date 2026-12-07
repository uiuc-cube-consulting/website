let mockSession: { user: { memberId?: string } } | null;
jest.mock("@/auth", () => ({ auth: jest.fn(async () => mockSession) }));
jest.mock("@/features/10-project-workstreams/lib/store", () => ({ liveActor: jest.fn() }));
jest.mock("@/features/10-project-workstreams/lib/reminders-store", () => ({ getDailyEmailPref: jest.fn(), setDailyEmailPref: jest.fn() }));
import { GET, PUT } from "@/app/api/project-work/reminder-settings/route";
import * as store from "@/features/10-project-workstreams/lib/store";
import * as rstore from "@/features/10-project-workstreams/lib/reminders-store";

const ME = "10000000-0000-4000-8000-000000000001";
const put = (body: unknown, origin = "https://cube.test") => new Request("https://cube.test/api/project-work/reminder-settings", {
  method: "PUT", headers: { "Content-Type": "application/json", origin }, body: JSON.stringify(body),
});
beforeEach(() => {
  jest.clearAllMocks();
  mockSession = { user: { memberId: ME } };
  (store.liveActor as jest.Mock).mockResolvedValue({ id: ME, role: "member" });
  (rstore.getDailyEmailPref as jest.Mock).mockResolvedValue(true);
});

it("requires a signed-in current member", async () => {
  mockSession = null;
  expect((await GET()).status).toBe(401);
  expect((await PUT(put({ daily: false }))).status).toBe(401);
});
it("reads and writes only the session member's setting", async () => {
  expect(await (await GET()).json()).toEqual({ available: true, daily: true });
  expect((await PUT(put({ daily: false, member_id: "someone-else" }))).status).toBe(200);
  expect(rstore.setDailyEmailPref).toHaveBeenCalledWith(ME, false);
});
it("hides the toggle before the migration, and rejects bad or cross-site writes", async () => {
  (rstore.getDailyEmailPref as jest.Mock).mockResolvedValue(null);
  expect(await (await GET()).json()).toEqual({ available: false });
  expect((await PUT(put({ daily: "no" }))).status).toBe(400);
  expect((await PUT(put({ daily: false }, "https://evil.test"))).status).toBe(403);
  expect(rstore.setDailyEmailPref).not.toHaveBeenCalled();
});
