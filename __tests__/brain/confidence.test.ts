import { retrieve } from "@/features/04-cube-brain-rag/lib/corpus";
import { overallConfidence, strengthOf } from "@/features/04-cube-brain-rag/lib/confidence";

function confidenceFor(question: string) {
  return overallConfidence(retrieve(question, 5).map((c) => strengthOf(c.coverage)));
}

describe("strengthOf", () => {
  test.each([
    [1, "strong"],
    [0.6, "strong"],
    [0.59, "partial"],
    [0.35, "partial"],
    [0.34, "weak"],
    [0, "weak"],
  ])("coverage %s is %s", (coverage, expected) => {
    expect(strengthOf(coverage)).toBe(expected);
  });
});

describe("overallConfidence", () => {
  test("the best source sets the level; partial or better sets the count", () => {
    expect(overallConfidence(["strong", "partial", "weak"])).toEqual({
      level: "well",
      matching: 2,
      label: "Well covered by 2 past projects",
    });
    expect(overallConfidence(["partial"]).label).toBe("Partly covered by 1 past project");
    expect(overallConfidence(["weak", "weak"]).level).toBe("weak");
    expect(overallConfidence([]).level).toBe("weak");
  });
});

// Against the real corpus: the calibration questions from the README.
describe("confidence on real questions", () => {
  test("a question with a strong match is well covered", () => {
    expect(confidenceFor("3D aircraft flight path simulation").level).toBe("well");
  });

  test("a vague question is partly covered", () => {
    expect(confidenceFor("how to grow a business").level).toBe("partial");
  });

  test("an off-topic question that shares one word is weak", () => {
    expect(retrieve("esports tournament sponsorship deck").length).toBeGreaterThan(0);
    expect(confidenceFor("esports tournament sponsorship deck").level).toBe("weak");
  });

  test("generic question words don't count against a match", () => {
    expect(confidenceFor("What software or app development work have we done?").level).toBe("well");
  });
});
