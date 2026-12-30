import { sentenceCandidates } from "./sentences";
import { defaultGrading, type Grading } from "../learning/grade";
import { parseDocument } from "../document/parse";
import type { Document } from "../document/document";

import {
  eligibleRuns,
  defaultEligibility,
  type Eligibility,
  mapOccurrence,
} from "../document/eligibility";

import { wordCandidates, defaultStopWords, type StopWords } from "./words";

export type ClozeType = "word" | "sentence";
type PracticeItem = {
  key: string;
  type: ClozeType;
  answer: string;
  occurrences: ReturnType<typeof mapOccurrence>[];
};

export type PracticeSettings = {
  clozeType?: ClozeType;
  eligibility?: Eligibility;
  stopWords?: StopWords;
  grading?: Grading;
};

export function itemKey(
  documentId: string,
  type: PracticeItem["type"],
  answer: string,
) {
  return JSON.stringify([documentId, type, answer]);
}

export function startPractice(
  document: Document,
  seed: number,
  {
    clozeType = "word",
    eligibility = defaultEligibility,
    stopWords = defaultStopWords,
    grading = defaultGrading,
  }: PracticeSettings = {},
) {
  const { version } = document;
  const tree = parseDocument(version);
  const groups = new Map<string, PracticeItem>();
  for (const run of eligibleRuns(tree, eligibility)) {
    const candidates =
      clozeType === "sentence"
        ? sentenceCandidates(run.text)
        : wordCandidates(run.text, stopWords);
    for (const { index, segment } of candidates) {
      // Canonical content retains case and symbols even if grading accepts variants.
      const key = itemKey(version.documentId, clozeType, segment);
      let item = groups.get(key);
      if (!item) {
        item = { key, type: clozeType, answer: segment, occurrences: [] };
        groups.set(key, item);
      }
      item.occurrences.push(mapOccurrence(run, index, index + segment.length));
    }
  }
  if (!groups.size) return null;
  const percentage = 20;
  const count = Math.max(1, Math.round((groups.size * percentage) / 100));
  const selected = drawIndices(groups.size, count, seed);
  return {
    version,
    seed,
    tree,
    percentage,
    clozeType,
    grading: Object.freeze({ ...grading }),
    engineVersion: 1,
    items: [...groups.values()].filter((_, index) => selected.has(index)),
    eligibility: Object.freeze({ ...eligibility }),
    stopWords: Object.freeze({ ...stopWords }),
  };
}

// Partial shuffle. Preserve first-appearance order when applying the selection.
function drawIndices(size: number, count: number, seed: number) {
  const swaps = new Map<number, number>();
  const selected = new Set<number>();
  let state = seed >>> 0;
  for (let remaining = size; selected.size < count; remaining--) {
    // Keep the initial seed mapping. Use the full state for later draws to avoid correlated low bits.
    const index =
      remaining === size
        ? state % remaining
        : Math.floor((state / 2 ** 32) * remaining);
    selected.add(swaps.get(index) ?? index);
    swaps.set(index, swaps.get(remaining - 1) ?? remaining - 1);
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  }
  return selected;
}

export type PracticeSession = NonNullable<ReturnType<typeof startPractice>>;

export function redrawPractice(plan: PracticeSession, seed: number) {
  return startPractice(
    { id: plan.version.documentId, version: plan.version },
    seed,
    plan,
  );
}
