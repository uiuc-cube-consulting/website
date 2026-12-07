import { citedIndexes, sourceHref, visibleSources } from "@/features/04-cube-brain-rag/lib/citations";

const citations = [1, 2, 3, 4, 5].map((n) => ({ id: `p${n}`, title: `Project ${n} — Fall 2025`, client: `Client ${n}`, term: "Fall 2025" }));

describe("citedIndexes", () => {
  test.each([
    ["Built a model [2].", [2]],
    ["See [1, 3] and [3].", [1, 3]],
    ["Adjacent [1][4]", [1, 4]],
    ["A range [2-4] and [1–2]", [1, 2, 3, 4]],
    ["Semicolons [5; 1]", [1, 5]],
    ["No markers here.", []],
    ["Not citations: [a], [ ], [0]", []],
  ])("%s", (answer, expected) => {
    expect(citedIndexes(answer)).toEqual(expected);
  });
});

describe("visibleSources", () => {
  test("Gemini answers list only cited sources, keeping their numbers", () => {
    const shown = visibleSources("Done before [2] and [4].", citations, "gemini");
    expect(shown.map((s) => s.n)).toEqual([2, 4]);
    expect(shown[0].citation.id).toBe("p2");
  });

  test("a Gemini answer without markers lists every source", () => {
    expect(visibleSources("No markers.", citations, "gemini")).toHaveLength(5);
  });

  test("markers that point past the list fall back to every source", () => {
    expect(visibleSources("Wrong [9].", citations, "gemini")).toHaveLength(5);
  });

  test("extractive answers list every source", () => {
    expect(visibleSources("[1]", citations, "extractive")).toHaveLength(5);
  });
});

describe("sourceHref", () => {
  test("links to the library filtered to the project and its term", () => {
    expect(sourceHref(citations[0])).toBe("/portal/case-studies?q=Client+1&term=Fall+2025");
  });

  test("falls back to the title when a citation has no client", () => {
    expect(sourceHref({ id: "x", title: "Old project" })).toBe("/portal/case-studies?q=Old+project");
  });
});
