jest.mock("@/lib/email/send", () => ({ sendEmail: jest.fn() }));
jest.mock("@/lib/email/strikes", () => ({ wrapInShell: (_s: string, html: string) => html }));
jest.mock("@/features/02-pipeline-crm/lib/store", () => ({ saveInbound: jest.fn() }));
import { NextRequest } from "next/server";
import { POST } from "@/app/api/contact/route";
import { sendEmail } from "@/lib/email/send";
import { saveInbound } from "@/features/02-pipeline-crm/lib/store";

const form = { firstName: "Jamie", lastName: "Rivera", email: "jamie@example.com", message: "Hello", needs: [] };
const post = (body: unknown) => POST(new NextRequest("https://cube.test/api/contact", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));

beforeEach(() => {
  jest.clearAllMocks();
  process.env.EMAIL_USER = "bot@example.com"; process.env.EMAIL_PASS = "x";
  delete process.env.CONTACT_NOTIFY_EMAIL;
  (saveInbound as jest.Mock).mockResolvedValue({ stored: true, repeat: false });
  (sendEmail as jest.Mock).mockResolvedValue({});
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterAll(() => { delete process.env.EMAIL_USER; delete process.env.EMAIL_PASS; });

it("saves the card and emails the board, replying to the sender", async () => {
  const res = await post(form);
  expect(res.status).toBe(200);
  expect(saveInbound).toHaveBeenCalledWith(expect.objectContaining({ email: "jamie@example.com" }));
  expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ replyTo: "jamie@example.com", subject: "New inquiry: Jamie Rivera" }));
  expect((sendEmail as jest.Mock).mock.calls[0][0].text).toContain("https://cube.test/portal/pipeline");
});

it("still emails, and still succeeds, when Supabase isn't configured", async () => {
  (saveInbound as jest.Mock).mockResolvedValue({ stored: false });
  const res = await post(form);
  expect(res.status).toBe(200);
  expect((sendEmail as jest.Mock).mock.calls[0][0].text).toContain("only copy");
});

it("succeeds when the card saved but email failed, and fails only when neither worked", async () => {
  (sendEmail as jest.Mock).mockRejectedValue(new Error("smtp"));
  expect((await post(form)).status).toBe(200);
  (saveInbound as jest.Mock).mockResolvedValue({ stored: false, error: "down" });
  const res = await post(form);
  expect(res.status).toBe(503);
  expect((await res.json()).error).toMatch(/email us/);
});

it("quietly accepts honeypot hits without saving or emailing", async () => {
  expect((await post({ ...form, company_website: "spam" })).status).toBe(200);
  expect(saveInbound).not.toHaveBeenCalled();
  expect(sendEmail).not.toHaveBeenCalled();
});

it("rejects invalid, malformed and oversized submissions", async () => {
  expect((await post({ ...form, email: "nope" })).status).toBe(400);
  expect((await post("{")).status).toBe(400);
  expect((await post({ ...form, message: "x".repeat(20000) })).status).toBe(413);
  expect(saveInbound).not.toHaveBeenCalled();
});
