import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { corpusSize, retrieve } from "@/features/04-cube-brain-rag/lib/corpus";
import { generateAnswer, rewriteFollowUp } from "@/features/04-cube-brain-rag/lib/generate";
import {
  contextualQuery,
  needsConversationContext,
  parseHistory,
} from "@/features/04-cube-brain-rag/lib/conversation";
import { BRAIN_QUESTION_LIMIT } from "@/features/04-cube-brain-rag/lib/limits";

// Members-only RAG endpoint: retrieve relevant past-project chunks, then answer
// (Gemini when keyed, extractive otherwise). The corpus is internal data, and the
// route is auth-gated, so client-confidential material never leaves the member boundary.
//
// Body: { question, history? }. `history` is the last few turns of the chat,
// kept by the browser and re-sent each time (lib/conversation.ts); the server
// stores nothing. It is client input, so it is validated like the question.

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      !("question" in body) || typeof body.question !== "string") {
    return NextResponse.json({ error: "A question is required." }, { status: 400 });
  }
  if (body.question.length > BRAIN_QUESTION_LIMIT) {
    return NextResponse.json(
      { error: `Please keep your question to ${BRAIN_QUESTION_LIMIT} characters or fewer.` },
      { status: 400 },
    );
  }
  const question = body.question.trim();
  if (!question) return NextResponse.json({ error: "A question is required." }, { status: 400 });

  const parsed = parseHistory((body as Record<string, unknown>).history);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const history = parsed.history;

  try {
    let chunks = retrieve(question, 5);
    // A follow-up ("which of those…") has nothing to search on by itself, so
    // retrieve with a standalone version: Gemini's rewrite when keyed, else the
    // question plus the previous one and the clients its answer drew on.
    if (needsConversationContext(question, history, chunks)) {
      const standalone = (await rewriteFollowUp(question, history)) ?? contextualQuery(question, history);
      chunks = retrieve(standalone, 5);
    }
    const answer = await generateAnswer(question, chunks, history);
    return NextResponse.json({ ...answer, corpusSize: corpusSize() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to answer" },
      { status: 500 }
    );
  }
}
