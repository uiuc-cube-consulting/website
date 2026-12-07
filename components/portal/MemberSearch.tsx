"use client";

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { isSearchableQuery } from "@/lib/member-search";

export type MemberOption = { id: string; name: string; email: string };

type Props = {
  onSelect: (member: MemberOption) => void;
  disabled?: boolean;
  /** Reset the input after each pick, for adding several members one at a time. */
  clearOnSelect?: boolean;
  /** Members to leave out of the results, e.g. ones already picked. */
  excludeIds?: string[];
  placeholder?: string;
};

export function MemberSearch({
  onSelect,
  disabled,
  clearOnSelect,
  excludeIds,
  placeholder = "Search member name…",
}: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MemberOption[]>([]);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<MemberOption | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Cancel a pending search when the picker unmounts.
  useEffect(() => () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
  }, []);

  // Debounced search, started from the input's change handler rather than an
  // effect. `latestQuery` guards against an older, slower response overwriting
  // the results for what the member has typed since.
  const latestQuery = useRef("");
  function scheduleSearch(next: string) {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    latestQuery.current = next;
    if (!isSearchableQuery(next)) return;
    timeoutRef.current = setTimeout(async () => {
      const res = await fetch(`/api/members/search?q=${encodeURIComponent(next.trim())}`);
      if (!res.ok || latestQuery.current !== next) return;
      const data = await res.json();
      if (latestQuery.current !== next) return;
      setResults(data.members ?? []);
      setOpen(true);
    }, 300);
  }

  function handleSelect(member: MemberOption) {
    if (clearOnSelect) {
      handleClear();
      onSelect(member);
      return;
    }
    setSelected(member);
    setQuery(member.name);
    setResults([]);
    setOpen(false);
    onSelect(member);
  }

  function handleClear() {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    latestQuery.current = "";
    setSelected(null);
    setQuery("");
    setResults([]);
    setOpen(false);
  }

  // A query too short to search shows nothing, whatever an earlier search found.
  const searchable = isSearchableQuery(query) && !selected;
  const shown = searchable ? results : [];
  const visibleResults = excludeIds?.length
    ? shown.filter((m) => !excludeIds.includes(m.id))
    : shown;
  const showList = open && searchable;

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative">
        <Search
          size={16}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none"
        />
        <input
          type="text"
          placeholder={placeholder}
          value={query}
          onChange={(e) => {
            if (selected) handleClear();
            setQuery(e.target.value);
            scheduleSearch(e.target.value);
          }}
          disabled={disabled}
          autoComplete="off"
          className="w-full pl-9 pr-4 py-2.5 rounded-full border border-[var(--border)] bg-[var(--bg-cream)]/30 text-sm focus:outline-2 focus:outline-[var(--gold)] focus:outline-offset-2 disabled:opacity-50"
        />
        {selected && (
          <button
            type="button"
            onClick={handleClear}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--bg-dark)] text-lg leading-none"
            aria-label="Clear selection"
          >
            ×
          </button>
        )}
      </div>

      {showList && visibleResults.length > 0 && (
        <ul className="absolute z-50 mt-1 w-full bg-white border border-[var(--border)] rounded-xl shadow-lg overflow-hidden">
          {visibleResults.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                onMouseDown={() => handleSelect(m)}
                className="w-full text-left px-4 py-2.5 text-sm hover:bg-[var(--bg-cream)] flex flex-col"
              >
                <span className="font-medium text-[var(--bg-dark)]">{m.name}</span>
                <span className="text-[var(--muted)] text-xs">{m.email}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {showList && visibleResults.length === 0 && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-[var(--border)] rounded-xl shadow-lg px-4 py-3 text-sm text-[var(--muted)]">
          No members found.
        </div>
      )}
    </div>
  );
}
