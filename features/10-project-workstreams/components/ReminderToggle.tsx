"use client";
// The member's own switch for the daily deadline email (#83). Hidden until
// reminders.sql has run. The emails' "turn these off" link lands here (#reminders).
import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";

export function ReminderToggle() {
  const [daily, setDaily] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/project-work/reminder-settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((v: { available?: boolean; daily?: boolean } | null) => { if (active && v?.available) setDaily(Boolean(v.daily)); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  if (daily === null) return null;

  async function change(next: boolean) {
    setSaving(true); setError("");
    const before = daily;
    setDaily(next);
    try {
      const r = await fetch("/api/project-work/reminder-settings", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ daily: next }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Could not save.");
    } catch (e) {
      setDaily(before); setError(e instanceof Error ? e.message : "Could not save.");
    } finally { setSaving(false); }
  }

  return (
    <div id="reminders" className="mt-4 flex flex-wrap items-center gap-3 scroll-mt-24 text-sm">
      <label className="inline-flex items-center gap-2">
        <input type="checkbox" checked={daily} disabled={saving} onChange={(e) => void change(e.target.checked)} />
        <BellRing size={14} className="text-[var(--brand)]" aria-hidden />
        Email me the day before my deadlines and when one is missed
      </label>
      {error && <span role="alert" className="text-red-700">{error}</span>}
    </div>
  );
}
