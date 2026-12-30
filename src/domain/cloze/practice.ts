import { parseDocument, type Document } from "../document/document";

import {
  eligibleRuns,
  defaultEligibility,
  mapOccurrence,
} from "../document/eligibility";

import { wordCandidates, defaultStopWords } from "./words";

export function startPractice(
  document: Document,
  seed: number,
  eligibility = defaultEligibility,
  stopWords = defaultStopWords,
) {
  const { version } = document;
  const tree = parseDocument(version);
  const candidates = [];
  for (const run of eligibleRuns(tree, eligibility)) {
    for (const { index, segment } of wordCandidates(run.text, stopWords)) {
      // Offsets inside a node refer to decoded visible text, never Markdown delimiters.
      candidates.push({
        type: "word" as const,
        answer: segment,
        occurrence: mapOccurrence(run, index, index + segment.length),
      });
    }
  }
  const item = candidates[(seed >>> 0) % candidates.length];
  return item
    ? {
        version,
        seed,
        tree,
        item,
        eligibility: Object.freeze({ ...eligibility }),
        stopWords: Object.freeze({ ...stopWords }),
      }
    : null;
}

export type PracticeSession = NonNullable<ReturnType<typeof startPractice>>;
