// Limits for the member picker (components/portal/MemberSearch.tsx) and the
// route behind it (app/api/members/search). Shared so the picker never asks
// the server for a query the server will refuse.

/** Shorter queries match too much of the roster to be useful. */
export const MIN_QUERY_LENGTH = 2;
/** No member's name is this long; anything longer is not a name search. */
export const MAX_QUERY_LENGTH = 80;

export function isSearchableQuery(q: string): boolean {
  const t = q.trim();
  return t.length >= MIN_QUERY_LENGTH && t.length <= MAX_QUERY_LENGTH;
}
