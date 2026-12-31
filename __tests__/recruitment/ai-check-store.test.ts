// runAiChecks against a fake Supabase and a fake GPTZero.

type Row = Record<string, unknown>;
const tables: { applicants: Row[]; applicant_ai_checks: Row[] } = { applicants: [], applicant_ai_checks: [] };
let aiTableMissing = false;

function query(table: keyof typeof tables) {
  let rows = () => tables[table];
  const q = {
    select: () => q,
    in: (col: string, vals: string[]) => {
      const prev = rows;
      rows = () => prev().filter((r) => vals.includes(String(r[col])));
      return q;
    },
    eq: (col: string, val: string) => {
      const prev = rows;
      rows = () => prev().filter((r) => r[col] === val);
      return q;
    },
    upsert: async (row: Row) => {
      if (aiTableMissing) return { error: { code: "42P01", message: "relation applicant_ai_checks does not exist" } };
      tables.applicant_ai_checks = tables.applicant_ai_checks.filter((r) => r.applicant_id !== row.applicant_id);
      tables.applicant_ai_checks.push(row);
      return { error: null };
    },
    then: (resolve: (v: unknown) => void) =>
      resolve(
        table === "applicant_ai_checks" && aiTableMissing
          ? { data: null, error: { code: "42P01", message: "relation applicant_ai_checks does not exist" } }
          : { data: rows(), error: null }
      ),
  };
  return q;
}

jest.mock("@/lib/supabase/server", () => ({
  createServerClient: () => ({ from: (t: keyof typeof tables) => query(t) }),
}));

import { runAiChecks, getAiChecks } from "@/features/03-recruitment-ats/lib/ai-check-store";

const essay = (seed: string) => Array.from({ length: 80 }, () => seed).join(" ");
const scoreFor: Record<string, number> = { human: 0.04, robot: 0.93, middling: 0.5 };

let fetchMock: jest.Mock;
beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://x.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "k";
  process.env.GPTZERO_API_KEY = "test-key";
  aiTableMissing = false;
  tables.applicants = [
    { id: "a1", cycle: "fa26", responses: { NetID: "a1", "Why CUBE?": essay("human"), Case: essay("robot") } },
    { id: "a2", cycle: "fa26", responses: { "Why CUBE?": essay("middling") } },
    { id: "a3", cycle: "fa26", responses: { NetID: "a3", GPA: "3.9" } },
    { id: "b1", cycle: "sp27", responses: { "Why CUBE?": essay("robot") } },
  ];
  tables.applicant_ai_checks = [];
  fetchMock = jest.fn(async (_url: string, init: RequestInit) => {
    const doc = JSON.parse(String(init.body)).document as string;
    const ai = scoreFor[doc.split(" ")[0]];
    return new Response(JSON.stringify({ version: "v", documents: [{ predicted_class: "x", class_probabilities: { ai, human: 1 - ai, mixed: 0 } }] }));
  });
  global.fetch = fetchMock as unknown as typeof fetch;
});

test("checks every written response in the cycle and flags at 70%", async () => {
  const r = await runAiChecks({ cycle: "fa26", budgetMs: 10_000 });
  expect(r).toMatchObject({ configured: true, checked: 3, flagged: 1, errors: 0, remaining: 0 });
  // Short answers never leave the server; only the essays do.
  expect(fetchMock).toHaveBeenCalledTimes(3);
  for (const [, init] of fetchMock.mock.calls) {
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("test-key");
    expect(Object.keys(JSON.parse(String(init.body)))).toEqual(["document"]);
  }
  const checks = await getAiChecks(["a1", "a2", "a3"]);
  expect(checks.get("a1")).toMatchObject({ status: "done", ai_score: 0.93 });
  expect(checks.get("a1")!.responses.map((s) => s.key)).toEqual(["Why CUBE?", "Case"]);
  expect(checks.get("a2")).toMatchObject({ status: "done", ai_score: 0.5 });
  expect(checks.get("a3")).toMatchObject({ status: "no_text", ai_score: null });
});

test("a second sweep re-checks nobody, so a cohort is never billed twice", async () => {
  await runAiChecks({ cycle: "fa26", budgetMs: 10_000 });
  fetchMock.mockClear();
  const r = await runAiChecks({ cycle: "fa26", budgetMs: 10_000 });
  expect(r.checked).toBe(0);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("force re-checks one application even though it has a result", async () => {
  await runAiChecks({ applicantIds: ["a2"], budgetMs: 10_000 });
  fetchMock.mockClear();
  const r = await runAiChecks({ applicantIds: ["a2"], budgetMs: 10_000, force: true });
  expect(r.checked).toBe(1);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("a rejected key stops the run without spending anyone's attempts", async () => {
  fetchMock.mockImplementation(async () => new Response("no", { status: 401 }));
  const r = await runAiChecks({ cycle: "fa26", budgetMs: 10_000 });
  expect(r.aborted).toMatch(/API key/);
  // Only a3, which has no essay and so never needed the detector, is recorded.
  // Nobody with an essay is marked as an error or loses an attempt.
  expect(tables.applicant_ai_checks.map((c) => [c.applicant_id, c.status])).toEqual([["a3", "no_text"]]);
  expect(r.errors).toBe(0);
});

test("a detector error is recorded as an error and keeps the scores it did get", async () => {
  fetchMock.mockImplementation(async (_u: string, init: RequestInit) => {
    const doc = JSON.parse(String(init.body)).document as string;
    if (doc.startsWith("human")) return new Response("boom", { status: 500 });
    return new Response(JSON.stringify({ documents: [{ class_probabilities: { ai: 0.93 } }] }));
  });
  const r = await runAiChecks({ applicantIds: ["a1"], budgetMs: 10_000 });
  expect(r).toMatchObject({ checked: 1, errors: 1, flagged: 1 });
  const row = (await getAiChecks(["a1"])).get("a1")!;
  expect(row).toMatchObject({ status: "error", ai_score: 0.93, attempts: 1 });
});

test("does nothing, and says so, without a key", async () => {
  delete process.env.GPTZERO_API_KEY;
  const r = await runAiChecks({ cycle: "fa26", budgetMs: 10_000 });
  expect(r).toMatchObject({ configured: false, checked: 0 });
  expect(fetchMock).not.toHaveBeenCalled();
});

test("before the migration has run, reads are empty and the run reports it", async () => {
  aiTableMissing = true;
  expect((await getAiChecks(["a1"])).size).toBe(0);
  const r = await runAiChecks({ cycle: "fa26", budgetMs: 10_000 });
  expect(r.tableMissing).toBe(true);
  expect(fetchMock).not.toHaveBeenCalled();
});
