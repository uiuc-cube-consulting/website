import {
  caseStudiesHref,
  DEFAULT_FILTERS,
  filtersToQuery,
  parseFilters,
} from "@/features/01-case-study-engine/lib/url-filters";

describe("case-study URL filters", () => {
  it("parses every parameter, with repeatable areas", () => {
    const p = new URLSearchParams("q=market+sizing&area=Strategy+%26+Research&area=Software+%26+Data&term=Spring+2024&sort=az");
    expect(parseFilters(p)).toEqual({
      query: "market sizing",
      areas: ["Strategy & Research", "Software & Data"],
      term: "Spring 2024",
      sort: "az",
    });
  });

  it("accepts Next's searchParams record shape", () => {
    expect(parseFilters({ q: "hardware", area: ["A", "B"], sort: "oldest" })).toEqual({
      query: "hardware",
      areas: ["A", "B"],
      term: "all",
      sort: "oldest",
    });
    expect(parseFilters({ area: "A" }).areas).toEqual(["A"]);
  });

  it("falls back to defaults for missing or invalid values", () => {
    expect(parseFilters(new URLSearchParams())).toEqual(DEFAULT_FILTERS);
    expect(parseFilters(new URLSearchParams("sort=random&term=")).sort).toBe("newest");
    expect(parseFilters(new URLSearchParams("sort=random&term=")).term).toBe("all");
  });

  it("drops duplicate and empty areas and caps the query", () => {
    const f = parseFilters(new URLSearchParams(`area=A&area=A&area=&q=${"x".repeat(500)}`));
    expect(f.areas).toEqual(["A"]);
    expect(f.query.length).toBe(200);
  });

  it("leaves defaults out of the query string", () => {
    expect(filtersToQuery(DEFAULT_FILTERS)).toBe("");
    expect(filtersToQuery({ query: "  ", term: "all", sort: "newest" })).toBe("");
  });

  it("round-trips a view", () => {
    const view = { query: "go-to-market", areas: ["Strategy & Research"], term: "Fall 2025", sort: "oldest" as const };
    expect(parseFilters(new URLSearchParams(filtersToQuery(view)))).toEqual(view);
  });

  it("builds library links", () => {
    expect(caseStudiesHref({})).toBe("/portal/case-studies");
    expect(caseStudiesHref({ query: "Acme & Co" })).toBe("/portal/case-studies?q=Acme+%26+Co");
  });
});
