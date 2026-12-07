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

## Follow-up questions

Brain keeps a conversation without storing anything on the server. The chat sends the
last six messages with each question (`history`, trimmed to 2,000 characters each, plus
the titles of the sources each answer listed). The route validates it like the question
(`parseHistory` in `lib/conversation.ts`): wrong roles, wrong types, more than six
messages, or oversized text get a 400.

Retrieval uses the conversation only when the question needs it: it points back ("those",
"that client", "what about…") or retrieves nothing useful on its own. Then:
- **with `GEMINI_API_KEY`:** one short Gemini call rewrites the follow-up as a standalone
  search query (`rewriteFollowUp`, thinking off);
- **without a key, or if that call fails:** the follow-up plus the previous question and
  the clients its answer drew on (`contextualQuery`).

The answer prompt puts earlier turns before the numbered sources, as separate turns,
with their old `[n]` markers stripped, and tells the model never to cite them.
"New chat" clears the conversation.

## Confidence

Every answer carries a confidence label, and every source a match strength, so members
can tell a question the library covers well from one it barely touches. They describe
**how closely past projects match the question, not whether the answer is correct**
(the tooltip in the chat says the same).

**Coverage.** `retrieve()` (`lib/corpus.ts`) still ranks by TF-IDF, but a raw TF-IDF
score grows with question length and term repetition, so it can't be compared across
questions. Each result also gets a `coverage` from 0 to 1: the share of the question's
informative words, weighted by IDF, that the project contains.
- Generic question words (`have`, `projects`, `clients`, `built`, … in `QUESTION_FILLER`)
  are left out, so "What app work have we done?" isn't marked down for "have".
- A word no project contains still counts in the total, at the weight of the rarest
  known word. That's what makes "esports tournament sponsorship deck", which shares
  only "deck" with the library, a weak match.

**Thresholds** (`lib/confidence.ts`):

| Coverage | Source strength |
|---|---|
| ≥ 0.60 | Strong |
| ≥ 0.35 | Partial |
| below | Weak |

The answer's level comes from its best source: any Strong source gives "Well covered by
N past projects", otherwise any Partial gives "Partly covered by N…", where N counts
sources at Partial or better. If nothing reaches Partial, the label is "Not much in the
library on this" and **the model is not called**. Brain says it found nothing close,
lists the nearest projects, and suggests rephrasing (`mode: "weak"`).

**How they were picked.** Best-source coverage over the 112-chunk corpus:

| Question | Best coverage | Result |
|---|---|---|
| 3D aircraft flight path simulation | 0.74 | Strong |
| battery charge model prediction | 0.68 | Strong |
| What software or app development work have we done? | 0.66 | Strong |
| Show past social media / brand marketing projects. | 1.00 | Strong |
| How have we approached market sizing for hardware clients? | 0.58 | Partial |
| financial model for a solar company | 0.58 | Partial |
| pricing strategy for restaurants | 0.52 | Partial |
| how to grow a business | 0.36 | Partial |
| drone delivery regulations | 0.33 | Weak |
| consumer survey for a food brand | 0.27 | Weak |
| esports tournament sponsorship deck | 0.21 | Weak |

On-topic questions sat at 0.6 and above, and off-topic ones that share a word or two
with the library sat at or below about 0.33. The Partial bar is set at the low end of
that gap on purpose: a Weak result suppresses the model's answer, so a borderline
question should still get one. Re-check the table when the corpus grows a lot; the
calibration questions live in `__tests__/brain/confidence.test.ts`.
