"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Info, RotateCcw, Send } from "lucide-react";
import { BRAIN_QUESTION_LIMIT } from "../lib/limits";
import { BrainMarkdown } from "./BrainMarkdown";
import { sourceHref, visibleSources, type Citation } from "../lib/citations";
import { historyForRequest, type Turn } from "../lib/conversation";
import {
  CONFIDENCE_TOOLTIP,
  STRENGTH_LABEL,
  type Confidence,
  type Strength,
} from "../lib/confidence";

const STRENGTH_STYLE: Record<Strength, string> = {
  strong: "border-emerald-600/30 bg-emerald-50 text-emerald-800",
  partial: "border-[var(--gold)]/40 bg-[var(--gold)]/10 text-[var(--gold-deep)]",
  weak: "border-[var(--border)] bg-white text-[var(--muted)]",
};

const LEVEL_DOT: Record<Confidence["level"], string> = {
  well: "bg-emerald-600",
  partial: "bg-[var(--gold)]",
  weak: "bg-[var(--muted)]",
};

function StrengthBadge({ strength }: { strength: Strength }) {
  return (
    <span
      className={`ml-1.5 inline-block rounded-full border px-1.5 py-px align-middle text-[10px] font-semibold leading-tight ${STRENGTH_STYLE[strength]}`}
    >
      {STRENGTH_LABEL[strength].replace(" match", "")}
    </span>
  );
}

function ConfidenceNote({ confidence }: { confidence: Confidence }) {
  return (
    <p
      className="mt-3 flex items-center gap-1.5 text-[12px] text-[var(--muted)]"
      title={CONFIDENCE_TOOLTIP}
    >
      <span aria-hidden className={`inline-block h-2 w-2 rounded-full ${LEVEL_DOT[confidence.level]}`} />
      <span>{confidence.label}</span>
      <Info size={12} aria-hidden className="shrink-0" />
      <span className="sr-only">. {CONFIDENCE_TOOLTIP}</span>
    </p>
  );
}

type Msg = {
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
  mode?: string;
  confidence?: Confidence;
};

const STARTERS = [
  "How have we approached market sizing for hardware clients?",
  "Show past social media / brand marketing projects.",
  "What software or app development work have we done?",
  "Have we built any machine learning or data models?",
];

/**
 * The earlier turns sent with a question. Error messages are left out: they
 * aren't part of the conversation, just a failed request.
 */
function historyFrom(messages: Msg[]): Turn[] {
  return historyForRequest(
    messages
      .filter((m) => m.role === "user" || m.mode)
      .map((m) =>
        m.role === "user"
          ? { role: "user", content: m.content }
          : {
              role: "assistant",
              content: m.content,
              sources: visibleSources(m.content, m.citations ?? [], m.mode).map((s) => s.citation.title),
            }
      )
  );
}

export function BrainChat() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Bumped by "New chat", so an answer still in flight lands nowhere.
  const chatId = useRef(0);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    const id = chatId.current;
    const history = historyFrom(messages);
    setInput("");
    setMessages((m) => [...m, { role: "user", content: q }]);
    setBusy(true);
    try {
      const r = await fetch("/api/brain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, history }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || `Failed (${r.status})`);
      if (id !== chatId.current) return;
      setMessages((m) => [...m, {
          role: "assistant",
          content: data.answer,
          citations: data.citations,
          mode: data.mode,
          confidence: data.confidence,
        }]);
    } catch (e) {
      if (id !== chatId.current) return;
      setMessages((m) => [...m, { role: "assistant", content: e instanceof Error ? e.message : "Something went wrong." }]);
    } finally {
      if (id === chatId.current) {
        setBusy(false);
        requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" }));
      }
    }
  }

  function newChat() {
    chatId.current += 1;
    setMessages([]);
    setInput("");
    setBusy(false);
    inputRef.current?.focus();
  }

  return (
    <div className="flex h-[calc(100vh-16rem)] min-h-[420px] flex-col overflow-hidden rounded-3xl border border-[var(--border)] bg-white">
      {/* aria-live: screen readers announce each new message as it is added. */}
      <div
        ref={scrollRef}
        className="flex-1 space-y-4 overflow-y-auto p-5 md:p-6"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-busy={busy}
        aria-label="Conversation with CUBE Brain"
      >
        {messages.length === 0 ? (
          <div className="mx-auto max-w-xl py-8 text-center">
            <h2 className="font-display text-xl font-bold text-[var(--bg-dark)]">Ask about CUBE’s past work</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Grounded in our past engagements. Try one of these:
            </p>
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              {STARTERS.map((s) => (
                <button
                  key={s}
                  onClick={() => ask(s)}
                  className="rounded-xl border border-[var(--border)] bg-[var(--bg-cream)]/40 px-4 py-3 text-left text-sm text-[var(--bg-dark)] hover:border-[var(--gold)]"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m, i) => (
            <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-[15px] leading-relaxed ${
                  m.role === "user"
                    ? "bg-[var(--bg-dark)] text-[var(--fg-on-dark)]"
                    : "border border-[var(--border)] bg-[var(--bg-cream)]/50 text-[var(--bg-dark)]"
                }`}
              >
                {m.role === "assistant" && m.mode ? (
                  <BrainMarkdown>{m.content}</BrainMarkdown>
                ) : (
                  // User messages and errors stay plain text.
                  <p className="whitespace-pre-wrap">{m.content}</p>
                )}
                {m.confidence && <ConfidenceNote confidence={m.confidence} />}
                {m.citations && m.citations.length > 0 && (
                  <div className="mt-3 border-t border-[var(--border)] pt-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Sources</p>
                    <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-[12px] text-[var(--muted)]">
                      {/* value keeps each source's original number, so [2] in the answer
                          still matches "2." here when uncited sources are hidden. */}
                      {visibleSources(m.content, m.citations, m.mode).map(({ n, citation: c }) => (
                        <li key={c.id} value={n}>
                          <Link
                            href={sourceHref(c)}
                            className="underline decoration-[var(--border)] underline-offset-2 hover:text-[var(--bg-dark)] hover:decoration-[var(--gold)]"
                          >
                            {c.title}
                          </Link>
                          {c.strength && <StrengthBadge strength={c.strength} />}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
        {busy && <p className="text-sm text-[var(--muted)]">Thinking…</p>}
      </div>

      <form
        onSubmit={(e) => { e.preventDefault(); ask(input); }}
        className="flex items-center gap-2 border-t border-[var(--border)] p-3"
      >
        {messages.length > 0 && (
          <button
            type="button"
            onClick={newChat}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-2 text-sm text-[var(--muted)] hover:border-[var(--gold)] hover:text-[var(--bg-dark)]"
            title="Start a new conversation. Brain forgets the earlier questions."
          >
            <RotateCcw size={14} aria-hidden />
            New chat
          </button>
        )}
        <input
          ref={inputRef}
          maxLength={BRAIN_QUESTION_LIMIT}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={messages.length > 0 ? "Ask a follow-up, or something new…" : "Ask about a topic, client, or approach…"}
          aria-label="Ask CUBE Brain"
          className="flex-1 rounded-full border border-[var(--border)] bg-white px-4 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--gold)]"
        />
        <button type="submit" disabled={busy || !input.trim()} className="btn btn-gold px-4 py-2.5 disabled:opacity-50" aria-label="Send">
          <Send size={16} />
        </button>
      </form>
    </div>
  );
}
