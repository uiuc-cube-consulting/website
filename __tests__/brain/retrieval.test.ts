import { retrieve, corpusSize } from "@/features/04-cube-brain-rag/lib/corpus";
import corpus from "@/features/04-cube-brain-rag/data/corpus.json";
import caseStudies from "@/features/01-case-study-engine/data/case_studies.json";

describe("Brain retrieval", () => {
  // Ported from the former standalone eval; exercise the production retriever.
  test.each([
    ["battery charge model prediction", "Cache Energy"],
    ["social media marketing and product launch", "TAVO"],
    ["market sizing and cost model for AR eyepieces", "Inprentus"],
    ["CAD prototype and app development", "BYLD"],
    // A Fall 2025 project: the corpus is built from case_studies.json, which
    // includes the recent semesters.
    ["3D aircraft flight path simulation", "AeroXplorer"],
  ])("finds the expected project for %s", (question, expected) => {
    const hits = retrieve(question, 5);
    expect(hits.length).toBeLessThanOrEqual(5);
    expect(hits.some((hit) => `${hit.title} ${hit.text}`.toLowerCase().includes(expected.toLowerCase()))).toBe(true);
  });

  test.each(["how did we do it", "whom", "", "   "])(
    "returns no matches for an empty or stopword-only query: %s",
    (question) => {
      expect(retrieve(question)).toEqual([]);
    }
  );

  test("chunk ids are case-study ids, so citations can link to the library", () => {
    const ids = new Set((caseStudies as { id: string }[]).map((s) => s.id));
    const chunks = (corpus as { chunks: { id: string }[] }).chunks;
    expect(chunks.length).toBe(corpusSize());
    for (const c of chunks) expect(ids.has(c.id)).toBe(true);
  });
});
