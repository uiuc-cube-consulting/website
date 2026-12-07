// Conversation memory for CUBE Brain. The server stays stateless: the browser
// keeps the chat and re-sends the last few turns with each question. Pure and
// shared by the chat UI, the route, and tests.

import { strengthOf } from "./confidence";

export type Turn = {
  role: "user" | "assistant";
  content: string;
  /** For assistant turns: titles of the sources the answer used. */
  sources?: string[];
};

/** At most three question/answer pairs. */
export const HISTORY_MAX_MESSAGES = 6;
/** The browser trims each message to this before sending. */
export const HISTORY_CLIENT_CHARS = 2000;
/** The server refuses anything larger than these. */
export const HISTORY_MAX_CHARS_PER_MESSAGE = 4000;
export const HISTORY_MAX_TOTAL_CHARS = 16000;
export const HISTORY_MAX_SOURCES = 5;
const SOURCE_MAX_CHARS = 200;

export type HistoryResult = { ok: true; history: Turn[] } | { ok: false; error: string };

/**
 * Validate client-supplied history. Absent means no history. Anything else
 * malformed or oversized is rejected (the route answers 400), never trimmed
 * silently: a client sending the wrong shape is a bug worth hearing about.
 */
export function parseHistory(raw: unknown): HistoryResult {
  if (raw === undefined || raw === null) return { ok: true, history: [] };
  if (!Array.isArray(raw)) return { ok: false, error: "history must be a list of messages." };
  if (raw.length > HISTORY_MAX_MESSAGES) {
    return { ok: false, error: `Send at most ${HISTORY_MAX_MESSAGES} earlier messages.` };
  }

  const history: Turn[] = [];
  let total = 0;
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, error: "Each history message must be an object." };
    }
    const { role, content, sources } = item as Record<string, unknown>;
    if (role !== "user" && role !== "assistant") {
      return { ok: false, error: "History roles must be user or assistant." };
    }
    if (typeof content !== "string" || content.length > HISTORY_MAX_CHARS_PER_MESSAGE) {
      return { ok: false, error: "A history message is missing or too long." };
    }
    total += content.length;

    let cleanSources: string[] | undefined;
    if (sources !== undefined) {
      if (
        role !== "assistant" ||
        !Array.isArray(sources) ||
        sources.length > HISTORY_MAX_SOURCES ||
        !sources.every((s) => typeof s === "string" && s.length <= SOURCE_MAX_CHARS)
      ) {
        return { ok: false, error: "History sources are malformed." };
      }
      cleanSources = sources as string[];
      total += cleanSources.join("").length;
    }

    if (content.trim()) history.push({ role, content, ...(cleanSources ? { sources: cleanSources } : {}) });
  }
  if (total > HISTORY_MAX_TOTAL_CHARS) return { ok: false, error: "The conversation history is too long." };
  return { ok: true, history };
}

/** Pick and trim the turns the browser sends (the newest ones). */
export function historyForRequest(turns: Turn[]): Turn[] {
  return turns.slice(-HISTORY_MAX_MESSAGES).map((t) => ({
    role: t.role,
    content: t.content.length > HISTORY_CLIENT_CHARS ? t.content.slice(0, HISTORY_CLIENT_CHARS) + "…" : t.content,
    ...(t.role === "assistant" && t.sources?.length
      ? { sources: t.sources.slice(0, HISTORY_MAX_SOURCES).map((s) => s.slice(0, SOURCE_MAX_CHARS)) }
      : {}),
  }));
}

// Words and phrases that point back at an earlier answer.
const REFERS_BACK =
  /\b(those|these|them|they|their|it|its|that|this one|that one|the (?:same|client|project|team|company|ones?)|which of|what about|how about|any others?|another|else|more on|also|instead)\b/i;

/** Does the question lean on earlier turns to make sense? */
export function looksLikeFollowUp(question: string): boolean {
  return REFERS_BACK.test(question);
}

/**
 * Should retrieval use the conversation? Only when there is one, and the
 * question either points back at it or doesn't retrieve well on its own. A
 * fresh, specific question in the middle of a chat is left alone.
 */
export function needsConversationContext(
  question: string,
  history: Turn[],
  results: { coverage: number }[],
): boolean {
  if (history.length === 0) return false;
  if (looksLikeFollowUp(question)) return true;
  return results.every((r) => strengthOf(r.coverage) === "weak");
}

/** "Client — Fall 2025" → "Client". The term would pull in every project from that semester. */
function clientOf(title: string): string {
  return title.split(" — ")[0].trim();
}

/**
 * The cheap standalone query: the follow-up plus the previous question and the
 * clients that answer drew on. Used without a Gemini key, and as the fallback
 * when the rewrite call fails.
 */
export function contextualQuery(question: string, history: Turn[]): string {
  const lastUser = [...history].reverse().find((t) => t.role === "user");
  const lastAnswer = [...history].reverse().find((t) => t.role === "assistant");
  const clients = (lastAnswer?.sources ?? []).map(clientOf);
  return [question, lastUser?.content ?? "", ...clients].filter(Boolean).join(" ");
}

/** Drop [n] markers from an earlier answer: those numbers belonged to that answer's sources. */
export function stripCitationMarkers(s: string): string {
  return s.replace(/\s?\[\d+(?:\s*(?:[,;]|[-–])\s*\d+)*\]/g, "");
}
