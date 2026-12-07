#!/usr/bin/env node
/**
 * build-corpus.mjs
 *
 * Builds the RAG corpus (data/corpus.json) that CUBE Brain retrieves over: one
 * chunk per past engagement.
 *
 * It reads the case-study library's committed output,
 * features/01-case-study-engine/data/case_studies.json, rather than the outreach
 * bot's raw past_projects.json. That file is already merged with the recent
 * semesters (recent_projects.json), cleaned, and anonymized
 * (anonymization.json), so:
 *   - Brain knows every project the library does, including 2025 and later;
 *   - a client hidden in Case Studies is hidden in Brain too;
 *   - the script runs on a fresh clone.
 * Chunk ids are the case-study ids, so a citation can link to the library.
 *
 * After adding projects, rebuild the library first, then this:
 *   node features/01-case-study-engine/scripts/build-case-studies.mjs
 *   node features/04-cube-brain-rag/scripts/build-corpus.mjs
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FEATURE_DIR = resolve(__dirname, "..");
const REPO_ROOT = resolve(FEATURE_DIR, "..", "..");
const SRC = resolve(REPO_ROOT, "features", "01-case-study-engine", "data", "case_studies.json");
const OUT = resolve(FEATURE_DIR, "data", "corpus.json");

/** Pure: one case study to one chunk, or null when nothing is retrievable. */
export function toChunk(study) {
  const keywords = Array.isArray(study.keywords) ? study.keywords.filter(Boolean) : [];
  const summary = String(study.summary || "").trim();
  if (keywords.length === 0 && !study.hasDetails) return null;
  if (keywords.length === 0 && !summary) return null;

  const client = String(study.name || "").trim() || "Confidential client";
  const term = String(study.termLabel || "").trim();

  // The text the retriever scores against and the model reads. extractive() in
  // lib/generate.ts splits on the "What CUBE did:" label, so keep it.
  const text = [
    `Client: ${client}`,
    term && `Semester: ${term}`,
    keywords.length > 0 && `Focus areas: ${keywords.join(", ")}`,
    summary && `What CUBE did: ${summary}`,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    id: study.id,
    title: term ? `${client} — ${term}` : client,
    client,
    term,
    keywords,
    text,
    source: "case_studies.json",
  };
}

function main() {
  const studies = JSON.parse(readFileSync(SRC, "utf8"));
  const chunks = studies.map(toChunk).filter(Boolean);

  // No timestamp, so re-runs produce clean git diffs.
  writeFileSync(OUT, JSON.stringify({ count: chunks.length, chunks }, null, 2) + "\n");
  console.log(`Wrote ${chunks.length} corpus chunks (from ${studies.length} case studies) -> ${OUT}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
