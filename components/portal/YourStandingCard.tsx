"use client";

// "Your standing": the signed-in member's own place on the points board, at the
// top of the portal home, so nobody has to search the leaderboard for their
// own name. Data comes from GET /api/points/me, ranked on the server with the
// same logic as the board.

import { useEffect, useState } from "react";
import Link from "next/link";
import { Clock, Trophy } from "lucide-react";
import type { Standing } from "@/lib/points";
import { POINT_CATEGORIES, type PointCategory } from "@/lib/point-catalog";

type Recent = { id: string; delta: number; reason: string; category: PointCategory | null; created_at: string };
type Pending = { id: string; event_label: string; category: PointCategory; points: number; created_at: string };

type MeResponse = {
  onBoard: boolean;
  ledgerMissing?: boolean;
  standing?: Standing;
  recent?: Recent[];
  pending?: Pending[];
  submissionsAvailable?: boolean;
};

function pts(n: number): string {
  return `${n} ${Math.abs(n) === 1 ? "point" : "points"}`;
}

function shortDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" });
}

/** One line on where you are relative to the person above. */
function gapLine(s: Standing): string {
  if (s.next) return `${pts(s.next.gap)} behind #${s.next.rank}`;
  if (s.points === 0) return "Everyone starts on zero. Your first event puts you on the board.";
  return s.tiedWith > 0 ? "Tied for the top spot" : "You're at the top of the board";
}

export function YourStandingCard() {
  const [data, setData] = useState<MeResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch("/api/points/me", { cache: "no-store" });
        if (!r.ok) throw new Error(String(r.status));
        setData(await r.json());
      } catch {
        setFailed(true);
      }
    })();
  }, []);

  // Not on the board, or the ledger isn't set up: the points section below says why.
  if (failed || (data && (!data.onBoard || data.ledgerMissing || !data.standing))) return null;

  if (!data) {
    return (
      <div className="mt-8 h-40 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--bg-cream)]/40" aria-hidden />
    );
  }

  const s = data.standing!;
  const recent = data.recent ?? [];
  const pending = data.pending ?? [];

  return (
    <section
      aria-labelledby="your-standing"
      className="mt-8 rounded-2xl border border-[var(--border)] bg-white p-6 md:p-7"
    >
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p id="your-standing" className="eyebrow flex items-center gap-2">
            <Trophy size={14} aria-hidden /> Your standing
          </p>
          <div className="mt-3 flex items-baseline gap-4">
            <p className="font-display text-5xl font-extrabold text-[var(--bg-dark)]">{s.points}</p>
            <div>
              <p className="font-display text-lg font-bold text-[var(--bg-dark)]">
                {s.tiedWith > 0 ? "Tied for " : ""}#{s.rank}{" "}
                <span className="text-sm font-medium text-[var(--muted)]">of {s.boardSize}</span>
              </p>
              <p className="text-sm text-[var(--muted)]">{gapLine(s)}</p>
            </div>
          </div>
          <dl className="mt-4 flex flex-wrap gap-2">
            {POINT_CATEGORIES.map((c) => (
              <div key={c.key} className="rounded-full border border-[var(--border)] bg-[var(--bg-cream)]/40 px-3 py-1 text-xs">
                <dt className="inline text-[var(--muted)]">{c.label} </dt>
                <dd className="inline font-semibold text-[var(--bg-dark)]">{s.categories[c.key]}</dd>
              </div>
            ))}
            {s.uncategorized !== 0 && (
              <div className="rounded-full border border-[var(--border)] px-3 py-1 text-xs">
                <dt className="inline text-[var(--muted)]">Earlier </dt>
                <dd className="inline font-semibold text-[var(--bg-dark)]">{s.uncategorized}</dd>
              </div>
            )}
          </dl>
        </div>

        <div className="grid flex-1 gap-5 sm:grid-cols-2 lg:max-w-xl">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Recent points</p>
            {recent.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--muted)]">No points yet.</p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {recent.map((e) => (
                  <li key={e.id} className="flex items-baseline gap-2 text-sm">
                    <span className={`w-9 shrink-0 text-right font-semibold ${e.delta < 0 ? "text-red-700" : "text-[var(--gold-deep)]"}`}>
                      {e.delta > 0 ? `+${e.delta}` : e.delta}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[var(--bg-dark)]" title={e.reason}>{e.reason}</span>
                    <span className="shrink-0 text-xs text-[var(--muted)]">{shortDate(e.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {data.submissionsAvailable && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Waiting for review</p>
              {pending.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--muted)]">
                  Nothing pending. <Link href="#submit-points" className="font-semibold text-[var(--gold-deep)] hover:underline">Submit an event</Link>
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {pending.map((p) => (
                    <li key={p.id} className="flex items-baseline gap-2 text-sm">
                      <Clock size={12} className="shrink-0 text-[var(--muted)]" aria-hidden />
                      <span className="min-w-0 flex-1 truncate text-[var(--bg-dark)]">{p.event_label}</span>
                      <span className="shrink-0 text-xs text-[var(--muted)]">+{p.points}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
