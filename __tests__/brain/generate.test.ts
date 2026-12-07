import { escapeMarkdown, generateAnswer, rewriteFollowUp } from "@/features/04-cube-brain-rag/lib/generate";
import type { Retrieved } from "@/features/04-cube-brain-rag/lib/corpus";

const chunks: Retrieved[] = [{
  id: "sample-project",
  title: "Sample project",
  client: "Example",
  term: "Spring 2026",
  keywords: ["Prototype"],
  text: "Project context. What CUBE did: Built a sample prototype.",
  source: "synthetic fixture",
  score: 1,
  coverage: 1,
}];
const citations = [{ id: "sample-project", title: "Sample project", client: "Example", term: "Spring 2026", strength: "strong" }];
const wellCovered = { level: "well", matching: 1, label: "Well covered by 1 past project" };

describe("generateAnswer", () => {
  const originalKey = process.env.GEMINI_API_KEY;
  let fetchMock: jest.SpyInstance;

  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
    // No test may reach the real API, even if a developer has credentials set.
    fetchMock = jest.spyOn(global, "fetch").mockRejectedValue(new Error("Unexpected fetch"));
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
    jest.restoreAllMocks();
  });

  test("empty chunks return empty mode without calling Gemini", async () => {
    process.env.GEMINI_API_KEY = "test-only-key";
    const result = await generateAnswer("prototype", []);
    expect(result.mode).toBe("empty");
    expect(result.answer).toContain("Try different keywords");
    expect(result.citations).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("no API key returns an extractive answer with citations", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const result = await generateAnswer("prototype", chunks);
    expect(result.mode).toBe("extractive");
    expect(result.answer).toContain("Built a sample prototype.");
    // A Markdown list item per source, and no deploy hint shown to members.
    expect(result.answer).toContain("- **Sample project**:");
    expect(result.answer).not.toMatch(/GEMINI|API_KEY/);
    warn.mockRestore();
    expect(result.citations).toEqual(citations);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("a non-OK Gemini response falls back to the same extractive answer", async () => {
    const fallback = await generateAnswer("prototype", chunks);
    process.env.GEMINI_API_KEY = "test-only-key";
    fetchMock.mockResolvedValue(new Response(null, { status: 503 }));
    expect(await generateAnswer("prototype", chunks)).toEqual(fallback);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("a successful Gemini response returns its answer and source citations", async () => {
    process.env.GEMINI_API_KEY = "test-only-key";
    fetchMock.mockResolvedValue(Response.json({
      candidates: [{ content: { parts: [{ text: "Built a prototype" }, { text: " [1]." }] } }],
    }));
    expect(await generateAnswer("prototype", chunks)).toEqual({
      mode: "gemini",
      answer: "Built a prototype [1].",
      citations,
      confidence: wellCovered,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("conversation", () => {
  const originalKey = process.env.GEMINI_API_KEY;
  afterEach(() => {
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
    jest.restoreAllMocks();
  });

  const history = [
    { role: "user" as const, content: "Earlier question" },
    { role: "assistant" as const, content: "Earlier answer [1].", sources: ["Old — Fall 2020"] },
  ];

  test("earlier turns go before the sources, without their old [n] markers", async () => {
    process.env.GEMINI_API_KEY = "test-only-key";
    const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(Response.json({
      candidates: [{ content: { parts: [{ text: "Follow-up answer [1]." }] } }],
    }));
    await generateAnswer("Which of those?", chunks, history);
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.contents.map((c: { role: string }) => c.role)).toEqual(["user", "model", "user"]);
    expect(body.contents[1].parts[0].text).toBe("Earlier answer.");
    expect(body.contents[2].parts[0].text).toMatch(/^Context \(CUBE past projects\)/);
    expect(body.contents[2].parts[0].text).toContain("Question: Which of those?");
    expect(body.systemInstruction.parts[0].text).toContain("never cite them");
  });

  test("rewriteFollowUp returns Gemini's standalone query", async () => {
    process.env.GEMINI_API_KEY = "test-only-key";
    const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(Response.json({
      candidates: [{ content: { parts: [{ text: " \"hardware market sizing primary interviews\"\n" }] } }],
    }));
    expect(await rewriteFollowUp("Which of those used interviews?", history)).toBe(
      "hardware market sizing primary interviews",
    );
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingBudget: 0 });
  });

  test("rewriteFollowUp is null without a key or when the call fails", async () => {
    delete process.env.GEMINI_API_KEY;
    expect(await rewriteFollowUp("Which of those?", history)).toBeNull();
    process.env.GEMINI_API_KEY = "test-only-key";
    jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 500 }));
    expect(await rewriteFollowUp("Which of those?", history)).toBeNull();
  });
});

describe("confidence", () => {
  const originalKey = process.env.GEMINI_API_KEY;
  afterEach(() => {
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
    jest.restoreAllMocks();
  });

  test("weak retrieval says so and skips the model call", async () => {
    process.env.GEMINI_API_KEY = "test-only-key";
    const fetchMock = jest.spyOn(global, "fetch").mockRejectedValue(new Error("Unexpected fetch"));
    const weakChunks = chunks.map((c) => ({ ...c, coverage: 0.2 }));
    const result = await generateAnswer("prototype", weakChunks);
    expect(result.mode).toBe("weak");
    expect(result.confidence).toEqual({ level: "weak", matching: 0, label: "Not much in the library on this" });
    expect(result.answer).toContain("Try rephrasing");
    expect(result.citations[0].strength).toBe("weak");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("partial coverage still answers, labelled as partly covered", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    const result = await generateAnswer("prototype", chunks.map((c) => ({ ...c, coverage: 0.4 })));
    expect(result.mode).toBe("extractive");
    expect(result.confidence?.label).toBe("Partly covered by 1 past project");
  });
});

describe("escapeMarkdown", () => {
  test("escapes Markdown syntax in corpus text", () => {
    expect(escapeMarkdown("a*b_c [d] `e`")).toBe("a\\*b\\_c \\[d\\] \\`e\\`");
  });
});
