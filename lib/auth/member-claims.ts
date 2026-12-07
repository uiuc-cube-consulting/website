// Keeps the role, member id, and cohort in a session token in step with the
// `members` table. Used by the `jwt` callback in auth.ts.
//
// The token is a signed cookie, so without this a promotion (or a removal)
// only took effect when the member signed out and back in. Re-reading the row
// on every request would put a Supabase query in front of every portal page,
// so the token remembers when it last checked and re-checks after
// ROLE_REFRESH_MS.

/**
 * How stale a token's role may get before the next request re-reads the
 * member row. A role change, or a removal from the roster, reaches the portal
 * within this long without anyone signing out.
 */
export const ROLE_REFRESH_MS = 5 * 60 * 1000;

/**
 * After a failed lookup, wait this long before trying again. The member keeps
 * their last known role meanwhile: a database blip must not sign everyone out,
 * and it shouldn't turn every request into a slow query either.
 */
export const ROLE_RETRY_AFTER_FAILURE_MS = 60 * 1000;

export type MemberRow = { id: string; role: string; cohort: string | null };

/** `row: null` with `failed: false` means the member is not on the roster. */
export type MemberLookupResult = { row: MemberRow | null; failed: boolean };

export type MemberLookup = (email: string) => Promise<MemberLookupResult>;

export type MemberToken = {
  email?: string | null;
  memberId?: unknown;
  role?: unknown;
  cohort?: unknown;
  roleCheckedAt?: unknown;
  [key: string]: unknown;
};

export function needsRefresh(token: MemberToken, now: number, trigger?: string): boolean {
  if (trigger === "signIn" || trigger === "update") return true;
  const checked = token.roleCheckedAt;
  if (typeof checked !== "number") return true;
  return now - checked >= ROLE_REFRESH_MS;
}

/**
 * Returns the token to keep, or `null` to end the session (the member was
 * removed from `members`). Auth.js clears the session cookie on `null`.
 */
export async function refreshMemberClaims<T extends MemberToken>(
  token: T,
  opts: { trigger?: string; lookup: MemberLookup; now?: number },
): Promise<T | null> {
  const now = opts.now ?? Date.now();
  const email = token.email?.toLowerCase();
  if (!email || !needsRefresh(token, now, opts.trigger)) return token;

  let result: MemberLookupResult;
  try {
    result = await opts.lookup(email);
  } catch {
    result = { row: null, failed: true };
  }

  if (result.failed) {
    // Keep the last known values. Schedule the retry by back-dating the check
    // so the next attempt comes after ROLE_RETRY_AFTER_FAILURE_MS, not on the
    // very next request.
    const retryAt = now - ROLE_REFRESH_MS + ROLE_RETRY_AFTER_FAILURE_MS;
    return { ...token, roleCheckedAt: retryAt };
  }

  if (!result.row) return null;

  return {
    ...token,
    memberId: result.row.id,
    role: result.row.role,
    cohort: result.row.cohort,
    roleCheckedAt: now,
  };
}
