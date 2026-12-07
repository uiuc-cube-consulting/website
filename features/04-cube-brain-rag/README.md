# 04 · CUBE Brain — RAG Assistant

A members-only assistant at `/portal/brain` that answers "how have we done X before?" grounded
in CUBE's past engagements, with citations. The corpus is built from the case-study library
(`features/01-case-study-engine/data/case_studies.json`), so it covers every semester the
library does and respects its anonymization.

**Tiered by config, useful at every tier:**
- **No keys:** TF-IDF keyword retrieval + an extractive answer (top matching projects). Works offline.
- **`GEMINI_API_KEY` set:** Gemini synthesizes a grounded answer with inline citations.
- **Later:** swap keyword retrieval for semantic (Supabase pgvector) — the `retrieve()` interface
  is isolated so callers don't change. See SPEC.md.

```
04-cube-brain-rag/
  README.md  SPEC.md  INTEGRATION.md
  data/corpus.json            generated corpus (committed) — 112 chunks
  scripts/build-corpus.mjs    rebuilds corpus.json from case_studies.json
  lib/corpus.ts               TF-IDF retrieval (swap-in point for pgvector)
  lib/generate.ts             SERVER-ONLY: Gemini (REST) or extractive fallback
  components/BrainChat.tsx     chat UI with citations
  app/portal/brain/page.tsx    members-only page
  app/api/brain/route.ts       auth-gated retrieve + answer
```

## Run / rebuild / test

```bash
npm run dev                                              # then /portal/brain (sign in)
node features/04-cube-brain-rag/scripts/build-corpus.mjs # rebuild corpus (after build-case-studies.mjs)
npm test -- --runInBand __tests__/brain                # retrieval + answer checks
```

`__tests__/brain/` tests the production retriever against five topic queries (one from 2025) and
stopword-only input, plus empty, extractive, and Gemini answers. API calls are mocked;
no Gemini key is needed. These checks also run as part of `npm test`.

Questions are capped at 500 characters using `lib/limits.ts` in both the input
and API. Invalid, blank or oversized questions return 400 before retrieval or
generation; signed-out requests return 401. Route tests mock auth and generation,
so validation never spends Gemini tokens.
