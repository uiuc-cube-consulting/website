import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { UUID, WorkError } from "@/features/10-project-workstreams/lib/model";
import { liveActor } from "@/features/10-project-workstreams/lib/store";
import { getDailyEmailPref, setDailyEmailPref } from "@/features/10-project-workstreams/lib/reminders-store";

// The signed-in member's own setting for the daily deadline email (#83).
// GET → { available, daily }; PUT { daily: boolean }. Always the session's
// member; `available: false` until reminders.sql has run.

export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

async function member() {
  const session = await auth();
  const id = session?.user?.memberId;
  if (!id || !UUID.test(id)) return null;
  return liveActor(id);
}

export async function GET() {
  try {
    const actor = await member();
    if (!actor) return json({ error: "Sign in as a current member." }, 401);
    const daily = await getDailyEmailPref(actor.id);
    return json(daily === null ? { available: false } : { available: true, daily });
  } catch (e) {
    if (e instanceof WorkError && e.status === 503) return json({ available: false });
    return json({ error: "Could not load your reminder setting." }, 503);
  }
}

export async function PUT(request: Request) {
  try {
    const actor = await member();
    if (!actor) return json({ error: "Sign in as a current member." }, 401);
    const origin = request.headers.get("origin");
    if ((origin && origin !== new URL(request.url).origin) || request.headers.get("sec-fetch-site") === "cross-site" ||
        request.headers.get("content-type")?.split(";")[0] !== "application/json") {
      return json({ error: "Use a same-origin JSON request." }, 403);
    }
    let body: unknown;
    try { body = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
    const daily = (body as { daily?: unknown } | null)?.daily;
    if (typeof daily !== "boolean") return json({ error: "Expected { daily: true | false }." }, 400);
    await setDailyEmailPref(actor.id, daily);
    return json({ ok: true, daily });
  } catch (e) {
    return e instanceof WorkError ? json({ error: e.message }, e.status) : json({ error: "Could not save your reminder setting." }, 503);
  }
}
