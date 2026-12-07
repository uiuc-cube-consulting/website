import { CONTACT_NEEDS, contactEmail, inboundRow, inboundUpdate, validateContact } from "@/features/02-pipeline-crm/lib/inbound";
import { leadKey } from "@/features/02-pipeline-crm/lib/pipeline";

const valid = { firstName: " Jamie ", lastName: "Rivera", email: "Jamie@Example.com", message: "We need a market study.", organization: "Example Widgets", needs: [CONTACT_NEEDS[0]], timeline: "This semester" };
const NOW = new Date("2026-11-10T15:00:00Z");

describe("validateContact", () => {
  it("accepts the form, trimming fields", () => {
    const r = validateContact(valid);
    expect(r).toEqual({ kind: "valid", contact: { ...valid, firstName: "Jamie" } });
  });
  it("needs only name, email and message", () => {
    const r = validateContact({ firstName: "A", lastName: "B", email: "a@example.com", message: "Hi" });
    expect(r).toMatchObject({ kind: "valid", contact: { needs: [], organization: undefined, timeline: undefined } });
  });
  it("treats a filled honeypot as a bot", () => {
    expect(validateContact({ ...valid, company_website: "http://spam.test" })).toEqual({ kind: "honeypot" });
  });
  it.each([
    [{ ...valid, email: "nope" }],
    [{ ...valid, firstName: "" }],
    [{ ...valid, message: "   " }],
    [{ ...valid, message: "x".repeat(4001) }],
    [{ ...valid, organization: "x".repeat(121) }],
    [{ ...valid, needs: ["Free lunch"] }],
    [{ ...valid, needs: "Business" }],
    [{ ...valid, timeline: "Yesterday" }],
    [{ ...valid, email: 42 }],
    [null], [[]],
  ])("rejects %j", (body) => {
    expect(validateContact(body).kind).toBe("invalid");
  });
});

describe("rows", () => {
  const contact = (validateContact(valid) as { contact: Parameters<typeof inboundRow>[0] }).contact;
  it("builds an inbound Prospect card keyed like the outreach sync", () => {
    const row = inboundRow(contact, NOW);
    expect(row).toMatchObject({ lead_key: "jamie@example.com", name: "Jamie Rivera", company: "Example Widgets", source: "inbound", stage: "prospect" });
    expect(row.lead_key).toBe(leadKey({ email: "jamie@example.com" }));
    expect(row.notes).toBe("Contact form, 2026-11-10:\nWe need a market study.");
    expect(row.custom).toEqual({ "Inbound: needs": "Business", "Inbound: timeline": "This semester", "Inbound: last message": "2026-11-10" });
  });
  it("uses the person's name as the company when they gave none", () => {
    expect(inboundRow({ ...contact, organization: undefined }, NOW).company).toBe("Jamie Rivera");
  });
  it("adds a repeat message to the existing card without touching stage, owner or source", () => {
    const up = inboundUpdate({ notes: "Met at career fair.", custom: { Budget: "$5k", "Inbound: timeline": "Next semester" }, company: "Old Co" }, contact, NOW);
    expect(up.notes).toBe("Met at career fair.\n\nContact form, 2026-11-10:\nWe need a market study.");
    expect(up.custom).toMatchObject({ Budget: "$5k", "Inbound: timeline": "This semester" });
    expect(up).not.toHaveProperty("company");
    expect(up).not.toHaveProperty("stage");
    expect(up).not.toHaveProperty("source");
    expect(inboundUpdate({ notes: null, custom: null, company: null }, contact, NOW)).toMatchObject({ company: "Example Widgets" });
  });
  it("emails the board with a text part, escaped HTML, and where the card is", () => {
    const evil = { ...contact, message: "<img src=x onerror=alert(1)>" };
    const e = contactEmail(evil, { boardUrl: "https://cube.test/portal/pipeline", stored: true, repeat: false });
    expect(e.subject).toBe("New inquiry: Jamie Rivera (Example Widgets)");
    expect(e.text).toContain("Needs: Business");
    expect(e.text).toContain("https://cube.test/portal/pipeline");
    expect(e.html).not.toContain("<img");
    expect(contactEmail(contact, { boardUrl: "u", stored: false, repeat: false }).text).toContain("only copy");
  });
});
