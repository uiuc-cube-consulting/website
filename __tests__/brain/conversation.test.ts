import { retrieve } from "@/features/04-cube-brain-rag/lib/corpus";
import {
  contextualQuery,
  historyForRequest,
  looksLikeFollowUp,
  needsConversationContext,
  parseHistory,
  stripCitationMarkers,
  type Turn,
} from "@/features/04-cube-brain-rag/lib/conversation";
import { historyContents } from "@/features/04-cube-brain-rag/lib/gemini";

const aircraft: Turn[] = [
  { role: "user", content: "3D aircraft flight path simulation" },
  { role: "assistant", content: "AeroXplorer built a simulator [1].", sources: ["AeroXplorer — Fall 2025"] },
];

describe("follow-up retrieval on the real corpus", () => {
  const followUp = "Who was the client for that one, and what else did we deliver?";

  test("without history, a follow-up has nothing to search on", () => {
    const hits = retrieve(followUp);
    expect(hits.some((h) => h.client === "AeroXplorer")).toBe(false);
  });

  test("with history, the follow-up finds the earlier project", () => {
    const hits = retrieve(contextualQuery(followUp, aircraft));
    expect(hits[0].client).toBe("AeroXplorer");
  });

  test("the issue's example: 'those' resolves to the hardware market-sizing projects", () => {
    const first = "How have we approached market sizing for hardware clients?";
    const firstHits = retrieve(first);
    const history: Turn[] = [
      { role: "user", content: first },
      { role: "assistant", content: "Three projects…", sources: firstHits.slice(0, 3).map((h) => h.title) },
    ];
    const second = "Which of those used primary interviews?";
    const alone = retrieve(second).map((h) => h.id);
    const withContext = retrieve(contextualQuery(second, history)).map((h) => h.id);
    const earlier = new Set(firstHits.slice(0, 3).map((h) => h.id));
    const overlap = (ids: string[]) => ids.filter((id) => earlier.has(id)).length;
    expect(overlap(withContext)).toBeGreaterThan(overlap(alone));
    expect(overlap(withContext)).toBeGreaterThanOrEqual(2);
  });
});

describe("needsConversationContext", () => {
  test("only with history, and only for follow-ups or weak retrieval", () => {
    expect(needsConversationContext("Which of those?", [], [])).toBe(false);
    expect(needsConversationContext("Which of those?", aircraft, [{ coverage: 1 }])).toBe(true);
    expect(needsConversationContext("battery model", aircraft, [{ coverage: 0.9 }])).toBe(false);
    expect(needsConversationContext("battery model", aircraft, [{ coverage: 0.1 }])).toBe(true);
  });
});

describe("looksLikeFollowUp", () => {
  test.each([
    ["Which of those used interviews?", true],
    ["What about the client?", true],
    ["How did they price it?", true],
    ["Show past social media projects.", false],
    ["market sizing for hardware", false],
  ])("%s", (q, expected) => expect(looksLikeFollowUp(q)).toBe(expected));
});

describe("parseHistory", () => {
  test("absent history is empty", () => {
    expect(parseHistory(undefined)).toEqual({ ok: true, history: [] });
  });

  test("keeps valid turns and drops blank ones", () => {
    const r = parseHistory([...aircraft, { role: "user", content: "  " }]);
    expect(r).toEqual({ ok: true, history: aircraft });
  });

  test("rejects malformed history", () => {
    expect(parseHistory("hi").ok).toBe(false);
    expect(parseHistory([{ role: "system", content: "x" }]).ok).toBe(false);
    expect(parseHistory([{ role: "assistant", content: "x", sources: [5] }]).ok).toBe(false);
  });
});

describe("historyForRequest", () => {
  test("keeps the newest six turns and trims long ones", () => {
    const turns: Turn[] = Array.from({ length: 8 }, (_, i) => ({
      role: i % 2 ? "assistant" : "user",
      content: i === 7 ? "y".repeat(3000) : `m${i}`,
    }));
    const out = historyForRequest(turns);
    expect(out.map((t) => t.content.slice(0, 2))).toEqual(["m2", "m3", "m4", "m5", "m6", "yy"]);
    expect(out[5].content.length).toBe(2001);
    expect(parseHistory(out).ok).toBe(true);
  });
});

describe("prompt helpers", () => {
  test("old citation markers are stripped from earlier answers", () => {
    expect(stripCitationMarkers("Built it [1] and tested [2, 3].")).toBe("Built it and tested.");
  });

  test("history becomes alternating Gemini turns ending on the model", () => {
    const contents = historyContents([
      { role: "assistant", content: "orphan" },
      { role: "user", content: "a" },
      { role: "user", content: "b" },
      { role: "assistant", content: "c" },
      { role: "user", content: "unanswered" },
    ]);
    expect(contents).toEqual([
      { role: "user", parts: [{ text: "a\n\nb" }] },
      { role: "model", parts: [{ text: "c" }] },
    ]);
  });
});
