// Inbound intake (#64): the public contact form becomes a card on the pipeline
// board. Pure: validation, the row to insert, the update for a repeat writer,
// and the email to the board. The route (app/api/contact) does the I/O.

import { SERVICE_CATEGORIES } from "@/lib/content";
import { leadKey } from "./pipeline";

export const CONTACT_SHORT_LIMIT = 120;
export const CONTACT_MESSAGE_LIMIT = 4000;
/** What they need: the Services page's practice areas. */
export const CONTACT_NEEDS: readonly string[] = SERVICE_CATEGORIES.map((c) => c.title);
export const CONTACT_TIMELINES = ["As soon as possible", "This semester", "Next semester", "Just exploring"] as const;

export type Contact = {
  firstName: string; lastName: string; email: string; message: string;
  organization?: string; needs: string[]; timeline?: string;
};
export type ContactResult =
  | { kind: "invalid"; error: string }
  | { kind: "honeypot" }
  | { kind: "valid"; contact: Contact };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Allowlisted fields, length caps, the #59 honeypot (`company_website`). Rejects rather than truncates. */
export function validateContact(body: unknown): ContactResult {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { kind: "invalid", error: "Please send the form's fields." };
  const input = body as Record<string, unknown>;
  if (input.company_website) return { kind: "honeypot" };
  const fields: Record<string, string> = {};
  for (const key of ["firstName", "lastName", "email", "organization", "timeline", "message"]) {
    const value = input[key];
    if (value !== undefined && value !== null && typeof value !== "string") return { kind: "invalid", error: `${key} must be text.` };
    const text = ((value as string | undefined) ?? "").trim();
    const limit = key === "message" ? CONTACT_MESSAGE_LIMIT : CONTACT_SHORT_LIMIT;
    if (text.length > limit) return { kind: "invalid", error: `Please keep ${key === "message" ? "your message" : key} to ${limit} characters or fewer.` };
    fields[key] = text;
  }
  if (!fields.firstName || !fields.lastName) return { kind: "invalid", error: "Please add your first and last name." };
  if (!EMAIL.test(fields.email)) return { kind: "invalid", error: "Please add a valid email address." };
  if (!fields.message) return { kind: "invalid", error: "Please add a message." };
  const rawNeeds = input.needs ?? [];
  if (!Array.isArray(rawNeeds) || rawNeeds.some((n) => typeof n !== "string" || !CONTACT_NEEDS.includes(n))) {
    return { kind: "invalid", error: "Choose what you need from the list." };
  }
  if (fields.timeline && !(CONTACT_TIMELINES as readonly string[]).includes(fields.timeline)) {
    return { kind: "invalid", error: "Choose a timeline from the list." };
  }
  return {
    kind: "valid",
    contact: {
      firstName: fields.firstName, lastName: fields.lastName, email: fields.email, message: fields.message,
      organization: fields.organization || undefined, needs: [...new Set(rawNeeds as string[])], timeline: fields.timeline || undefined,
    },
  };
}

const fullName = (c: Contact) => `${c.firstName} ${c.lastName}`;
const day = (now: Date) => now.toISOString().slice(0, 10);

/** The form's answers, kept on the card's custom fields. */
function answers(c: Contact, now: Date): Record<string, string> {
  return {
    ...(c.needs.length ? { "Inbound: needs": c.needs.join(", ") } : {}),
    ...(c.timeline ? { "Inbound: timeline": c.timeline } : {}),
    "Inbound: last message": day(now),
  };
}
function noteEntry(c: Contact, now: Date): string {
  return `Contact form, ${day(now)}:\n${c.message}`;
}

/** A new pipeline_leads row for a first-time writer. */
export function inboundRow(c: Contact, now: Date) {
  const company = c.organization ?? fullName(c);
  return {
    lead_key: leadKey({ email: c.email, company, name: fullName(c) }),
    name: fullName(c), company, email: c.email,
    source: "inbound", stage: "prospect",
    notes: noteEntry(c, now),
    custom: answers(c, now),
    position: 0,
  };
}

/**
 * The update when the same person writes again (same lead_key): append the
 * message to the notes, refresh the answers, fill company if the card had
 * none. Stage, owner, source and position are left alone, so a card someone
 * is already working stays where it is and keeps its original source.
 */
export function inboundUpdate(existing: { notes: string | null; custom: Record<string, unknown> | null; company: string | null }, c: Contact, now: Date) {
  return {
    notes: existing.notes ? `${existing.notes}\n\n${noteEntry(c, now)}` : noteEntry(c, now),
    custom: { ...(existing.custom ?? {}), ...answers(c, now) },
    ...(existing.company ? {} : { company: c.organization ?? fullName(c) }),
    updated_at: now.toISOString(),
  };
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** The email to the board. `stored` says whether the card was saved, so the email says where to look. */
export function contactEmail(c: Contact, opts: { boardUrl: string; stored: boolean; repeat: boolean }) {
  const who = c.organization ? `${fullName(c)} (${c.organization})` : fullName(c);
  const subject = `New inquiry: ${who}`;
  const facts: [string, string][] = [
    ["From", `${fullName(c)} <${c.email}>`],
    ...(c.organization ? [["Organization", c.organization] as [string, string]] : []),
    ...(c.needs.length ? [["Needs", c.needs.join(", ")] as [string, string]] : []),
    ...(c.timeline ? [["Timeline", c.timeline] as [string, string]] : []),
  ];
  const where = opts.stored
    ? `${opts.repeat ? "Added to their existing card" : "Added as a Prospect card (Inbound)"} on the pipeline board: ${opts.boardUrl}`
    : "The pipeline board isn't connected, so this email is the only copy. Reply from here.";
  const text = [...facts.map(([k, v]) => `${k}: ${v}`), "", c.message, "", where, "", "Reply to this email to answer them directly."].join("\n");
  const html = `
    <p class="eyebrow">Contact form</p>
    <h1>${escapeHtml(subject)}</h1>
    <table style="font-size:14px;border-collapse:collapse;">${facts.map(([k, v]) => `<tr><td style="padding:2px 12px 2px 0;color:#888;">${k}</td><td>${escapeHtml(v)}</td></tr>`).join("")}</table>
    <p style="white-space:pre-wrap;border-left:3px solid #d4a657;padding-left:12px;margin:20px 0;">${escapeHtml(c.message)}</p>
    <p style="font-size:13px;color:#555;">${opts.stored ? `${opts.repeat ? "Added to their existing card" : "Added as a Prospect card (Inbound)"} on the <a href="${escapeHtml(opts.boardUrl)}">pipeline board</a>.` : "The pipeline board isn't connected, so this email is the only copy."}
    Reply to this email to answer them directly.</p>`.trim();
  return { subject, html, text };
}
