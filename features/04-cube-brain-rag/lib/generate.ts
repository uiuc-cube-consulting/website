// Server-only answer generation. Two tiers:
//   • GEMINI_API_KEY set → Gemini synthesizes an answer grounded ONLY in the
//     retrieved chunks, with citations (the "RAG" path).
//   • no key → extractive fallback: return the top matches as a readable summary,
//     so the assistant is still useful before any key is configured.
// Calls the Gemini (Google AI Studio) REST API directly (no SDK dependency).

import type { Retrieved } from "./corpus";
import type { Citation } from "./citations";
import { overallConfidence, strengthOf, type Confidence } from "./confidence";

export type Answer = {
  answer: string;
  citations: Citation[];
  /** "weak": nothing retrieved matched well enough to answer from. */
  mode: "gemini" | "extractive" | "empty" | "weak";
  /** How well the library covers the question. Absent when nothing was retrieved. */
  confidence?: Confidence;
};

function toCitations(chunks: Retrieved[]): Citation[] {
  return chunks.map((c) => ({
    id: c.id,
    title: c.title,
    client: c.client,
    term: c.term,
    strength: strengthOf(c.coverage),
  }));
}

function confidenceOf(chunks: Retrieved[]): Confidence {
  return overallConfidence(chunks.map((c) => strengthOf(c.coverage)));
}

/**
 * Nothing retrieved matched well. Say so instead of handing weak context to the
 * model, which would write a confident-sounding answer from it anyway.
 */
function weak(chunks: Retrieved[], confidence: Confidence): Answer {
  return {
    answer:
      "I didn’t find past CUBE projects that closely match this. The nearest ones are listed below, " +
      "but treat them as a loose starting point.\n\n" +
      "Try rephrasing with a specific topic, industry, or deliverable, for example “market sizing”, " +
      "“app development”, or “social media marketing”.",
    citations: toCitations(chunks),
    mode: "weak",
    confidence,
  };
}

function context(chunks: Retrieved[]): string {
  return chunks.map((c, i) => `[${i + 1}] ${c.title}\n${c.text}`).join("\n\n");
}

/** Backslash-escape Markdown syntax in corpus text placed into a Markdown answer. */
export function escapeMarkdown(s: string): string {
  return s.replace(/[\\`*_[\]<>#|~]/g, (c) => `\\${c}`);
}

let warnedNoKey = false;
/** Tell whoever deploys the site, once per server process, never the member. */
function warnNoKeyOnce() {
  if (warnedNoKey) return;
  warnedNoKey = true;
  console.warn("[brain] GEMINI_API_KEY is not set; answering in extractive mode.");
}

function extractive(question: string, chunks: Retrieved[]): Answer {
  const lead = `Here’s what I found in CUBE’s past work related to “${escapeMarkdown(question.trim())}”:`;
  // A Markdown list, rendered by the chat like a Gemini answer.
  const body = chunks
    .map((c) => {
      const did = c.text.split("What CUBE did:")[1]?.trim() || c.text;
      const snippet = did.length > 280 ? did.slice(0, 280).trimEnd() + "…" : did;
      return `- **${escapeMarkdown(c.title)}**: ${escapeMarkdown(snippet.replace(/\s+/g, " "))}`;
    })
    .join("\n");
  return {
    answer: `${lead}\n\n${body}`,
    citations: toCitations(chunks),
    mode: "extractive",
  };
}

export async function generateAnswer(question: string, chunks: Retrieved[]): Promise<Answer> {
  if (chunks.length === 0) {
    return {
      answer:
        "I couldn’t find anything in CUBE’s past-project corpus for that. Try different keywords, or broaden the question.",
      citations: [],
      mode: "empty",
    };
  }

  const confidence = confidenceOf(chunks);
  if (confidence.level === "weak") return weak(chunks, confidence);

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    warnNoKeyOnce();
    return { ...extractive(question, chunks), confidence };
  }

  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const system =
    "You are CUBE Brain, an assistant for members of CUBE Consulting (a UIUC student consulting club). " +
    "Answer the question using ONLY the provided context about CUBE's past projects. " +
    "Cite the projects you draw on inline by their bracket number, e.g. [2]. " +
    "If the context doesn't contain enough to answer, say so plainly. Be concise and practical.";

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: {
          "x-goog-api-key": apiKey,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `Context (CUBE past projects):\n\n${context(chunks)}\n\nQuestion: ${question}`,
                },
              ],
            },
          ],
          generationConfig: { maxOutputTokens: 700 },
        }),
      }
    );

    if (!res.ok) {
      // Fall back gracefully rather than failing the request.
      return { ...extractive(question, chunks), confidence };
    }
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts)
      ? parts.map((p: { text?: string }) => p.text ?? "").join("")
      : "";
    if (!text) return { ...extractive(question, chunks), confidence };

    return {
      answer: text,
      citations: toCitations(chunks),
      mode: "gemini",
      confidence,
    };
  } catch {
    return { ...extractive(question, chunks), confidence };
  }
}
