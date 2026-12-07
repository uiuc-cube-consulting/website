let mockSession: { user: { memberId?: string; role?: string } } | null = null;
jest.mock("@/auth", () => ({ auth: jest.fn(async () => mockSession) }));
jest.mock("@/lib/email/send", () => ({ sendEmail: jest.fn() }));
jest.mock("@/lib/email/strikes", () => ({ wrapInShell: (_s: string, html: string) => html }));
jest.mock("@/features/10-project-workstreams/lib/store", () => ({ liveActor: jest.fn() }));
jest.mock("@/features/10-project-workstreams/lib/reminders-store", () => ({
  loadReminderData: jest.fn(), claimReminders: jest.fn(), releaseReminders: jest.fn(),
}));
import { NextRequest } from "next/server";
import { GET } from "@/app/api/project-work/remind/route";
import { sendEmail } from "@/lib/email/send";
import * as store from "@/features/10-project-workstreams/lib/store";
import * as rstore from "@/features/10-project-workstreams/lib/reminders-store";
import { WorkError } from "@/features/10-project-workstreams/lib/model";

const A = "10000000-0000-4000-8000-00000000000a";
const B = "10000000-0000-4000-8000-00000000000b";
const P = "20000000-0000-4000-8000-000000000001";
const Q = "20000000-0000-4000-8000-000000000002";
let ledger: Set<string>;

function req(auth?: string) {
  return new NextRequest("https://cube.test/api/project-work/remind", { headers: auth ? { authorization: auth } : {} });
}
const item = (over: object) => ({ id: "i1", project_id: P, workstream_id: null, title: "Brief", assignee_id: A, due_on: "2026-11-11", status: "todo", updated_at: "2026-11-01T00:00:00Z", archived_at: null, ...over });

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date("2026-11-10T15:00:00Z"), doNotFake: ["nextTick", "queueMicrotask", "setImmediate", "setTimeout", "setInterval"] }); // a Tuesday
  process.env.CRON_SECRET = "s3cret";
  delete process.env.PORTAL_BASE_URL; delete process.env.VERCEL_URL;
  mockSession = null;
  ledger = new Set();
  (rstore.loadReminderData as jest.Mock).mockResolvedValue({
    projects: [{ id: P, name: "Alpha", active: true }, { id: Q, name: "Beta", active: true }],
    items: [item({}), item({ id: "i2", project_id: Q, assignee_id: B, title: "Secret Beta work" })],
    leaders: [], optedOut: new Set(),
    members: new Map([[A, { id: A, full_name: "Ada L", email: "a@example.com" }], [B, { id: B, full_name: "Bo B", email: "b@example.com" }]]),
  });
  (rstore.claimReminders as jest.Mock).mockImplementation(async (rows: { key: string }[]) => {
    const fresh = rows.filter((r) => !ledger.has(r.key)).map((r) => r.key);
    fresh.forEach((k) => ledger.add(k));
    return new Set(fresh);
  });
  (rstore.releaseReminders as jest.Mock).mockImplementation(async (keys: string[]) => keys.forEach((k) => ledger.delete(k)));
  (sendEmail as jest.Mock).mockResolvedValue({});
});
afterEach(() => jest.useRealTimers());
afterAll(() => { delete process.env.CRON_SECRET; });

it("rejects requests without the cron secret or an exec session", async () => {
  expect((await GET(req())).status).toBe(401);
  expect((await GET(req("Bearer wrong"))).status).toBe(401);
  mockSession = { user: { memberId: A, role: "exec" } };
  (store.liveActor as jest.Mock).mockResolvedValue({ id: A, role: "member" }); // JWT says exec, live row doesn't
  expect((await GET(req())).status).toBe(401);
  expect(rstore.loadReminderData).not.toHaveBeenCalled();
  delete process.env.CRON_SECRET;
  expect((await GET(req("Bearer "))).status).toBe(401);
});

it("lets a current exec run it by hand", async () => {
  mockSession = { user: { memberId: A, role: "exec" } };
  (store.liveActor as jest.Mock).mockResolvedValue({ id: A, role: "exec" });
  expect((await GET(req())).status).toBe(200);
});

it("emails each assignee their own items only, with a text part", async () => {
  const res = await GET(req("Bearer s3cret"));
  expect(await res.json()).toMatchObject({ ok: true, today: "2026-11-10", daily: 2, digests: 0 });
  const calls = (sendEmail as jest.Mock).mock.calls.map((c) => c[0]);
  const toA = calls.find((c) => c.to === "a@example.com");
  expect(toA.text).toContain("Brief (Alpha)");
  expect(toA.text).toContain(`https://cube.test/portal/projects?project=${P}&mine=1`);
  expect(toA.text).not.toContain("Beta");
  expect(toA.html).not.toContain("Secret Beta work");
});

it("sends nothing the second time in a day", async () => {
  await GET(req("Bearer s3cret"));
  (sendEmail as jest.Mock).mockClear();
  const res = await GET(req("Bearer s3cret"));
  expect(sendEmail).not.toHaveBeenCalled();
  expect(await res.json()).toMatchObject({ daily: 0 });
});

it("gives a failed send's claim back so the next run retries it", async () => {
  (sendEmail as jest.Mock).mockImplementation(async ({ to }: { to: string }) => { if (to === "a@example.com") throw new Error("smtp"); });
  jest.spyOn(console, "error").mockImplementation(() => {});
  const res = await GET(req("Bearer s3cret"));
  expect(await res.json()).toMatchObject({ daily: 1, failures: 1 });
  expect([...ledger].some((k) => k.endsWith(`:${A}`))).toBe(false);
  (sendEmail as jest.Mock).mockResolvedValue({});
  (sendEmail as jest.Mock).mockClear();
  await GET(req("Bearer s3cret"));
  expect((sendEmail as jest.Mock).mock.calls.map((c) => c[0].to)).toEqual(["a@example.com"]);
});

it("sends nothing and says why when the ledger table is missing", async () => {
  (rstore.claimReminders as jest.Mock).mockRejectedValue(new WorkError("Run features/10-project-workstreams/db/reminders.sql to turn on deadline reminders.", 503));
  const res = await GET(req("Bearer s3cret"));
  expect(res.status).toBe(503);
  expect(sendEmail).not.toHaveBeenCalled();
});
