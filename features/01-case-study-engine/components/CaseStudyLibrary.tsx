"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CaseStudy, Facets, SortKey } from "@/features/01-case-study-engine/lib/case-studies";
import { filterCaseStudies } from "@/features/01-case-study-engine/lib/case-studies";
import {
  DEFAULT_FILTERS,
  filtersToQuery,
  type LibraryFilters,
} from "@/features/01-case-study-engine/lib/url-filters";
import { CaseStudyCard } from "./CaseStudyCard";
import { CaseStudyFilters } from "./CaseStudyFilters";

/**
 * Interactive case-study library: stats header, filter bar, and a responsive grid.
 * All filtering happens client-side over the full dataset (~120 records is tiny),
 * so it's instant and the initial HTML is fully server-rendered.
 *
 * The view lives in the URL (lib/url-filters.ts), so a reload keeps it and the
 * address can be shared. The page parses it on the server and passes it in as
 * `initialFilters`; changes are written back with history.replaceState, which
 * the App Router keeps in sync without a server round trip and without adding a
 * Back entry. The search box is debounced so typing doesn't rewrite the URL on
 * every keystroke.
 */
const SEARCH_URL_DELAY_MS = 400;

export function CaseStudyLibrary({
  studies,
  facets,
  initialFilters = DEFAULT_FILTERS,
}: {
  studies: CaseStudy[];
  facets: Facets;
  initialFilters?: LibraryFilters;
}) {
  const [query, setQueryState] = useState(initialFilters.query);
  const [areas, setAreasState] = useState<string[]>(initialFilters.areas);
  const [term, setTermState] = useState(initialFilters.term);
  const [sort, setSortState] = useState<SortKey>(initialFilters.sort);

  const filtered = useMemo(
    () => filterCaseStudies(studies, { query, areas, term, sort }),
    [studies, query, areas, term, sort]
  );

  const activeFilterCount =
    (query.trim() ? 1 : 0) + areas.length + (term !== "all" ? 1 : 0);

  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
  }, []);

  function writeUrl(next: LibraryFilters) {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    const qs = filtersToQuery(next);
    const url = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
    window.history.replaceState(window.history.state, "", url);
  }

  const current = (): LibraryFilters => ({ query, areas, term, sort });

  function setQuery(value: string) {
    setQueryState(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    const next = { ...current(), query: value };
    searchTimer.current = setTimeout(() => writeUrl(next), SEARCH_URL_DELAY_MS);
  }

  function setTerm(value: string) {
    setTermState(value);
    writeUrl({ ...current(), term: value });
  }

  function setSort(value: SortKey) {
    setSortState(value);
    writeUrl({ ...current(), sort: value });
  }

  function toggleArea(area: string) {
    const next = areas.includes(area) ? areas.filter((a) => a !== area) : [...areas, area];
    setAreasState(next);
    writeUrl({ ...current(), areas: next });
  }

  function clear() {
    setQueryState("");
    setAreasState([]);
    setTermState("all");
    writeUrl({ ...DEFAULT_FILTERS, sort });
  }

  const stats = [
    { value: facets.total, label: "Engagements" },
    { value: `${facets.distinctClients}+`, label: "Clients" },
    { value: facets.yearsActive, label: "Years of work" },
    { value: facets.practiceAreas.length, label: "Practice areas" },
  ];

  return (
    <div>
      {/* Stats strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-cream)] px-5 py-4">
            <div className="font-display text-3xl font-extrabold text-[var(--bg-dark)]">{s.value}</div>
            <div className="mt-1 text-sm text-[var(--muted)]">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="mt-6">
        <CaseStudyFilters
          facets={facets}
          query={query}
          onQuery={setQuery}
          areas={areas}
          onToggleArea={toggleArea}
          term={term}
          onTerm={setTerm}
          sort={sort}
          onSort={setSort}
          onClear={clear}
          resultCount={filtered.length}
          activeFilterCount={activeFilterCount}
        />
      </div>

      {/* Results */}
      {filtered.length > 0 ? (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((study) => (
            <CaseStudyCard key={study.id} study={study} />
          ))}
        </div>
      ) : (
        <div className="mt-12 rounded-3xl border border-dashed border-[var(--border)] bg-white/60 px-6 py-16 text-center">
          <p className="font-display text-xl font-bold text-[var(--bg-dark)]">No matching engagements</p>
          <p className="mx-auto mt-2 max-w-md text-[var(--muted)]">
            Try a broader search or remove a filter.
          </p>
          <button
            type="button"
            onClick={clear}
            className="btn btn-gold-outline mt-6"
          >
            Clear filters
          </button>
        </div>
      )}
    </div>
  );
}
