import { NextRequest, NextResponse } from "next/server";
import { sendEmail } from "@/lib/email/send";
import { wrapInShell } from "@/lib/email/strikes";
import { portalBaseUrl } from "@/lib/portal-url";
import { SITE } from "@/lib/content";
import { contactEmail, validateContact } from "@/features/02-pipeline-crm/lib/inbound";
import { saveInbound } from "@/features/02-pipeline-crm/lib/store";

// POST /api/contact: the public contact form (#64). Replaces the browser's
// direct Formspree call. Each submission
//   1. becomes (or is added to) an `inbound` Prospect card on /portal/pipeline,
//      deduped by the same lead_key rule as the outreach sync, and
//   2. is emailed to the board right away, with Reply-To set to the sender.
// If Supabase isn't configured or the save fails, the email still goes, and
// the visitor still sees success. Only when neither worked do they get an
// error (with the club's address to write to instead).
//
// Public and unauthenticated: allowlisted fields, length caps, a 16 KB body
// limit, and the honeypot from #59. Honeypot hits get a quiet 200.

export const dynamic = "force-dynamic";
const LIMIT = 16384;

export async function POST(req: NextRequest) {
  const text = await req.text();
  if (text.length > LIMIT) return NextResponse.json({ ok: false, error: "That message is too long." }, { status: 413 });
  let body: unknown;
  try { body = JSON.parse(text); } catch { return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 }); }

  const result = validateContact(body);
  if (result.kind === "honeypot") return NextResponse.json({ ok: true });
  if (result.kind === "invalid") return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
  const contact = result.contact;

  const saved = await saveInbound(contact);
  if (saved.error) console.error("Contact form: could not save to the pipeline:", saved.error);

  const email = contactEmail(contact, { boardUrl: `${portalBaseUrl(req.nextUrl.origin)}/portal/pipeline`, stored: saved.stored, repeat: Boolean(saved.repeat) });
  let emailed = false;
  try {
    if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) throw new Error("EMAIL_USER / EMAIL_PASS not set");
    await sendEmail({
      to: process.env.CONTACT_NOTIFY_EMAIL || SITE.email,
      subject: email.subject, html: wrapInShell(email.subject, email.html), text: email.text, replyTo: contact.email,
    });
    emailed = true;
  } catch (e) {
    console.error("Contact form: could not email the board:", e);
  }

  if (!saved.stored && !emailed) {
    return NextResponse.json({ ok: false, error: `We couldn't send your message right now. Please email us at ${SITE.email}.` }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}
