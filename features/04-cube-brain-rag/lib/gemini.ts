// The one place Brain calls the Gemini (Google AI Studio) REST API. Server-only.
// No SDK dependency. Returns null on any failure so callers fall back.

export type GeminiContent = { role: "user" | "model"; parts: { text: string }[] };

export function geminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

export async function callGemini(opts: {
  system: string;
  contents: GeminiContent[];
  maxOutputTokens: number;
  /** 0 turns thinking off, for short calls where thinking would eat the token budget. */
  thinkingBudget?: number;
}): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: opts.system }] },
          contents: opts.contents,
          generationConfig: {
            maxOutputTokens: opts.maxOutputTokens,
            ...(opts.thinkingBudget !== undefined ? { thinkingConfig: { thinkingBudget: opts.thinkingBudget } } : {}),
          },
        }),
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts) ? parts.map((p: { text?: string }) => p.text ?? "").join("") : "";
    return text || null;
  } catch {
    return null;
  }
}

/** Earlier turns as alternating Gemini contents, starting with a user turn. */
export function historyContents(turns: { role: "user" | "assistant"; content: string }[]): GeminiContent[] {
  const out: GeminiContent[] = [];
  for (const t of turns) {
    const role = t.role === "user" ? "user" : "model";
    if (out.length === 0 && role === "model") continue;
    const last = out[out.length - 1];
    if (last && last.role === role) last.parts[0].text += `\n\n${t.content}`;
    else out.push({ role, parts: [{ text: t.content }] });
  }
  // The question that follows is a user turn, so end on the model's turn.
  if (out.length > 0 && out[out.length - 1].role === "user") out.pop();
  return out;
}
