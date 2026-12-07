"use client";
// Placement board (#87): exec draft teams from preferences, see how the draft
// lands against people's choices, then publish it as real project seats.
// The draft lives in matching_placements; nothing touches projects or
// project_members until Publish. All rules are rechecked in matching_place.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, GripVertical, Save, Sparkles, Undo2, Upload } from "lucide-react";
import type { Cycle, Member, Preference, Project } from "../lib/model";
import {
  SEATS, SEAT_LABEL, SUGGEST_EXPLANATION, choiceRank, suggest, summarize,
  type Placement, type PlacementBoardData, type Seat,
} from "../lib/placement";

const button = "inline-flex items-center justify-center gap-2 rounded-full border border-[var(--border)] px-4 py-2 text-sm font-semibold hover:bg-[var(--bg-cream)] disabled:opacity-40 disabled:cursor-not-allowed";
const input = "mt-1 w-full rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-sm";
const UNPLACED = "";
const CHOICE = { 1: "1st choice", 2: "2nd choice", 3: "3rd choice" } as const;
const key = (list: Placement[]) => JSON.stringify([...list].sort((a, b) => a.member_id.localeCompare(b.member_id)));

/** The next Monday on or after today, as YYYY-MM-DD. */
function nextMonday(): string {
  const d = new Date();
  d.setUTCHours(12, 0, 0, 0);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function PlacementBoard({ cycle, projects, preferences, endpoint = "/api/project-matching/placements" }: {
  cycle: Cycle; projects: Project[]; preferences: Preference[]; endpoint?: string;
}) {
  const [data, setData] = useState<(PlacementBoardData & { available: true }) | { available: false } | null>(null);
  const [draft, setDraft] = useState<Placement[]>([]);
  const [saved, setSaved] = useState("[]");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [cohort, setCohort] = useState("");
  const [startsOn, setStartsOn] = useState(nextMonday);
  const [allowOver, setAllowOver] = useState(false);

  async function load() {
    const res = await fetch(`${endpoint}?cycle=${cycle.id}`, { cache: "no-store" });
    const value = await res.json();
    if (!res.ok) throw new Error(value.error ?? "Could not load placements.");
    setData(value);
    if (value.available) { setDraft(value.placements); setSaved(key(value.placements)); }
  }
  useEffect(() => {
    let active = true;
    fetch(`${endpoint}?cycle=${cycle.id}`, { cache: "no-store" })
      .then(async (res) => { const v = await res.json(); if (!res.ok) throw new Error(v.error ?? "Could not load placements."); return v; })
      .then((v) => { if (!active) return; setData(v); if (v.available) { setDraft(v.placements); setSaved(key(v.placements)); } })
      .catch((e) => { if (active) setError(e instanceof Error ? e.message : "Could not load placements."); });
    return () => { active = false; };
  }, [endpoint, cycle.id]);

  const prefOf = useMemo(() => new Map(preferences.map((p) => [p.member_id, p])), [preferences]);
  // Everyone non-exec, plus exec who ranked projects or are already placed.
  const people: Member[] = useMemo(() => !data?.available ? [] : data.members.filter((m) =>
    m.role !== "exec" || prefOf.has(m.id) || draft.some((p) => p.member_id === m.id)), [data, prefOf, draft]);
  if (!data) return <p role={error ? "alert" : "status"} className="text-sm text-[var(--muted)]">{error || "Loading placements…"}</p>;
  if (!data.available) return <p className="rounded-xl border border-[var(--border)] bg-[var(--bg-cream)] p-4 text-sm">Run <code>features/08-member-matching/db/placements.sql</code> in Supabase to turn on the placement board.</p>;

  const published = data.publication;
  const dirty = key(draft) !== saved;
  const summary = summarize({ memberIds: people.map((m) => m.id), placements: draft, preferences, projects });
  const placementOf = (memberId: string) => draft.find((p) => p.member_id === memberId);
  const name = (m: Member) => m.full_name || m.email;

  function move(memberId: string, projectId: string) {
    setStatus("");
    setDraft((d) => {
      const rest = d.filter((p) => p.member_id !== memberId);
      if (projectId === UNPLACED) return rest;
      return [...rest, { member_id: memberId, project_id: projectId, seat: d.find((p) => p.member_id === memberId)?.seat ?? "consultant" }];
    });
  }
  function setSeat(memberId: string, seat: Seat) {
    setDraft((d) => d.map((p) => (p.member_id === memberId ? { ...p, seat } : p)));
  }
  async function post(body: unknown) {
    const res = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const value = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(value.error ?? "Could not save.");
  }
  async function run(work: () => Promise<void>, done: string) {
    setBusy(true); setError(""); setStatus("");
    try { await work(); setStatus(done); } catch (e) { setError(e instanceof Error ? e.message : "Please try again."); } finally { setBusy(false); }
  }
  const save = () => run(async () => { await post({ action: "save_draft", cycle_id: cycle.id, placements: draft }); setSaved(key(draft)); }, "Draft saved. Only exec can see it.");
  const publish = () => {
    if (!window.confirm(`Publish ${draft.length} seats to cohort ${cohort}? This creates the project teams in the accountability tracker and project boards, and can't be undone here.`)) return;
    void run(async () => { await post({ action: "publish", cycle_id: cycle.id, cohort, starts_on: startsOn, allow_over_capacity: allowOver }); await load(); }, "Published. The teams are live.");
  };

  const columns: { id: string; title: string; capacity?: number }[] = [
    { id: UNPLACED, title: "Unplaced" },
    ...projects.map((p) => ({ id: p.id, title: p.title, capacity: p.capacity })),
  ];
  const membersIn = (col: string) => people
    .filter((m) => (placementOf(m.id)?.project_id ?? UNPLACED) === col)
    .sort((a, b) => SEATS.indexOf(placementOf(a.id)?.seat ?? "consultant") - SEATS.indexOf(placementOf(b.id)?.seat ?? "consultant") || name(a).localeCompare(name(b)));

  return <div className="space-y-5">
    <div><p className="eyebrow">Exec / Placements</p><h2 className="mt-2 text-2xl">Draft the teams, then publish them.</h2>
      <p className="mt-2 max-w-3xl text-sm text-[var(--muted)]">Drag people between columns, or use each card&rsquo;s menu. The draft is saved for exec only. Nothing reaches the accountability tracker or project boards until you publish.</p></div>

    {published && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900"><CheckCircle2 size={16} />
      Published {new Date(published.published_at).toLocaleDateString()} as cohort <strong>{published.cohort}</strong>, {published.seats} seats, Week 1 starting {published.starts_on}. The board is read-only now.
      <Link className="font-semibold underline" href="/portal/accountability">Accountability</Link><Link className="font-semibold underline" href="/portal/projects">Project boards</Link></div>}

    <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6 text-sm" aria-label="Draft summary">
      {[
        ["1st choice", `${summary.percent[1]}%`], ["2nd choice", `${summary.percent[2]}%`], ["3rd choice", `${summary.percent[3]}%`],
        ["Not ranked", `${summary.byChoice.unranked}`], ["Unplaced", `${summary.unplaced} of ${summary.members}`],
        ["Teams off size", `${summary.under.length} under · ${summary.over.length} over`],
      ].map(([label, value]) => <div key={label} className="rounded-xl border border-[var(--border)] bg-white p-3"><p className="text-xs text-[var(--muted)]">{label}</p><p className={`mt-1 font-bold ${label === "Teams off size" && summary.over.length ? "text-red-700" : ""}`}>{value}</p></div>)}
    </div>
    <p className="text-xs text-[var(--muted)]">Percentages are of the {summary.placed} people placed.</p>

    {!published && <div className="flex flex-wrap items-center gap-3">
      <button className={button} disabled={busy} onClick={() => { setDraft(suggest({ members: people, preferences, projects, placements: draft })); setStatus("Suggestion applied to the draft. Review it, then save."); }}><Sparkles size={14} />Suggest</button>
      <button className={button} disabled={busy || !dirty} onClick={() => void save()}><Save size={14} />{dirty ? "Save draft" : "Draft saved"}</button>
      <button className={button} disabled={busy || !dirty} onClick={() => { setDraft(JSON.parse(saved)); setStatus("Back to the saved draft."); }}><Undo2 size={14} />Undo changes</button>
      <details className="text-xs text-[var(--muted)]"><summary className="cursor-pointer font-semibold">How Suggest works</summary><p className="mt-2 max-w-2xl">{SUGGEST_EXPLANATION}</p></details>
    </div>}
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {status && <p role="status" className="text-sm text-[var(--brand)]">{status}</p>}

    <div className="flex gap-3 overflow-x-auto pb-3">
      {columns.map((col) => {
        const list = membersIn(col.id);
        const off = col.capacity === undefined ? "" : list.length > col.capacity ? "over" : list.length < col.capacity ? "under" : "";
        return <section key={col.id || "unplaced"} aria-label={col.title}
          onDragOver={(e) => { if (!dragging || published) return; e.preventDefault(); if (over !== col.id) setOver(col.id); }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
          onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData("text/plain") || dragging; setOver(null); setDragging(null); if (id) move(id, col.id); }}
          className={`w-64 shrink-0 rounded-2xl p-3 ${over === col.id ? "bg-[var(--gold)]/20 ring-2 ring-[var(--gold)]" : "bg-[var(--bg-cream)]/70"}`}>
          <h3 className="flex items-start justify-between gap-2 px-1 py-1 text-sm">
            <span className="break-words">{col.title}</span>
            <span className={`shrink-0 rounded-full bg-white px-2 py-0.5 text-xs ${off === "over" ? "font-bold text-red-700" : off === "under" ? "text-amber-700" : ""}`}>{list.length}{col.capacity !== undefined && ` / ${col.capacity}`}</span>
          </h3>
          <ul className="mt-2 space-y-2">{list.map((m) => {
            const place = placementOf(m.id);
            const pref = prefOf.get(m.id);
            const rank = col.id ? choiceRank(pref, col.id) : null;
            return <li key={m.id} draggable={!published}
              onDragStart={(e) => { e.dataTransfer.setData("text/plain", m.id); e.dataTransfer.effectAllowed = "move"; setDragging(m.id); }}
              onDragEnd={() => { setDragging(null); setOver(null); }}
              className={`rounded-xl border border-[var(--border)] bg-white p-3 text-sm ${published ? "" : "cursor-grab"} ${dragging === m.id ? "opacity-50" : ""}`}>
              <p className="flex items-center justify-between gap-2 font-semibold"><span className="break-words">{name(m)}</span>{!published && <GripVertical size={13} aria-hidden className="shrink-0 text-[var(--muted)]" />}</p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {col.id ? (rank ? <span className={rank === 1 ? "text-green-700" : ""}>{CHOICE[rank]}</span> : <span className="text-amber-700">Not ranked</span>) : pref ? `Ranked ${pref.ranked_project_ids.length}` : "No preferences"}
                {pref && ` · ${pref.hours_per_week} hrs/wk`}
              </p>
              {!published && <div className="mt-2 grid grid-cols-2 gap-2">
                <label className="text-[11px] text-[var(--muted)]">Team<select aria-label={`Team for ${name(m)}`} className={input} value={place?.project_id ?? UNPLACED} onChange={(e) => move(m.id, e.target.value)}>
                  <option value={UNPLACED}>Unplaced</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.title}{choiceRank(pref, p.id) ? ` (${choiceRank(pref, p.id)})` : ""}</option>)}
                </select></label>
                {place && <label className="text-[11px] text-[var(--muted)]">Seat<select aria-label={`Seat for ${name(m)}`} className={input} value={place.seat} onChange={(e) => setSeat(m.id, e.target.value as Seat)}>
                  {SEATS.map((s) => <option key={s} value={s}>{SEAT_LABEL[s]}</option>)}
                </select></label>}
              </div>}
              {published && place && <p className="mt-1 text-xs font-semibold">{SEAT_LABEL[place.seat]}</p>}
            </li>;
          })}</ul>
          {!list.length && <p className="px-1 py-3 text-xs text-[var(--muted)]">{col.id ? "Nobody yet." : "Everyone is placed."}</p>}
        </section>;
      })}
    </div>

    {!published && <div className="rounded-2xl border border-[var(--border)] bg-white p-5">
      <h3 className="flex items-center gap-2 text-lg"><Upload size={16} />Publish as project teams</h3>
      <p className="mt-1 text-sm text-[var(--muted)]">Creates any missing projects for the cohort and seats everyone in one step. If anyone already holds a seat in that cohort, nothing is published.</p>
      {cycle.status !== "closed" ? <p className="mt-3 text-sm text-amber-800">Close preferences for this semester (Matching workspace tab) before publishing.</p> : <>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <label className="text-sm font-semibold">Cohort<input className={input} maxLength={20} placeholder="e.g. SP27" value={cohort} onChange={(e) => setCohort(e.target.value)} /></label>
          <label className="text-sm font-semibold">Week 1 starts (a Monday)<input type="date" className={input} value={startsOn} onChange={(e) => setStartsOn(e.target.value)} /></label>
        </div>
        {summary.over.length > 0 && <label className="mt-4 flex items-start gap-2 text-sm text-red-800"><input type="checkbox" className="mt-1" checked={allowOver} onChange={(e) => setAllowOver(e.target.checked)} />
          <span><AlertTriangle size={14} className="mr-1 inline" />{summary.over.length === 1 ? "A team is" : `${summary.over.length} teams are`} over planned size ({summary.over.map((id) => projects.find((p) => p.id === id)?.title).join(", ")}). Publish anyway.</span></label>}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button className="btn btn-gold" disabled={busy || dirty || !draft.length || !cohort.trim() || (summary.over.length > 0 && !allowOver)} onClick={publish}>Publish {draft.length} seats</button>
          {dirty && <span className="text-xs text-[var(--muted)]">Save the draft first.</span>}
        </div>
      </>}
    </div>}
  </div>;
}
