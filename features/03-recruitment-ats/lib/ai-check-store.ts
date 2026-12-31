// Server-only: run the AI-writing check against GPTZero and keep the results in
// `applicant_ai_checks` (db/ai-check.sql). The rules (what is checked, where the
// line is) are in ./ai-check.ts. Never import from client code: this reads
// GPTZERO_API_KEY.
//
// Three ways an application gets checked, so none is missed:
//   1. /apply      after() the response, for the one application just saved
//   2. the import  after() the response, for the rows just inserted
//   3. the sweep   /api/recruitment/ai-check, daily by Vercel Cron and on demand
//                  by exec. It picks up anything 1 and 2 did not finish (a
//                  timeout, a GPTZero outage, a key set after the import) and
//                  retries errors up to AI_MAX_ATTEMPTS.
//
// What is sent: only the text of each written response. No name, email or
// other field leaves this server.

import { createServerClient } from "@/lib/supabase/server";
import {
  applicationScore,
  isAiFlagged,
  needsAiCheck,
  parseGptZero,
  writtenResponses,
  type AiCheck,
  type AiResponseScore,
} from "./ai-check";

const GPTZERO_URL = "https://api.gptzero.me/v2/predict/text";
const PROVIDER = "gptzero";
const REQUEST_TIMEOUT_MS = 30_000;
/** Applicants scored at once. Each one's essays go one after another. */
const CONCURRENCY = 4;
/** PostgREST puts `in (...)` in the URL; keep it well short of any length limit. */
const ID_CHUNK = 100;

function db() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  return createServerClient();
}

export function aiCheckConfigured(): boolean {
  return Boolean(process.env.GPTZERO_API_KEY?.trim());
}

/** 42P01 = undefined_table; PGRST205 = PostgREST's "not in the schema cache". */
function missingTable(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return err.code === "42P01" || err.code === "PGRST205" || /applicant_ai_checks/i.test(err.message ?? "");
}

function chunks<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

// ── Reads ────────────────────────────────────────────────────────────────────

/**
 * The checks for these applicants, by id. Empty, not an error, when the table
 * does not exist yet: the migration is run by hand and routinely lags the code,
 * and a missing annotation must never take down the recruiting console.
 */
export async function getAiChecks(applicantIds: string[]): Promise<Map<string, AiCheck>> {
  const out = new Map<string, AiCheck>();
  const sb = db();
  if (!sb || applicantIds.length === 0) return out;
  for (const ids of chunks(applicantIds, ID_CHUNK)) {
    const { data, error } = await sb.from("applicant_ai_checks").select("*").in("applicant_id", ids);
    if (error) {
      if (missingTable(error)) return out;
      throw error;
    }
    for (const row of (data ?? []) as AiCheck[]) {
      out.set(row.applicant_id, { ...row, ai_score: row.ai_score == null ? null : Number(row.ai_score) });
    }
  }
  return out;
}

// ── Scoring ──────────────────────────────────────────────────────────────────

/**
 * A failure that is not this application's fault: a bad key, or GPTZero
 * refusing us. The run stops without writing anything, so no applicant spends
 * an attempt on it and the next run, once it is fixed, finds them all unchecked.
 */
class RunAbort extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function scoreText(text: string, key: string, retried = false): Promise<ReturnType<typeof parseGptZero>> {
  let res: Response;
  try {
    res = await fetch(GPTZERO_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", "x-api-key": key },
      body: JSON.stringify({ document: text }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? `Detector unreachable: ${e.message}` : "Detector unreachable" };
  }
  if (res.status === 401 || res.status === 403) {
    throw new RunAbort(`GPTZero rejected the API key (HTTP ${res.status}). Check GPTZERO_API_KEY.`);
  }
  if (res.status === 429) {
    // Once, honouring Retry-After within reason; a second 429 means the plan's
    // limit, and hammering it only burns the run.
    if (!retried) {
      const wait = Math.min(Number(res.headers.get("retry-after")) || 5, 30) * 1000;
      await sleep(wait);
      return scoreText(text, key, true);
    }
    throw new RunAbort("GPTZero rate limit reached (HTTP 429). The next sweep will continue.");
  }
  if (res.status === 402) throw new RunAbort("GPTZero says the plan is out of credits (HTTP 402).");
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 200);
    return { ok: false, error: `Detector HTTP ${res.status}${detail ? `: ${detail}` : ""}` };
  }
  return parseGptZero(await res.json().catch(() => null));
}

/** Score one application's written responses. Does not write. */
async function scoreApplicant(
  applicant: { id: string; responses: Record<string, string> | null },
  previousAttempts: number,
  key: string
): Promise<AiCheck> {
  const written = writtenResponses(applicant.responses);
  const now = new Date().toISOString();
  if (written.length === 0) {
    return {
      applicant_id: applicant.id,
      status: "no_text",
      ai_score: null,
      responses: [],
      provider: PROVIDER,
      model_version: null,
      error: null,
      checked_at: now,
      attempts: previousAttempts + 1,
    };
  }

  const scored: AiResponseScore[] = [];
  const errors: string[] = [];
  let version: string | null = null;
  for (const r of written) {
    const s = await scoreText(r.text, key);
    if (s.ok) {
      scored.push({ key: r.key, words: r.words, ai: s.ai, human: s.human, mixed: s.mixed, predicted: s.predicted });
      version = s.version ?? version;
    } else {
      errors.push(`${r.key.slice(0, 60)}: ${s.error}`);
    }
  }
  return {
    applicant_id: applicant.id,
    status: errors.length ? "error" : "done",
    ai_score: applicationScore(scored),
    responses: scored,
    provider: PROVIDER,
    model_version: version,
    error: errors.length ? errors.join(" | ").slice(0, 1000) : null,
    checked_at: now,
    attempts: previousAttempts + 1,
  };
}

// ── The run ──────────────────────────────────────────────────────────────────

export type AiRunResult = {
  /** False when GPTZERO_API_KEY is unset: nothing was attempted. */
  configured: boolean;
  /** True when db/ai-check.sql has not been run yet. */
  tableMissing: boolean;
  demo: boolean;
  checked: number;
  flagged: number;
  errors: number;
  /** Still unchecked when the time budget ran out; the next sweep takes them. */
  remaining: number;
  /** Why the run stopped early, if it did (bad key, rate limit, out of credits). */
  aborted?: string;
};

/**
 * Check every applicant in scope that still needs it.
 *
 * Scope is `applicantIds` if given, else `cycle`. `force` re-checks applicants
 * that already have a result. That is for an exec's explicit "re-run"; the
 * automatic paths never force, so a cohort is not billed twice.
 *
 * Stops starting new applicants once `budgetMs` is spent. Whatever is left is
 * reported as `remaining` and picked up by the next sweep.
 */
export async function runAiChecks(opts: {
  applicantIds?: string[];
  cycle?: string;
  budgetMs: number;
  force?: boolean;
}): Promise<AiRunResult> {
  const result: AiRunResult = {
    configured: aiCheckConfigured(),
    tableMissing: false,
    demo: false,
    checked: 0,
    flagged: 0,
    errors: 0,
    remaining: 0,
  };
  const sb = db();
  if (!sb) return { ...result, demo: true };
  if (!result.configured) return result;
  const key = process.env.GPTZERO_API_KEY!.trim();
  const deadline = Date.now() + opts.budgetMs;

  // Who is in scope, with their answers.
  type Row = { id: string; responses: Record<string, string> | null };
  let applicants: Row[] = [];
  if (opts.applicantIds) {
    for (const ids of chunks(opts.applicantIds, ID_CHUNK)) {
      const { data, error } = await sb.from("applicants").select("id, responses").in("id", ids);
      if (error) throw error;
      applicants.push(...((data ?? []) as Row[]));
    }
  } else if (opts.cycle) {
    const { data, error } = await sb.from("applicants").select("id, responses").eq("cycle", opts.cycle);
    if (error) throw error;
    applicants = (data ?? []) as Row[];
  } else {
    throw new Error("runAiChecks needs applicantIds or a cycle.");
  }
  if (applicants.length === 0) return result;

  // Which of them already have a result.
  const existing = new Map<string, { status: AiCheck["status"]; attempts: number }>();
  for (const ids of chunks(applicants.map((a) => a.id), ID_CHUNK)) {
    const { data, error } = await sb.from("applicant_ai_checks").select("applicant_id, status, attempts").in("applicant_id", ids);
    if (error) {
      if (missingTable(error)) return { ...result, tableMissing: true, remaining: applicants.length };
      throw error;
    }
    for (const r of data ?? []) existing.set(String(r.applicant_id), { status: r.status, attempts: Number(r.attempts) || 0 });
  }

  const queue = applicants.filter((a) => opts.force || needsAiCheck(existing.get(a.id)));
  let next = 0;

  async function worker() {
    while (next < queue.length && !result.aborted && Date.now() < deadline) {
      const a = queue[next++];
      // A forced re-run starts the attempt count over: it is a fresh decision
      // to check, not one more retry of an old failure.
      const prev = opts.force ? 0 : (existing.get(a.id)?.attempts ?? 0);
      let check: AiCheck;
      try {
        check = await scoreApplicant(a, prev, key);
      } catch (e) {
        if (e instanceof RunAbort) {
          result.aborted = e.message;
          return;
        }
        throw e;
      }
      const { error } = await sb!.from("applicant_ai_checks").upsert(check, { onConflict: "applicant_id" });
      if (error) {
        if (missingTable(error)) {
          result.tableMissing = true;
          result.aborted = "applicant_ai_checks does not exist. Run db/ai-check.sql.";
          return;
        }
        throw error;
      }
      result.checked++;
      if (isAiFlagged(check)) result.flagged++;
      if (check.status === "error") result.errors++;
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
  result.remaining = queue.length - result.checked;
  return result;
}

/** Fire-and-forget form for after(): never throws, logs what happened. */
export async function runAiChecksQuietly(opts: Parameters<typeof runAiChecks>[0]): Promise<void> {
  try {
    const r = await runAiChecks(opts);
    if (r.aborted || r.errors || r.remaining) console.warn("[ai-check]", r);
  } catch (e) {
    console.error("[ai-check] run failed:", e);
  }
}
