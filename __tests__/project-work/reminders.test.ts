import {
  OVERDUE_WINDOW_DAYS, addDays, dailyEmail, digestEmail, isWeekday, nextWeekday,
  pickDailyReminders, pickLeaderDigests, reminderKey, type ReminderItem, type ReminderProject,
} from "@/features/10-project-workstreams/lib/reminders";

const MON = "2026-11-09", TUE = "2026-11-10", WED = "2026-11-11", FRI = "2026-11-13", SAT = "2026-11-14", NEXT_MON = "2026-11-16";
const A = "member-a", B = "member-b", P = "project-1", Q = "project-2";
const projects: ReminderProject[] = [{ id: P, name: "Alpha", active: true }, { id: Q, name: "Beta", active: true }];
const item = (over: Partial<ReminderItem>): ReminderItem => ({
  id: "i1", project_id: P, workstream_id: null, title: "Brief", assignee_id: A, due_on: WED,
  status: "todo", updated_at: "2026-11-01T00:00:00Z", archived_at: null, ...over,
});
const daily = (today: string, items: ReminderItem[], extra: { optedOut?: string[]; sent?: string[]; projects?: ReminderProject[] } = {}) =>
  pickDailyReminders({ today, items, projects: extra.projects ?? projects, optedOut: new Set(extra.optedOut), sent: new Set(extra.sent) });

describe("dates", () => {
  it("knows weekdays and the next one", () => {
    expect([MON, FRI].every(isWeekday)).toBe(true);
    expect(isWeekday(SAT)).toBe(false);
    expect(nextWeekday(TUE)).toBe(WED);
    expect(nextWeekday(FRI)).toBe(NEXT_MON);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("pickDailyReminders", () => {
  it("reminds about an item due tomorrow", () => {
    const out = daily(TUE, [item({})]);
    expect(out).toEqual([{ memberId: A, entries: [{ item: expect.objectContaining({ id: "i1" }), kind: "due_soon", key: reminderKey("due_soon", { id: "i1", due_on: WED }, A) }] }]);
  });
  it("doesn't remind about today's or later deadlines", () => {
    expect(daily(WED, [item({})])).toEqual([]); // due today: not tomorrow, not late
    expect(daily(MON, [item({})])).toEqual([]); // due in two days
  });
  it("sends nothing on weekends, and Friday covers the weekend and Monday", () => {
    expect(daily(SAT, [item({ due_on: "2026-11-15" })])).toEqual([]);
    const out = daily(FRI, [item({ id: "sat", due_on: SAT }), item({ id: "mon", due_on: NEXT_MON }), item({ id: "tue", due_on: "2026-11-17" })]);
    expect(out[0].entries.map((e) => e.item.id)).toEqual(["sat", "mon"]);
  });
  it("reminds once about a newly overdue item, not one that's long overdue", () => {
    expect(daily(WED, [item({ due_on: TUE })])[0].entries[0].kind).toBe("overdue");
    expect(daily(WED, [item({ due_on: addDays(WED, -OVERDUE_WINDOW_DAYS) })])).toHaveLength(1);
    expect(daily(WED, [item({ due_on: addDays(WED, -OVERDUE_WINDOW_DAYS - 1) })])).toEqual([]);
    // Monday still catches what went overdue over the weekend.
    expect(daily(NEXT_MON, [item({ due_on: FRI })])[0].entries[0].kind).toBe("overdue");
  });
  it("skips already-reminded, done, archived, unassigned and undated items", () => {
    const key = reminderKey("due_soon", { id: "i1", due_on: WED }, A);
    expect(daily(TUE, [item({})], { sent: [key] })).toEqual([]);
    expect(daily(TUE, [item({ status: "done" })])).toEqual([]);
    expect(daily(TUE, [item({ archived_at: "2026-11-05T00:00:00Z" })])).toEqual([]);
    expect(daily(TUE, [item({ assignee_id: null })])).toEqual([]);
    expect(daily(TUE, [item({ due_on: null })])).toEqual([]);
  });
  it("skips archived projects and members who opted out", () => {
    expect(daily(TUE, [item({})], { projects: [{ id: P, name: "Alpha", active: false }] })).toEqual([]);
    expect(daily(TUE, [item({})], { optedOut: [A] })).toEqual([]);
  });
  it("sends one reminder per person, overdue first, across projects", () => {
    const out = daily(TUE, [
      item({ id: "soon", due_on: WED }), item({ id: "late", due_on: MON, project_id: Q }), item({ id: "other", assignee_id: B }),
    ]);
    expect(out).toHaveLength(2);
    expect(out.find((r) => r.memberId === A)!.entries.map((e) => e.item.id)).toEqual(["late", "soon"]);
  });
  it("a moved deadline is a new reminder", () => {
    const old = reminderKey("due_soon", { id: "i1", due_on: TUE }, A);
    expect(daily(TUE, [item({})], { sent: [old] })).toHaveLength(1);
  });
});

describe("pickLeaderDigests", () => {
  const now = new Date("2026-11-09T14:00:00Z");
  const leaders = [{ project_id: P, member_id: B }];
  const digests = (today: string, items: ReminderItem[], sent: string[] = []) =>
    pickLeaderDigests({ today, now, items, projects, leaders, sent: new Set(sent) });

  it("runs on Mondays only", () => {
    expect(digests(TUE, [item({ due_on: "2026-11-01" })])).toEqual([]);
    expect(digests(MON, [item({ due_on: "2026-11-01" })])).toHaveLength(1);
  });
  it("lists overdue, long-blocked and unassigned items for that project only", () => {
    const [d] = digests(MON, [
      item({ id: "late", due_on: "2026-11-02" }),
      item({ id: "stuck", status: "blocked", due_on: null, updated_at: "2026-11-05T00:00:00Z" }),
      item({ id: "fresh-block", status: "blocked", due_on: null, updated_at: "2026-11-08T00:00:00Z" }),
      item({ id: "nobody", assignee_id: null, due_on: null }),
      item({ id: "other-project", project_id: Q, due_on: "2026-11-02" }),
      item({ id: "finished", status: "done", due_on: "2026-11-02" }),
    ]);
    expect(d.overdue.map((i) => i.id)).toEqual(["late"]);
    expect(d.blocked.map((i) => i.id)).toEqual(["stuck"]);
    expect(d.unassigned.map((i) => i.id)).toEqual(["nobody"]);
  });
  it("skips a project with nothing to report, archived projects, and digests already sent", () => {
    expect(digests(MON, [item({ due_on: "2026-12-01" })])).toEqual([]);
    expect(pickLeaderDigests({ today: MON, now, items: [item({ due_on: "2026-11-01" })], projects: [{ id: P, name: "Alpha", active: false }], leaders, sent: new Set() })).toEqual([]);
    expect(digests(MON, [item({ due_on: "2026-11-01" })], [reminderKey("digest", P, B, MON)])).toEqual([]);
  });
});

describe("emails", () => {
  it("has a plain-text part, escapes titles, and names only the recipient's projects", () => {
    const [r] = daily(TUE, [item({ title: "<script>x</script>" })]);
    const email = dailyEmail({
      recipientName: "Ada Lovelace", entries: r.entries, today: TUE,
      projectName: (id) => projects.find((p) => p.id === id)!.name, boardUrl: (id) => `https://cube.test/b/${id}`, settingsUrl: "https://cube.test/s",
    });
    expect(email.subject).toBe("A deliverable is due tomorrow");
    expect(email.text).toContain("Hi Ada,");
    expect(email.text).toContain("<script>x</script> (Alpha): due Wed, Nov 11");
    expect(email.text).not.toContain("Beta");
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("https://cube.test/s");
  });
  it("says 'by Monday' on a Friday", () => {
    const [r] = daily(FRI, [item({ due_on: NEXT_MON })]);
    expect(dailyEmail({ recipientName: null, entries: r.entries, today: FRI, projectName: () => "Alpha", boardUrl: () => "u", settingsUrl: "s" }).subject).toBe("A deliverable is due by Monday");
  });
  it("builds a leader digest with text and html", () => {
    const [d] = pickLeaderDigests({ today: MON, now: new Date("2026-11-09T14:00:00Z"), items: [item({ due_on: "2026-11-02" })], projects, leaders: [{ project_id: P, member_id: B }], sent: new Set() });
    const email = digestEmail({ recipientName: "Grace Hopper", digest: d, projectName: "Alpha", today: MON, assigneeName: () => "Ada Lovelace", boardUrl: "https://cube.test/b" });
    expect(email.subject).toBe("Alpha: weekly delivery check");
    expect(email.text).toContain("Overdue (1)");
    expect(email.text).toContain("- Brief: Ada Lovelace, was due Mon, Nov 2");
    expect(email.html).toContain("https://cube.test/b");
  });
});
