"use client";
// A deliverable's discussion (#86): its success criteria, comments, and the
// history project_work_mutate recorded. Open to everyone on the project.
// Comments go through the same POST /api/project-work as every other change.
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { History, MessageSquare, Trash2, X } from "lucide-react";
import { COMMENT_LIMIT, describeEvent, timeAgo, type Board, type Discussion, type WorkItem } from "../lib/model";

const input = "mt-2 w-full rounded-xl border border-[var(--border)] bg-white px-3 py-2.5 text-sm focus:outline-2 focus:outline-[var(--brand)]";

export function TaskDiscussion({ board, task, endpoint, onClose, onChanged }: {
  board: Board; task: WorkItem; endpoint: string; onClose: () => void; onChanged: () => void;
}) {
  const [data, setData] = useState<Discussion | null>(null);
  const [error, setError] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const url = `${endpoint}?project=${board.project.id}&task=${task.id}`;

  const load = useCallback(async () => {
    const res = await fetch(url, { cache: "no-store" });
    const value = await res.json();
    if (!res.ok) throw new Error(value.error ?? "Could not load the discussion.");
    setData(value);
  }, [url]);

  useEffect(() => {
    let active = true;
    fetch(url, { cache: "no-store" })
      .then(async (res) => { const v = await res.json(); if (!res.ok) throw new Error(v.error ?? "Could not load the discussion."); return v; })
      .then((v) => { if (active) setData(v); })
      .catch((e) => { if (active) setError(e instanceof Error ? e.message : "Could not load the discussion."); });
    return () => { active = false; };
  }, [url]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [busy, onClose]);

  async function post(payload: unknown) {
    const res = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const value = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(value.error ?? "Could not save.");
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      await post({ action: "comment", project_id: board.project.id, task_id: task.id, body });
      setBody(""); await load(); onChanged();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not post."); } finally { setBusy(false); }
  }
  async function remove(commentId: string) {
    setBusy(true); setError("");
    try { await post({ action: "delete_comment", project_id: board.project.id, comment_id: commentId }); await load(); onChanged(); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not delete."); } finally { setBusy(false); }
  }

  const nameOf = (id: string) => board.members.find((m) => m.member_id === id)?.full_name;
  const canComment = board.project.active && !task.archived_at;
  const stream = board.workstreams.find((w) => w.id === task.workstream_id)?.title ?? "General";

  return <div className="fixed inset-0 z-[100] grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="discussion-heading">
    <div className="max-h-[90vh] w-full max-w-2xl space-y-5 overflow-y-auto rounded-2xl bg-white p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--brand)]">{stream}</p>
          <h2 id="discussion-heading" className="mt-1 break-words text-xl">{task.title}</h2>
        </div>
        <button type="button" aria-label="Close discussion" disabled={busy} onClick={onClose}><X size={18} /></button>
      </div>
      <p className="whitespace-pre-wrap break-words text-sm text-[var(--muted)]">{task.description || "No additional success criteria."}</p>

      <section aria-labelledby="comments-heading">
        <h3 id="comments-heading" className="flex items-center gap-2 text-sm font-semibold"><MessageSquare size={15} />Comments{data ? ` (${data.comments.length})` : ""}</h3>
        {!data && !error && <p role="status" className="mt-3 text-sm text-[var(--muted)]">Loading…</p>}
        {data && data.comments.length === 0 && <p className="mt-3 text-sm text-[var(--muted)]">No comments yet.</p>}
        <ul className="mt-3 space-y-3">
          {data?.comments.map((c) => <li key={c.id} className="rounded-xl bg-[var(--bg-cream)]/70 p-3 text-sm">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span><strong>{c.author_name}</strong>{c.author_id === board.member_id && " · You"} · <time dateTime={c.created_at} title={new Date(c.created_at).toLocaleString()}>{timeAgo(c.created_at)}</time></span>
              {board.project.active && (c.author_id === board.member_id || board.can_manage) &&
                <button type="button" disabled={busy} aria-label="Delete comment" className="text-[var(--muted)] hover:text-red-700" onClick={() => void remove(c.id)}><Trash2 size={13} /></button>}
            </div>
            <p className="mt-1.5 whitespace-pre-wrap break-words">{c.body}</p>
          </li>)}
        </ul>
        {canComment ? <form onSubmit={submit} className="mt-3">
          <label className="block text-sm font-semibold">Add a comment
            <textarea required maxLength={COMMENT_LIMIT} rows={3} className={input} value={body} onChange={(e) => setBody(e.target.value)} placeholder="e.g. Blocked on the client's data, asked them Tuesday." />
          </label>
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="text-xs text-[var(--muted)]">Everyone on this project can read comments.</span>
            <button disabled={busy || !body.trim()} className="btn btn-gold text-xs px-4 py-2">{busy ? "Posting…" : "Post comment"}</button>
          </div>
        </form> : <p className="mt-3 text-xs text-[var(--muted)]">{board.project.active ? "Restore this deliverable to comment on it." : "Archived project · read-only."}</p>}
        {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      </section>

      <section aria-labelledby="history-heading">
        <h3 id="history-heading" className="flex items-center gap-2 text-sm font-semibold"><History size={15} />History</h3>
        {data && data.events.length === 0 && <p className="mt-3 text-sm text-[var(--muted)]">No recorded changes. History starts from when it was turned on.</p>}
        <ol className="mt-3 space-y-2 border-l border-[var(--border)] pl-4">
          {data?.events.slice().reverse().map((e) => <li key={e.id} className="text-sm">
            <strong>{e.actor_name}</strong> {describeEvent(e, nameOf)} · <time className="text-xs text-[var(--muted)]" dateTime={e.created_at} title={new Date(e.created_at).toLocaleString()}>{timeAgo(e.created_at)}</time>
          </li>)}
        </ol>
      </section>
    </div>
  </div>;
}
