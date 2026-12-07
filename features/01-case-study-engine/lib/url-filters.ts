// The case-study library's view (search, practice areas, term, sort) as URL
// query parameters, so a reload keeps it and a link shares it. Pure and free of
// the dataset, so the page, the client component, the API route, and links
// from elsewhere (CUBE Brain sources) all agree on one encoding.
//
//   q     free-text search
//   area  practice area, repeatable
//   term  term label, e.g. "Spring 2024"
//   sort  "newest" (default) | "oldest" | "az"
//
// Defaults are left out of the URL, so the plain library is /portal/case-studies.

import type { SortKey } from "./case-studies";

export type LibraryFilters = {
  query: string;
  areas: string[];
  term: string; // termLabel, or "all"
  sort: SortKey;
};

export const DEFAULT_FILTERS: LibraryFilters = { query: "", areas: [], term: "all", sort: "newest" };

const SORT_KEYS: readonly SortKey[] = ["newest", "oldest", "az"];
/** Longer than any real search, short enough to keep URLs sane. */
const MAX_QUERY = 200;

export const CASE_STUDIES_PATH = "/portal/case-studies";

/** Next's `searchParams` (a record) or a URLSearchParams. */
export type ParamsLike = URLSearchParams | Record<string, string | string[] | undefined>;

function all(params: ParamsLike, key: string): string[] {
  if (params instanceof URLSearchParams) return params.getAll(key);
  const v = params[key];
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
}

export function parseFilters(params: ParamsLike): LibraryFilters {
  const query = (all(params, "q")[0] ?? "").slice(0, MAX_QUERY);
  const areas = [...new Set(all(params, "area").map((a) => a.trim()).filter(Boolean))];
  const term = all(params, "term")[0]?.trim() || "all";
  const rawSort = all(params, "sort")[0] as SortKey | undefined;
  const sort = rawSort && SORT_KEYS.includes(rawSort) ? rawSort : "newest";
  return { query, areas, term, sort };
}

/** The query string for a view, without the leading "?"; "" for the default view. */
export function filtersToQuery(f: Partial<LibraryFilters>): string {
  const p = new URLSearchParams();
  const q = f.query?.trim();
  if (q) p.set("q", q.slice(0, MAX_QUERY));
  for (const a of f.areas ?? []) if (a) p.append("area", a);
  if (f.term && f.term !== "all") p.set("term", f.term);
  if (f.sort && f.sort !== "newest") p.set("sort", f.sort);
  return p.toString();
}

/** A link to the library showing this view. */
export function caseStudiesHref(f: Partial<LibraryFilters>): string {
  const qs = filtersToQuery(f);
  return qs ? `${CASE_STUDIES_PATH}?${qs}` : CASE_STUDIES_PATH;
}
