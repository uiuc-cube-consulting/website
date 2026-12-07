"use client";

// "My work": every open deliverable assigned to the signed-in member, across
// all their active projects, so they don't have to open each board and turn
// on My work. Data comes from GET /api/project-work/mine, already sorted
// (overdue first, then by deadline, then undated).

import { useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardList } from "lucide-react";
import { STATUS_LABEL, boardHref, overdue, type MyWorkItem } from "@/features/10-project-workstreams/lib/model";

type MineResponse = { available: boolean; today?: string; items: MyWorkItem[] };

const SHOWN = 6;

function dueLine(item: MyWorkItem, today: string): string {
  if (!item.due_on) return "No deadline";
  const label = new Date(`${item.due_on}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  if (item.due_on < today) return `Overdue · was due ${label}`;
  return item.due_on === today ? "Due today" : `Due ${label}`;
}

/** Exec usually hold no seats, so for them the card only appears when something is assigned. */
export function MyWorkCard({ hideWhenEmpty = false }: { hideWhenEmpty?: boolean }) {
  const [data, setData] = useState<MineResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/project-work/mine", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((value: MineResponse | null) => { if (active) setData(value); })
      .catch(() => { if (active) setData(null); });
    return () => { active = false; };
  }, []);

  // Still loading, failed, or feature 10 not set up: show nothing.
  if (!data?.available || !data.today) return null;
  if (hideWhenEmpty && data.items.length === 0) return null;
  const today = data.today;
  const shown = data.items.slice(0, SHOWN);
  const more = data.items.length - shown.length;

  return (
    <section aria-labelledby="my-work-heading" className="mt-8 rounded-2xl border border-[var(--border)] bg-white p-6 md:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid place-items-center w-10 h-10 rounded-xl bg-[var(--bg-cream)] text-[var(--gold-deep)]"><ClipboardList size={18} /></span>
          <div>
            <p className="eyebrow">My work</p>
            <h2 id="my-work-heading" className="font-display font-bold text-[var(--bg-dark)]">
              {data.items.length === 0 ? "Nothing assigned to you right now." : `${data.items.length} open ${data.items.length === 1 ? "deliverable" : "deliverables"}`}
            </h2>
          </div>
        </div>
        <Link href="/portal/projects" className="text-sm font-semibold text-[var(--brand)]">Project boards →</Link>
      </div>
      {shown.length > 0 && (
        <ul className="mt-5 divide-y divide-[var(--border)]">
          {shown.map((item) => {
            const late = overdue(item, today);
            return (
              <li key={item.id}>
                <Link href={boardHref(item.project_id)} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 hover:bg-[var(--bg-cream)]/60 -mx-2 px-2 rounded-lg">
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--bg-dark)] break-words">{item.title}</p>
                    <p className="text-xs text-[var(--muted)]">{item.project_name}{item.workstream ? ` · ${item.workstream}` : ""} · {STATUS_LABEL[item.status]}</p>
                  </div>
                  <p className={`shrink-0 text-xs ${late ? "font-semibold text-red-700" : "text-[var(--muted)]"}`}>{dueLine(item, today)}</p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {more > 0 && <p className="mt-3 text-xs text-[var(--muted)]">and {more} more on your project boards.</p>}
    </section>
  );
}
