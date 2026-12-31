import {
  AI_FLAG_THRESHOLD,
  AI_MAX_ATTEMPTS,
  AI_MIN_WORDS,
  applicationScore,
  isAiFlagged,
  needsAiCheck,
  parseGptZero,
  writtenResponses,
} from "@/features/03-recruitment-ats/lib/ai-check";

const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");

describe("which responses are checked", () => {
  test("every answer at or over the word floor, nothing under it", () => {
    const out = writtenResponses({
      NetID: "abc2",
      "How did you hear about CUBE?": "A friend told me at quad day",
      "Why CUBE?": words(AI_MIN_WORDS),
      "Case essay": words(400),
      "Almost an essay": words(AI_MIN_WORDS - 1),
    });
    expect(out.map((r) => r.key)).toEqual(["Why CUBE?", "Case essay"]);
    expect(out[1].words).toBe(400);
  });

  test("tolerates a missing or empty responses object", () => {
    expect(writtenResponses(null)).toEqual([]);
    expect(writtenResponses({})).toEqual([]);
  });
});

describe("the flag", () => {
  const s = (ai: number) => ({ key: "k", words: 100, ai, human: null, mixed: null, predicted: null });

  test("the application scores as its most AI-like response, not the average", () => {
    expect(applicationScore([s(0.05), s(0.92), s(0.1)])).toBe(0.92);
    expect(applicationScore([])).toBeNull();
  });

  test("70% exactly is flagged; just under is not", () => {
    expect(AI_FLAG_THRESHOLD).toBe(0.7);
    expect(isAiFlagged({ ai_score: 0.7 })).toBe(true);
    expect(isAiFlagged({ ai_score: 0.6999 })).toBe(false);
    expect(isAiFlagged({ ai_score: null })).toBe(false);
    expect(isAiFlagged(null)).toBe(false);
  });

  test("errors are retried up to the cap; finished checks are not repeated", () => {
    expect(needsAiCheck(undefined)).toBe(true);
    expect(needsAiCheck({ status: "done", attempts: 1 })).toBe(false);
    expect(needsAiCheck({ status: "no_text", attempts: 1 })).toBe(false);
    expect(needsAiCheck({ status: "error", attempts: AI_MAX_ATTEMPTS - 1 })).toBe(true);
    expect(needsAiCheck({ status: "error", attempts: AI_MAX_ATTEMPTS })).toBe(false);
  });
});

describe("parsing GPTZero", () => {
  test("reads class_probabilities.ai from the current API", () => {
    const r = parseGptZero({
      version: "2026-10-07-base",
      documents: [{ predicted_class: "ai", class_probabilities: { human: 0.05, ai: 0.9, mixed: 0.05 } }],
    });
    expect(r).toEqual({ ok: true, ai: 0.9, human: 0.05, mixed: 0.05, predicted: "ai", version: "2026-10-07-base" });
  });

  test("falls back to the older completely_generated_prob", () => {
    const r = parseGptZero({ documents: [{ completely_generated_prob: 0.81 }] });
    expect(r.ok && r.ai).toBe(0.81);
  });

  test("a missing score is an error, never a 0 that reads as human-written", () => {
    expect(parseGptZero({ documents: [{}] }).ok).toBe(false);
    expect(parseGptZero({ documents: [] }).ok).toBe(false);
    expect(parseGptZero(null).ok).toBe(false);
    expect(parseGptZero({ documents: [{ class_probabilities: { ai: 1.7 } }] }).ok).toBe(false);
  });
});
