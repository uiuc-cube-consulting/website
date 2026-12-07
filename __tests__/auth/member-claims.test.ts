import {
  refreshMemberClaims,
  ROLE_REFRESH_MS,
  ROLE_RETRY_AFTER_FAILURE_MS,
  type MemberLookup,
} from "@/lib/auth/member-claims";

const NOW = 1_800_000_000_000;

const base = {
  email: "Member@Illinois.edu",
  memberId: "m1",
  role: "member",
  cohort: "FA25",
};

function lookupReturning(result: Awaited<ReturnType<MemberLookup>>) {
  return jest.fn<ReturnType<MemberLookup>, [string]>(() => Promise.resolve(result));
}

describe("refreshMemberClaims", () => {
  it("does not query while the token is fresh", async () => {
    const lookup = lookupReturning({ row: null, failed: false });
    const token = { ...base, roleCheckedAt: NOW - ROLE_REFRESH_MS + 1000 };
    expect(await refreshMemberClaims(token, { lookup, now: NOW })).toBe(token);
    expect(lookup).not.toHaveBeenCalled();
  });

  it("re-reads a stale token and picks up the new role", async () => {
    const lookup = lookupReturning({
      row: { id: "m1", role: "senior_consultant", cohort: "FA25" },
      failed: false,
    });
    const token = { ...base, roleCheckedAt: NOW - ROLE_REFRESH_MS };
    const next = await refreshMemberClaims(token, { lookup, now: NOW });
    expect(lookup).toHaveBeenCalledWith("member@illinois.edu");
    expect(next).toMatchObject({ role: "senior_consultant", roleCheckedAt: NOW });
  });

  it("treats a token issued before this check existed as stale", async () => {
    const lookup = lookupReturning({ row: { id: "m1", role: "exec", cohort: null }, failed: false });
    const next = await refreshMemberClaims({ ...base }, { lookup, now: NOW });
    expect(next).toMatchObject({ role: "exec", cohort: null, roleCheckedAt: NOW });
  });

  it("always queries on sign-in and on update, even when fresh", async () => {
    for (const trigger of ["signIn", "update"]) {
      const lookup = lookupReturning({ row: { id: "m1", role: "exec", cohort: "FA25" }, failed: false });
      await refreshMemberClaims({ ...base, roleCheckedAt: NOW }, { trigger, lookup, now: NOW });
      expect(lookup).toHaveBeenCalledTimes(1);
    }
  });

  it("ends the session when the member row is gone", async () => {
    const lookup = lookupReturning({ row: null, failed: false });
    expect(await refreshMemberClaims({ ...base }, { lookup, now: NOW })).toBeNull();
  });

  it("keeps the old values when the query fails, and retries after a short wait", async () => {
    const lookup = lookupReturning({ row: null, failed: true });
    const next = await refreshMemberClaims({ ...base, roleCheckedAt: 0 }, { lookup, now: NOW });
    expect(next).toMatchObject({ memberId: "m1", role: "member", cohort: "FA25" });

    // Not retried on the very next request…
    const again = lookupReturning({ row: null, failed: true });
    await refreshMemberClaims(next!, { lookup: again, now: NOW + 1000 });
    expect(again).not.toHaveBeenCalled();
    // …but retried once the back-off has passed.
    await refreshMemberClaims(next!, { lookup: again, now: NOW + ROLE_RETRY_AFTER_FAILURE_MS });
    expect(again).toHaveBeenCalledTimes(1);
  });

  it("treats a thrown lookup as a failed query, not a removal", async () => {
    const lookup: MemberLookup = () => Promise.reject(new Error("network down"));
    const next = await refreshMemberClaims({ ...base }, { lookup, now: NOW });
    expect(next).toMatchObject({ role: "member" });
  });

  it("leaves a token without an email alone", async () => {
    const lookup = lookupReturning({ row: null, failed: false });
    const token = { email: null };
    expect(await refreshMemberClaims(token, { lookup, now: NOW })).toBe(token);
    expect(lookup).not.toHaveBeenCalled();
  });
});
