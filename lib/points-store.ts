// Server-only reads of the points ledger, shared by /api/points and
// /api/points/me. Never import from client code.

import type { createServerClient } from "@/lib/supabase/server";
import { semesterFor, semesterRange, type SemesterKey } from "@/lib/semester";

const LEDGER_COLUMNS = "id, member_id, delta, reason, category, created_at, awarder:awarded_by ( full_name )";
const PRE_CATEGORY_COLUMNS = "id, member_id, delta, reason, created_at, awarder:awarded_by ( full_name )";

// Postgres "undefined column" on a read, and PostgREST's schema-cache miss for a
// column named in an insert. Either means the code is ahead of
// db/point-categories.sql, which is run by hand.
export const UNDEFINED_COLUMN = "42703";
export const UNKNOWN_INSERT_COLUMN = "PGRST204";

/**
 * Read one semester of the ledger (the current one by default) with categories, or without them if the column isn't there
 * yet. Reading `category` from a table that lacks it fails the whole query, and
 * this query feeds the entire board, so a missing migration must cost the
 * breakdown, not the standings.
 */
export async function readLedger(
  supabase: ReturnType<typeof createServerClient>,
  semester: SemesterKey = semesterFor()
) {
  const { start, end } = semesterRange(semester);
  const read = (columns: string) =>
    supabase
      .from("point_entries")
      .select(columns)
      .gte("created_at", start)
      .lt("created_at", end)
      .order("created_at", { ascending: false });

  const withCategories = await read(LEDGER_COLUMNS);
  if (withCategories.error?.code !== UNDEFINED_COLUMN) {
    return { data: withCategories.data, error: withCategories.error, categoriesMissing: false };
  }
  const legacy = await read(PRE_CATEGORY_COLUMNS);
  return { data: legacy.data, error: legacy.error, categoriesMissing: true };
}

