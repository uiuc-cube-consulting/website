// The AI-writing check on written applications. Pure: the rules, the shapes and
// the parsing of the detector's answer. No server imports, so components use the
// same `isAiFlagged` the routes do and a badge can never disagree with the export.
// The network and the table live in ./ai-check-store.ts.
//
// THE RULE, in one place so it is the same for every application:
//
//   · Every written response is checked. "Written" means at least AI_MIN_WORDS
//     words. That is decided by length, not by the question's header, because
//     the form's wording changes every semester. On the FA26 form that rule
//     picks out exactly the four essays (83–935 words). Every other field is 24
//     words or fewer: NetID, GPA, "how did you hear", graduation year.
//   · Each response is scored on its own, and the application's score is the
//     HIGHEST of them. One ghostwritten essay among four honest ones is the case
//     this exists for, and averaging would dilute it below the line.
//   · At or above AI_FLAG_THRESHOLD the application carries the AI flag.
//
// A detector's score is an estimate, not proof. These tools have well-documented
// false positives, and plain, formulaic writing by non-native English writers is
// especially prone to them. The flag means "look closer", never "reject". The
// UI says so wherever the flag appears.

/** At or above this AI probability, the application is flagged. */
export const AI_FLAG_THRESHOLD = 0.7;

/**
 * Shorter answers are not checked: a detector has nothing to go on in
 * "Sophomore" or "Instagram". 50 sits well clear of both sides of the FA26
 * form: the longest short answer was 24 words, the shortest essay 59.
 */
export const AI_MIN_WORDS = 50;

/** A run that errors is retried by the next sweep, up to this many times in all. */
export const AI_MAX_ATTEMPTS = 3;

export type AiResponseScore = {
  /** The response's key in `applicants.responses`: the form question. */
  key: string;
  words: number;
  /** Probability 0..1 that the text is AI-written. */
  ai: number;
  human: number | null;
  mixed: number | null;
  /** The detector's own call: "ai" | "human" | "mixed". */
  predicted: string | null;
};

/**
 *   done     every written response was scored
 *   error    at least one could not be scored; `responses` holds the ones that
 *            were, and the sweep retries until AI_MAX_ATTEMPTS
 *   no_text  nothing on the application reached AI_MIN_WORDS
 */
export type AiCheckStatus = "done" | "error" | "no_text";

/** One row of `applicant_ai_checks` (db/ai-check.sql). */
export type AiCheck = {
  applicant_id: string;
  status: AiCheckStatus;
  /** Highest per-response AI probability, 0..1. Null if nothing was scored. */
  ai_score: number | null;
  responses: AiResponseScore[];
  provider: string;
  model_version: string | null;
  error: string | null;
  checked_at: string;
  attempts: number;
};

export function wordCount(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** The responses that get checked, in form order. */
export function writtenResponses(
  responses: Record<string, string> | null | undefined
): { key: string; text: string; words: number }[] {
  return Object.entries(responses ?? {})
    .map(([key, v]) => {
      const text = String(v ?? "").trim();
      return { key, text, words: wordCount(text) };
    })
    .filter((r) => r.words >= AI_MIN_WORDS);
}

/** The application's score: its most AI-like response. */
export function applicationScore(scores: AiResponseScore[]): number | null {
  return scores.length ? Math.max(...scores.map((s) => s.ai)) : null;
}

/**
 * Does this application carry the AI flag?
 *
 * Decided by the score, not the status. An `error` row whose first two essays
 * scored 0.95 has already shown what the flag exists to show, and waiting for
 * the third essay to retry would hide it.
 */
export function isAiFlagged(check: Pick<AiCheck, "ai_score"> | null | undefined): boolean {
  return check?.ai_score != null && check.ai_score >= AI_FLAG_THRESHOLD;
}

/** Is a response, by itself, over the line? Used to point at WHICH essay. */
export function isResponseFlagged(score: Pick<AiResponseScore, "ai">): boolean {
  return score.ai >= AI_FLAG_THRESHOLD;
}

export function aiPercent(p: number): number {
  return Math.round(p * 100);
}

/** Should the sweep (re)check this applicant? */
export function needsAiCheck(existing: Pick<AiCheck, "status" | "attempts"> | null | undefined): boolean {
  if (!existing) return true;
  return existing.status === "error" && existing.attempts < AI_MAX_ATTEMPTS;
}

export type ParsedScore =
  | { ok: true; ai: number; human: number | null; mixed: number | null; predicted: string | null; version: string | null }
  | { ok: false; error: string };

function prob(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1 ? v : null;
}

/**
 * GPTZero `POST /v2/predict/text` → one score.
 *
 * Reads `documents[0].class_probabilities.ai`, the field the current docs
 * document. Falls back to `completely_generated_prob`, which older API versions
 * returned, so a model-version change on their side degrades rather than turns
 * every application into an error. If neither is present, that is an error
 * rather than a 0: a missing score must never read as "human-written".
 */
export function parseGptZero(json: unknown): ParsedScore {
  const body = (json ?? {}) as { documents?: unknown[]; version?: unknown };
  const doc = (Array.isArray(body.documents) ? body.documents[0] : null) as
    | {
        class_probabilities?: { ai?: unknown; human?: unknown; mixed?: unknown };
        completely_generated_prob?: unknown;
        predicted_class?: unknown;
      }
    | null;
  if (!doc) return { ok: false, error: "Detector returned no document." };
  const cp = doc.class_probabilities ?? {};
  const ai = prob(cp.ai) ?? prob(doc.completely_generated_prob);
  if (ai === null) return { ok: false, error: "Detector response had no AI probability." };
  return {
    ok: true,
    ai,
    human: prob(cp.human),
    mixed: prob(cp.mixed),
    predicted: typeof doc.predicted_class === "string" ? doc.predicted_class : null,
    version: typeof body.version === "string" ? body.version : null,
  };
}

/** Plain-language one-liner for a badge's tooltip and screen readers. */
export function describeAiCheck(check: AiCheck): string {
  if (check.ai_score == null) return "AI check: nothing scored";
  const pct = aiPercent(check.ai_score);
  const over = check.responses.filter(isResponseFlagged).length;
  const base = `AI check: ${pct}% likely AI-written (highest of ${check.responses.length} response${check.responses.length === 1 ? "" : "s"})`;
  return over ? `${base}; ${over} at or over ${aiPercent(AI_FLAG_THRESHOLD)}%` : base;
}
