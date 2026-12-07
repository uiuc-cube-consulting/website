jest.mock("@/lib/supabase/server", () => ({ createServerClient: jest.fn() }));
jest.mock("@/features/02-pipeline-crm/lib/source", () => ({ fetchPipeline: jest.fn() }));
import { createServerClient } from "@/lib/supabase/server";
import { saveInbound } from "@/features/02-pipeline-crm/lib/store";

const contact = { firstName: "Jamie", lastName: "Rivera", email: "jamie@example.com", message: "Hello", needs: [] };
let existing: Record<string, unknown> | null;
let insertError: { code: string; message: string } | null;
const insert = jest.fn(), update = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://x.supabase.co"; process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture";
  existing = null; insertError = null;
  insert.mockImplementation(async () => ({ error: insertError }));
  update.mockImplementation(() => ({ eq: async () => ({ error: null }) }));
  (createServerClient as jest.Mock).mockReturnValue({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: existing, error: null }) }) }), insert, update }),
  });
});
afterAll(() => { delete process.env.NEXT_PUBLIC_SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY; });

it("is a no-op without Supabase config", async () => {
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  expect(await saveInbound(contact)).toEqual({ stored: false });
});
it("inserts a new inbound card", async () => {
  expect(await saveInbound(contact)).toEqual({ stored: true, repeat: false });
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({ lead_key: "jamie@example.com", source: "inbound", stage: "prospect" }));
});
it("updates the existing card for a repeat writer instead of making a second", async () => {
  existing = { id: "lead-1", notes: "old", custom: {}, company: "Co" };
  expect(await saveInbound(contact)).toEqual({ stored: true, repeat: true });
  expect(insert).not.toHaveBeenCalled();
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ notes: expect.stringContaining("old\n\nContact form") }));
});
it("retries once as an update when two submissions race on the key", async () => {
  insertError = { code: "23505", message: "duplicate" };
  const result = await saveInbound(contact);
  expect(insert).toHaveBeenCalledTimes(2);
  expect(result).toEqual({ stored: false, error: "duplicate" });
});
