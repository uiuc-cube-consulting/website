import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { hasCronSecret } from "@/lib/cron-auth";
import { isExec } from "@/features/03-recruitment-ats/lib/access";
import { runAiChecks } from "@/features/03-recruitment-ats/lib/ai-check-store";
import { normalizeCycle } from "@/features/03-recruitment-ats/lib/cycle";
import { getActiveCycle } from "@/features/03-recruitment-ats/lib/visibility";

// The AI-check sweep (lib/ai-check-store.ts). Checks every application in the
// cycle that has no result yet, and retries ones that errored.
//
//   GET   Vercel Cron, daily (vercel.json), with `Authorization: Bearer $CRON_SECRET`.
//   POST  exec, from the console. { cycle? } sweeps that cycle (default: the
//         active one). { applicantId } re-checks one application even if it
//         already has a result.
//
// One call does as much as fits in BUDGET_MS and reports `remaining`. The
// console calls again until it reaches 0, so a 300-person import finishes in
// one sitting rather than over many days of cron runs.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Leaves headroom under maxDuration for the reads and the response. */
const BUDGET_MS = 45_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function authorized(req: NextRequest): Promise<"cron" | "exec" | null> {
  if (hasCronSecret(req.headers.get("authorization"))) return "cron";
  const session = await auth();
  return session?.user?.email && isExec(session.user.role) ? "exec" : null;
}

async function respond(opts: { cycle?: string; applicantIds?: string[]; force?: boolean }) {
  try {
    const r = await runAiChecks({ ...opts, budgetMs: BUDGET_MS });
    if (r.demo) return NextResponse.json({ ok: false, demo: true, message: "Supabase not configured." });
    if (!r.configured) {
      return NextResponse.json(
        { ok: false, ...r, error: "AI check is not configured: set GPTZERO_API_KEY." },
        { status: 503 }
      );
    }
    if (r.tableMissing) {
      return NextResponse.json(
        { ok: false, ...r, error: "Run features/03-recruitment-ats/db/ai-check.sql first." },
        { status: 503 }
      );
    }
    return NextResponse.json({ ok: !r.aborted, ...r, error: r.aborted });
  } catch (e) {
    console.error("[ai-check] sweep failed:", e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "AI check failed" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  if (!(await authorized(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return respond({ cycle: await getActiveCycle() });
}

export async function POST(req: NextRequest) {
  if (!(await authorized(req))) return NextResponse.json({ error: "Exec only" }, { status: 403 });
  let body: { cycle?: string; applicantId?: string } = {};
  try {
    body = await req.json();
  } catch {
    /* empty body: sweep the active cycle */
  }
  if (body.applicantId) {
    if (!UUID.test(body.applicantId)) return NextResponse.json({ error: "Bad applicantId" }, { status: 400 });
    return respond({ applicantIds: [body.applicantId], force: true });
  }
  return respond({ cycle: normalizeCycle(body.cycle) ?? (await getActiveCycle()) });
}
