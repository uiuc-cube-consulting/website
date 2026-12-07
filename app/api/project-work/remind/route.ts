import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { sendEmail } from "@/lib/email/send";
import { wrapInShell } from "@/lib/email/strikes";
import { portalBaseUrl } from "@/lib/portal-url";
import { hasCronSecret } from "@/lib/cron-auth";
import { UUID, WorkError, boardHref, centralToday } from "@/features/10-project-workstreams/lib/model";
import { liveActor } from "@/features/10-project-workstreams/lib/store";
import { claimReminders, loadReminderData, releaseReminders, type Claim } from "@/features/10-project-workstreams/lib/reminders-store";
import { dailyEmail, digestEmail, pickDailyReminders, pickLeaderDigests } from "@/features/10-project-workstreams/lib/reminders";

// Project board deadline reminders (#83), run by Vercel Cron on weekday
// mornings (vercel.json), or by an exec by hand.
//
//   Every weekday: each assignee gets one email listing their deliverables due
//   by the next weekday or newly overdue. Members can turn this off.
//   Mondays: each PM/SC seat gets one digest per project (overdue, blocked 3+
//   days, unassigned).
//
// project_work_reminders is the ledger. Rows are claimed before sending and
// only the claimed ones go out, so a retry or a second run the same day sends
// nothing; a failed send gives its claims back so the next run retries.
// Without the ledger table nothing is sent (503).

export const dynamic = "force-dynamic";

async function run(req: NextRequest) {
  if (!(await isAuthorized(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const now = new Date();
    const today = centralToday(now);
    const data = await loadReminderData();
    const none = new Set<string>();
    const daily = pickDailyReminders({ today, items: data.items, projects: data.projects, optedOut: data.optedOut, sent: none });
    const digests = pickLeaderDigests({ today, now, items: data.items, projects: data.projects, leaders: data.leaders, sent: none });

    const claims: Claim[] = [
      ...daily.flatMap((d) => d.entries.map((e) => ({ key: e.key, member_id: d.memberId, project_id: e.item.project_id, kind: e.kind, sent_on: today }))),
      ...digests.map((d) => ({ key: d.key, member_id: d.memberId, project_id: d.projectId, kind: "digest" as const, sent_on: today })),
    ];
    const claimed = await claimReminders(claims);

    const base = portalBaseUrl(req.nextUrl.origin);
    const projectName = (id: string) => data.projects.find((p) => p.id === id)?.name ?? "Your project";
    const name = (id: string) => data.members.get(id)?.full_name ?? "CUBE member";
    let sentDaily = 0, sentDigests = 0, failures = 0;

    async function deliver(memberId: string, keys: string[], email: { subject: string; html: string; text: string }) {
      const to = data.members.get(memberId)?.email;
      try {
        if (!to) throw new Error("no email address on file");
        await sendEmail({ to, subject: email.subject, html: wrapInShell(email.subject, email.html), text: email.text });
        return true;
      } catch (e) {
        // One bad address must not stop everyone else's reminders.
        console.error(`Project reminder to member ${memberId} failed:`, e);
        failures++;
        await releaseReminders(keys);
        return false;
      }
    }

    for (const reminder of daily) {
      const entries = reminder.entries.filter((e) => claimed.has(e.key));
      if (!entries.length) continue;
      const email = dailyEmail({
        recipientName: data.members.get(reminder.memberId)?.full_name ?? null, entries, today, projectName,
        boardUrl: (id) => `${base}${boardHref(id)}`, settingsUrl: `${base}/portal/projects#reminders`,
      });
      if (await deliver(reminder.memberId, entries.map((e) => e.key), email)) sentDaily++;
    }
    for (const digest of digests) {
      if (!claimed.has(digest.key)) continue;
      const email = digestEmail({
        recipientName: data.members.get(digest.memberId)?.full_name ?? null, digest, today,
        projectName: projectName(digest.projectId), assigneeName: name, boardUrl: `${base}${boardHref(digest.projectId, false)}`,
      });
      if (await deliver(digest.memberId, [digest.key], email)) sentDigests++;
    }

    return NextResponse.json({ ok: true, today, daily: sentDaily, digests: sentDigests, failures: failures || undefined });
  } catch (e) {
    if (e instanceof WorkError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("Project reminders failed:", e);
    return NextResponse.json({ error: "Reminders could not run." }, { status: 503 });
  }
}

export const GET = run;
export const POST = run;

/** Vercel Cron's secret, or a current exec running it by hand. */
async function isAuthorized(req: NextRequest): Promise<boolean> {
  if (hasCronSecret(req.headers.get("authorization"))) return true;
  const session = await auth();
  const memberId = session?.user?.memberId;
  if (!memberId || !UUID.test(memberId)) return false;
  try {
    return (await liveActor(memberId))?.role === "exec";
  } catch {
    return false;
  }
}
