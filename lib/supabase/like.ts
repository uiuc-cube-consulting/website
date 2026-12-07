/**
 * Escape the LIKE metacharacters before user input is used in an `ilike` pattern.
 *
 * `%` matches any run of characters and `_` matches any single character, so an
 * unescaped value is a pattern, not a string:
 * - a member search for `%` matches every member;
 * - a lookup for `first_last@illinois.edu` also matches `firstXlast@illinois.edu`,
 *   silently attaching one person's record to another.
 * The escape character itself has the same problem. Postgres's default LIKE
 * escape is `\`, which is what PostgREST passes through.
 */
export function likeEscape(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}
