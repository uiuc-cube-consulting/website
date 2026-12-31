"use client";

import { useState } from "react";
import {
  AI_FLAG_THRESHOLD,
  aiPercent,
  describeAiCheck,
  isAiFlagged,
  isResponseFlagged,
  type AiCheck,
} from "../lib/ai-check";

// The AI flag. It looks the same on every screen and for every application,
// because the rule behind it is the same everywhere (lib/ai-check.ts).
//
// Its colour is violet, not red, so it can never be mistaken for a member's red
// flag. A red flag is a person's observation. This is a detector's estimate,
// and it is wrong often enough that the two must not blur together.

const CAVEAT =
  "Detector estimate, not proof: AI detectors produce false positives, especially on plain or formulaic writing and non-native English. Read the responses before acting on it.";

/** Compact pill for lists. Renders nothing unless the application is flagged. */
export function AiBadge({ check, className = "" }: { check?: AiCheck | null; className?: string }) {
  if (!check || !isAiFlagged(check)) return null;
  const label = `${describeAiCheck(check)}. ${CAVEAT}`;
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`inline-flex shrink-0 items-center rounded-full bg-violet-100 px-1.5 py-[1px] text-[10px] font-bold uppercase leading-4 tracking-wide text-violet-800 ${className}`}
    >
      AI {aiPercent(check.ai_score!)}%
    </span>
  );
}

/** Small chip beside one response's heading, when THAT response is over the line. */
export function AiResponseChip({ check, responseKey }: { check?: AiCheck | null; responseKey: string }) {
  const s = check?.responses.find((r) => r.key === responseKey);
  if (!s) return null;
  const over = isResponseFlagged(s);
  return (
    <span
      title={`${aiPercent(s.ai)}% likely AI-written (${s.words} words). ${CAVEAT}`}
      className={`ml-1.5 rounded-full px-1.5 py-[1px] text-[10px] font-semibold normal-case tracking-normal ${
        over ? "bg-violet-100 text-violet-800" : "bg-[var(--bg-cream)] text-[var(--muted)]"
      }`}
    >
      AI {aiPercent(s.ai)}%
    </span>
  );
}

/**
 * The check's result on a candidate's profile: the verdict, which responses
 * drove it, and (for exec) a re-run.
 */
export function AiCheckPanel({
  applicantId,
  check,
  canManage,
  onChanged,
}: {
  applicantId: string;
  check?: AiCheck | null;
  canManage: boolean;
  onChanged: () => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function rerun() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch("/api/recruitment/ai-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicantId }),
      });
      const j = await r.json().catch(() => ({}));
      if (j.ok) await onChanged();
      else setMsg(j.error || j.message || "Could not run the check.");
    } finally {
      setBusy(false);
    }
  }

  const flagged = isAiFlagged(check);
  let summary: string;
  if (!check) summary = "Not checked yet. New applications are checked automatically.";
  else if (check.status === "no_text") summary = "No response long enough to check.";
  else if (check.ai_score == null) summary = `Check failed${check.error ? `: ${check.error}` : "."}`;
  else
    summary = `${aiPercent(check.ai_score)}% likely AI-written (highest of ${check.responses.length} response${check.responses.length === 1 ? "" : "s"}).${
      check.status === "error" ? " Some responses could not be scored; the sweep will retry." : ""
    }`;

  return (
    <div
      className={`rounded-xl border px-3 py-2.5 ${flagged ? "border-violet-200 bg-violet-50/70" : "border-[var(--border)] bg-white"}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className="eyebrow">AI check</p>
        {flagged && (
          <span className="rounded-full bg-violet-600 px-2 py-[1px] text-[10px] font-bold uppercase tracking-wide text-white">
            Flagged · {aiPercent(AI_FLAG_THRESHOLD)}%+
          </span>
        )}
        {canManage && (
          <button
            onClick={() => void rerun()}
            disabled={busy}
            className="ml-auto text-xs text-[var(--muted)] underline hover:text-[var(--bg-dark)] disabled:opacity-50"
          >
            {busy ? "Checking…" : check ? "Re-run" : "Run now"}
          </button>
        )}
      </div>
      <p className="mt-1 text-sm text-[var(--bg-dark)]">{summary}</p>
      {check && check.responses.length > 0 && (
        <ul className="mt-1.5 space-y-0.5">
          {check.responses.map((s) => (
            <li key={s.key} className="flex items-baseline gap-2 text-xs">
              <span
                className={`w-10 shrink-0 text-right font-semibold tabular-nums ${isResponseFlagged(s) ? "text-violet-800" : "text-[var(--muted)]"}`}
              >
                {aiPercent(s.ai)}%
              </span>
              <span className="truncate text-[var(--bg-dark)]" title={s.key}>{s.key}</span>
            </li>
          ))}
        </ul>
      )}
      {flagged && <p className="mt-2 text-[11px] leading-snug text-[var(--muted)]">{CAVEAT}</p>}
      {msg && <p className="mt-1 text-xs text-red-700">{msg}</p>}
    </div>
  );
}
