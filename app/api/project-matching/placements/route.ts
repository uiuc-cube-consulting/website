import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { InputError, UUID } from "@/features/08-member-matching/lib/model";
import { parsePlacementAction } from "@/features/08-member-matching/lib/placement";
import { StoreError, currentMember, loadPlacements, placeMembers } from "@/features/08-member-matching/lib/store";

// Placement board (#87), exec only. GET ?cycle=<id> → roster, draft and
// publication state. POST { action: "save_draft" | "publish", … }. The role is
// rechecked against the live roster here, and again inside matching_place.

export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const LIMIT = 65536; // a full draft for a large semester

async function exec() {
  const session = await auth();
  const id = session?.user?.memberId;
  if (!id || !UUID.test(id)) return { error: json({ error: "Sign in as a current member." }, 401) };
  const member = await currentMember(id);
  if (!member) return { error: json({ error: "Sign in as a current member." }, 401) };
  if (member.role !== "exec") return { error: json({ error: "Exec access required." }, 403) };
  return { member };
}
function fail(e: unknown) {
  if (e instanceof InputError) return json({ error: e.message }, 400);
  if (e instanceof StoreError) return json({ error: e.message }, e.status);
  return json({ error: "Placements are temporarily unavailable. Your changes have not been confirmed." }, 503);
}

export async function GET(request: Request) {
  try {
    const who = await exec();
    if (who.error) return who.error;
    const cycle = new URL(request.url).searchParams.get("cycle");
    if (!cycle || !UUID.test(cycle)) return json({ error: "Choose a semester." }, 400);
    const board = await loadPlacements(cycle);
    return json(board ? { available: true, ...board } : { available: false });
  } catch (e) { return fail(e); }
}

export async function POST(request: Request) {
  try {
    const who = await exec();
    if (who.error) return who.error;
    const origin = request.headers.get("origin");
    if ((origin && origin !== new URL(request.url).origin) || request.headers.get("sec-fetch-site") === "cross-site" ||
        request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      return json({ error: "Use a same-origin JSON request." }, 403);
    }
    const text = await request.text();
    if (text.length > LIMIT) throw new InputError("Request is too large.");
    let body: unknown;
    try { body = JSON.parse(text); } catch { throw new InputError("Invalid JSON."); }
    await placeMembers(who.member.id, parsePlacementAction(body));
    return json({ ok: true });
  } catch (e) { return fail(e); }
}
