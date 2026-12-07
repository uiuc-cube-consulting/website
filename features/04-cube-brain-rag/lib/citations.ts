// Which sources an answer actually cites, and where each source lives in the
// case-study library. Pure, shared by the chat UI and tests.

import { caseStudiesHref } from "@/features/01-case-study-engine/lib/url-filters";
import type { Strength } from "./confidence";

export type Citation = { id: string; title: string; client?: string; term?: string; strength?: Strength };

/**
 * The 1-based source numbers cited in an answer, ascending and unique.
 * Understands [2], [1, 3], [1][2], and ranges like [1-3] / [1–3].
 * Citations come back in retrieval order, so [n] means citations[n - 1].
 */
export function citedIndexes(answer: string): number[] {
  const found = new Set<number>();
  for (const m of answer.matchAll(/\[(\d+(?:\s*(?:[,;]|[-–])\s*\d+)*)\]/g)) {
    for (const part of m[1].split(/\s*[,;]\s*/)) {
      const range = part.split(/\s*[-–]\s*/).map(Number);
      if (range.length === 2 && range[0] <= range[1] && range[1] - range[0] < 50) {
        for (let n = range[0]; n <= range[1]; n++) found.add(n);
      } else if (range.length === 1) {
        found.add(range[0]);
      }
    }
  }
  return [...found].filter((n) => n > 0).sort((a, b) => a - b);
}

/**
 * The sources to list under an answer, each with its original number so "[2]"
 * in the text still matches "2." in the list.
 *
 * A Gemini answer lists only the sources it cites. If it cites none (or only
 * numbers that don't exist), every source is listed rather than none. Other
 * modes list every retrieved source, since the answer is built from all of them.
 */
export function visibleSources(
  answer: string,
  citations: Citation[],
  mode?: string,
): { n: number; citation: Citation }[] {
  const numbered = citations.map((citation, i) => ({ n: i + 1, citation }));
  if (mode !== "gemini") return numbered;
  const cited = new Set(citedIndexes(answer));
  const shown = numbered.filter(({ n }) => cited.has(n));
  return shown.length > 0 ? shown : numbered;
}

/** The case-study library, filtered to this source's project. */
export function sourceHref(c: Citation): string {
  return caseStudiesHref({ query: c.client || c.title, term: c.term || undefined });
}
