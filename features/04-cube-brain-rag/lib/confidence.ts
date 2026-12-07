// How well the library covers a question: a strength per source and one label
// per answer. Pure; the coverage numbers come from retrieve() in corpus.ts.
//
// Coverage, not the raw TF-IDF score, drives this. A raw score grows with the
// length of the question and how often a word repeats in a project, so it can't
// be compared across questions. Coverage is the share of the question's
// informative words (weighted by rarity) that a project contains, from 0 to 1:
//   - generic question words ("have", "projects", "clients", "built", …) are
//     ignored, so "What app work have we done?" isn't penalised for "have";
//   - a word no project uses counts against every match, at the weight of the
//     rarest known word, so "esports tournament sponsorship deck" matching only
//     "deck" scores low.
//
// Thresholds were read off the retrieval distribution over a set of on-topic,
// vague, and off-topic questions; see "Confidence" in the feature README.

export type Strength = "strong" | "partial" | "weak";
export type ConfidenceLevel = "well" | "partial" | "weak";

export const STRONG_COVERAGE = 0.6;
export const PARTIAL_COVERAGE = 0.35;

export function strengthOf(coverage: number): Strength {
  if (coverage >= STRONG_COVERAGE) return "strong";
  if (coverage >= PARTIAL_COVERAGE) return "partial";
  return "weak";
}

export type Confidence = {
  level: ConfidenceLevel;
  /** Sources at partial strength or better. */
  matching: number;
  label: string;
};

export const CONFIDENCE_TOOLTIP =
  "How closely past projects match your question, not whether the answer is correct.";

export const STRENGTH_LABEL: Record<Strength, string> = {
  strong: "Strong match",
  partial: "Partial match",
  weak: "Weak match",
};

function projects(n: number): string {
  return `${n} past project${n === 1 ? "" : "s"}`;
}

/** The answer's label: its best source sets the level, the rest set the count. */
export function overallConfidence(strengths: Strength[]): Confidence {
  const matching = strengths.filter((s) => s !== "weak").length;
  if (strengths.includes("strong")) {
    return { level: "well", matching, label: `Well covered by ${projects(matching)}` };
  }
  if (matching > 0) {
    return { level: "partial", matching, label: `Partly covered by ${projects(matching)}` };
  }
  return { level: "weak", matching: 0, label: "Not much in the library on this" };
}
