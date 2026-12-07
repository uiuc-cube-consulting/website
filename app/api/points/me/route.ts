import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { createServerClient } from "@/lib/supabase/server";
import { buildStandings, isOnBoard, standingFor, type PointEntry, type RosterMember } from "@/lib/points";
import { readLedger } from "@/lib/points-store";
import { listSubmissions } from "@/lib/point-submissions-store";

// GET /api/points/me — the signed-in member's own standing, for the "Your
// standing" card on the portal home.
//
// A separate route rather than a `me` field on GET /api/points: that route
// returns the whole board (and, for exec, the whole ledger) for the search UI,
// and the card would otherwise download all of it a second time to show one
// row. Here the server ranks the board with the same lib/points.ts logic and
// sends back only the caller's numbers. The member is always the session's;
// the client never names one.
//
// What it reveals about others is what the board already shows: the score and
// rank immediately above. No other member's name or ledger reasons.

export const dynamic = "force-dynamic";

const RECENT = 5;

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { memberId, role } = session.user;
  // Exec aren't on the board; their slot on the home page is the review queue.
  if (!memberId || !isOnBoard(role)) return NextResponse.json({ onBoard: false });

  const supabase = createServerClient();
  const [{ data: members, error: mErr }, ledger, submissions] = await Promise.all([
    supabase.from("members").select("id, full_name, email, role"),
    readLedger(supabase),
    listSubmissions({ memberId }),
  ]);
  if (mErr) return NextResponse.json({ error: mErr.message }, { status: 500 });
  if (ledger.error) return NextResponse.json({ onBoard: true, ledgerMissing: true });

  const all = (ledger.data ?? []) as unknown as PointEntry[];
  const standing = standingFor(buildStandings((members ?? []) as RosterMember[], all), memberId);
  if (!standing) return NextResponse.json({ onBoard: false });

  // The ledger is read newest first.
  const recent = all
    .filter((e) => e.member_id === memberId)
    .slice(0, RECENT)
    .map((e) => ({ id: e.id, delta: e.delta, reason: e.reason, category: e.category ?? null, created_at: e.created_at }));

  const pending = submissions.ok
    ? submissions.rows
        .filter((s) => s.status === "pending")
        .slice(0, RECENT)
        .map((s) => ({ id: s.id, event_label: s.event_label, category: s.category, points: s.points, created_at: s.created_at }))
    : [];

  return NextResponse.json({
    onBoard: true,
    standing,
    recent,
    pending,
    // False until db/point-submissions.sql is run; the card then skips the section.
    submissionsAvailable: submissions.ok,
  });
}
