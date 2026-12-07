import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { UUID, WorkError, centralToday, sortMyWork } from "@/features/10-project-workstreams/lib/model";
import { liveActor, listMyWork } from "@/features/10-project-workstreams/lib/store";

// GET /api/project-work/mine: the "My work" card on the portal home. Open
// deliverables assigned to the signed-in member across every active project
// they hold a seat on, overdue first, then by deadline.
//
// The member is always the session's, rechecked live; the client never names
// one. `available: false` means the feature-10 tables aren't set up, and the
// card hides itself.

export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET() {
  try {
    const session = await auth();
    const memberId = session?.user?.memberId;
    if (!memberId || !UUID.test(memberId)) return json({ error: "Sign in as a current member." }, 401);
    const actor = await liveActor(memberId);
    if (!actor) return json({ error: "Sign in as a current member." }, 401);
    const items = await listMyWork(actor);
    if (items === null) return json({ available: false, items: [] });
    const today = centralToday();
    return json({ available: true, today, items: sortMyWork(items, today) });
  } catch (e) {
    // Not configured or not migrated: hide the card rather than show an error.
    if (e instanceof WorkError && e.status === 503) return json({ available: false, items: [] });
    return json({ error: e instanceof WorkError ? e.message : "Could not load your work." }, e instanceof WorkError ? e.status : 503);
  }
}
