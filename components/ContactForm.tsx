"use client";

import { useState } from "react";
import { Send, CheckCircle2 } from "lucide-react";
import { track } from "@/lib/analytics";
import { SITE } from "@/lib/content";
import { CONTACT_MESSAGE_LIMIT, CONTACT_NEEDS, CONTACT_SHORT_LIMIT, CONTACT_TIMELINES } from "@/features/02-pipeline-crm/lib/inbound";

type State = "idle" | "submitting" | "success" | "error";

export function ContactForm() {
  const [state, setState] = useState<State>("idle");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState("submitting");
    setError(null);
    const form = e.currentTarget;
    const data = new FormData(form);
    const body = {
      firstName: data.get("firstName"), lastName: data.get("lastName"), email: data.get("email"),
      organization: data.get("organization"), timeline: data.get("timeline"), message: data.get("message"),
      needs: data.getAll("needs"),
      company_website: data.get("company_website"), // honeypot: real visitors leave it empty
    };
    try {
      const r = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(result.error ?? `Submission failed (${r.status}).`);
      setState("success");
      form.reset();
      track("contact_submit");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setState("error");
    }
  }

  if (state === "success") {
    return (
      <div className="rounded-2xl border border-[var(--border)] bg-white p-8 md:p-10 text-center">
        <CheckCircle2 className="mx-auto text-[var(--brand-gold)]" size={36} />
        <h3 className="mt-4 text-xl font-semibold text-[var(--brand-navy)]">Thanks for submitting!</h3>
        <p className="mt-2 text-sm text-[var(--muted)]">
          We&apos;ll be in touch shortly. In the meantime, feel free to drop us a line at{" "}
          <a className="underline" href={`mailto:${SITE.email}`}>{SITE.email}</a>.
        </p>
        <button
          type="button"
          className="mt-6 btn btn-primary"
          onClick={() => setState("idle")}
        >
          Send another message
        </button>
      </div>
    );
  }

  const inputCls =
    "w-full rounded-lg border border-[var(--border)] bg-white px-4 py-3 text-sm focus:border-[var(--brand-navy)] focus:outline-2 focus:outline-[var(--brand-gold)] focus:outline-offset-2 transition-colors";

  return (
    <form onSubmit={onSubmit} className="rounded-2xl border border-[var(--border)] bg-white p-6 md:p-8 space-y-5">
      {/* Honeypot (same as the apply form): hidden from people, filled by bots. */}
      <label className="sr-only" aria-hidden="true">
        Company website
        <input name="company_website" tabIndex={-1} autoComplete="off" />
      </label>
      <div className="grid sm:grid-cols-2 gap-5">
        <div>
          <label htmlFor="firstName" className="block text-sm font-medium text-[var(--brand-navy)] mb-1.5">
            First name
          </label>
          <input id="firstName" name="firstName" required maxLength={CONTACT_SHORT_LIMIT} className={inputCls} autoComplete="given-name" />
        </div>
        <div>
          <label htmlFor="lastName" className="block text-sm font-medium text-[var(--brand-navy)] mb-1.5">
            Last name
          </label>
          <input id="lastName" name="lastName" required maxLength={CONTACT_SHORT_LIMIT} className={inputCls} autoComplete="family-name" />
        </div>
      </div>
      <div>
        <label htmlFor="email" className="block text-sm font-medium text-[var(--brand-navy)] mb-1.5">
          Email
        </label>
        <input id="email" name="email" type="email" required maxLength={CONTACT_SHORT_LIMIT} className={inputCls} autoComplete="email" />
      </div>
      <div>
        <label htmlFor="organization" className="block text-sm font-medium text-[var(--brand-navy)] mb-1.5">
          Organization <span className="font-normal text-[var(--muted)]">(optional)</span>
        </label>
        <input id="organization" name="organization" maxLength={CONTACT_SHORT_LIMIT} className={inputCls} autoComplete="organization" />
      </div>
      <fieldset>
        <legend className="block text-sm font-medium text-[var(--brand-navy)] mb-1.5">
          What do you need? <span className="font-normal text-[var(--muted)]">(optional)</span>
        </legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {CONTACT_NEEDS.map((need) => (
            <label key={need} className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" name="needs" value={need} /> {need}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="timeline" className="block text-sm font-medium text-[var(--brand-navy)] mb-1.5">
          Timeline <span className="font-normal text-[var(--muted)]">(optional)</span>
        </label>
        <select id="timeline" name="timeline" defaultValue="" className={inputCls}>
          <option value="">Not sure yet</option>
          {CONTACT_TIMELINES.map((t) => (<option key={t} value={t}>{t}</option>))}
        </select>
      </div>
      <div>
        <label htmlFor="message" className="block text-sm font-medium text-[var(--brand-navy)] mb-1.5">
          Message
        </label>
        <textarea id="message" name="message" required maxLength={CONTACT_MESSAGE_LIMIT} rows={5} className={inputCls + " resize-y"} />
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error} You can also email us at{" "}
          <a className="underline" href={`mailto:${SITE.email}`}>{SITE.email}</a>.
        </p>
      )}

      <button
        type="submit"
        disabled={state === "submitting"}
        className="btn btn-primary w-full sm:w-auto disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {state === "submitting" ? "Sending…" : (<>Send <Send size={16} /></>)}
      </button>
    </form>
  );
}
