// Server-only answer generation. Two tiers:
//   • GEMINI_API_KEY set → Gemini synthesizes an answer grounded ONLY in the
//     retrieved chunks, with citations (the "RAG" path).
//   • no key → extractive fallback: return the top matches as a readable summary,
//     so the assistant is still useful before any key is configured.
// Gemini calls go through lib/gemini.ts (REST, no SDK dependency).

import type { Retrieved } from "./corpus";
import type { Citation } from "./citations";
import { overallConfidence, strengthOf, type Confidence } from "./confidence";
import { stripCitationMarkers, type Turn } from "./conversation";
import { callGemini, geminiConfigured, historyContents, type GeminiContent } from "./gemini";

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

export async function generateAnswer(
  question: string,
  chunks: Retrieved[],
  history: Turn[] = [],
): Promise<Answer> {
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

  if (!geminiConfigured()) {
    warnNoKeyOnce();
    return { ...extractive(question, chunks), confidence };
  }

  const system =
    "You are CUBE Brain, an assistant for members of CUBE Consulting (a UIUC student consulting club). " +
    "Answer the question using ONLY the provided context about CUBE's past projects. " +
    "Cite the projects you draw on inline by their bracket number, e.g. [2]. " +
    "If the context doesn't contain enough to answer, say so plainly. Be concise and practical. " +
    "Earlier turns of the conversation are there only to help you understand follow-up questions " +
    "(what \"those\" or \"that client\" refers to). They are not sources: never cite them, and cite " +
    "only the numbered context in the latest message.";

  // Earlier turns first, then the sources and the question in a single final
  // message, so the model can't mistake the conversation for a source. Old [n]
  // markers are stripped because those numbers belonged to earlier sources.
  const contents: GeminiContent[] = [
    ...historyContents(
      history.map((t) => ({
        role: t.role,
        content: t.role === "assistant" ? stripCitationMarkers(t.content) : t.content,
      }))
    ),
    {
      role: "user",
      parts: [{ text: `Context (CUBE past projects):\n\n${context(chunks)}\n\nQuestion: ${question}` }],
    },
  ];

  const text = await callGemini({ system, contents, maxOutputTokens: 700 });
  // Fall back gracefully rather than failing the request.
  if (!text) return { ...extractive(question, chunks), confidence };

  return {
    answer: text,
    citations: toCitations(chunks),
    mode: "gemini",
    confidence,
  };
}

/**
 * Rewrite a follow-up ("which of those used interviews?") as a standalone search
 * query, using the conversation. Null without a key or on any failure; the
 * caller then uses contextualQuery() instead.
 */
export async function rewriteFollowUp(question: string, history: Turn[]): Promise<string | null> {
  if (!geminiConfigured() || history.length === 0) return null;
  const transcript = history
    .map((t) => `${t.role === "user" ? "Member" : "Brain"}: ${stripCitationMarkers(t.content).slice(0, 800)}` +
      (t.sources?.length ? `\n(Sources: ${t.sources.join("; ")})` : ""))
    .join("\n\n");
  const text = await callGemini({
    system:
      "Rewrite the member's follow-up question as a standalone keyword search query over CUBE Consulting's " +
      "past projects. Resolve references like \"those\" or \"that client\" using the conversation, naming " +
      "the topics or clients they refer to. Reply with the query only, under 25 words, no quotes.",
    contents: [{ role: "user", parts: [{ text: `Conversation:\n${transcript}\n\nFollow-up: ${question}` }] }],
    maxOutputTokens: 80,
    thinkingBudget: 0,
  });
  const query = text?.trim().replace(/^["']|["']$/g, "");
  return query && query.length <= 300 ? query : null;
}
