import { parseDocument, type Document } from "../document/document";

import {
  eligibleRuns,
  defaultEligibility,
  mapOccurrence,
} from "../document/eligibility";

const words = new Intl.Segmenter("zh-TW", { granularity: "word" });
const stopWords = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "of",
  "to",
  "in",
  "is",
  "的",
  "了",
  "在",
  "是",
  "和",
]);

export function startPractice(
  document: Document,
  seed: number,
  eligibility = defaultEligibility,
) {
  const { version } = document;
  const tree = parseDocument(version);
  const candidates = [];
  for (const run of eligibleRuns(tree, eligibility)) {
    for (const { index, segment, isWordLike } of words.segment(run.text)) {
      if (!isWordLike || stopWords.has(segment.toLowerCase())) continue;
      // Offsets inside a node refer to decoded visible text, never Markdown delimiters.
      candidates.push({
        type: "word" as const,
        answer: segment,
        occurrence: mapOccurrence(run, index, index + segment.length),
      });
    }
  }
  const item = candidates[(seed >>> 0) % candidates.length];
  return item ? { version, seed, tree, item, eligibility } : null;
}

export type PracticeSession = NonNullable<ReturnType<typeof startPractice>>;
