import { applyRules, type RegexRule, type RuleProgress } from "./rules";
import { resolveExtractions, reservedBy, type Occurrence } from "./spans";
import { manualMarks } from "./manual";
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

import {
  includesType,
  selectionSettings,
  type ClozeType,
  type ClozeSelection,
  type MixedTypes,
} from "./selection";
export type { ClozeType } from "./selection";
type PracticeItem = {
  key: string;
  type: ClozeType;
  answer: string;
  occurrences: Occurrence[];
};

export type PracticeSettings = {
  rules?: readonly RegexRule[];
  clozeType?: ClozeSelection;
  parseMarks?: boolean;
  mixedTypes?: MixedTypes;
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
  settings: PracticeSettings = {},
) {
  return analyzePractice(document, seed, settings).plan;
}

export function analyzePractice(
  document: Document,
  seed: number,
  {
    rules = [],
    eligibility = defaultEligibility,
    stopWords = defaultStopWords,
    grading = defaultGrading,
    ...options
  }: PracticeSettings = {},
  progress?: RuleProgress,
) {
  const { version } = document;
  const tree = parseDocument(version);
  const groups = new Map<string, PracticeItem>();
  function add(
    type: ClozeType,
    answer: string,
    occurrence: PracticeItem["occurrences"][number],
  ) {
    const key = itemKey(version.documentId, type, answer);
    let item = groups.get(key);
    if (!item) {
      item = { key, type, answer, occurrences: [] };
      groups.set(key, item);
    }
    item.occurrences.push(occurrence);
  }
  const settings = selectionSettings(options);
  if (includesType(settings, "custom"))
    for (const mark of manualMarks(tree, eligibility))
      add("custom", mark.answer, mark.occurrence);
  const runs = eligibleRuns(tree, eligibility);
  const automatic = (["word", "sentence"] as const).filter((type) =>
    includesType(settings, type),
  );
  for (const run of runs)
    for (const type of automatic) {
      const matches =
        type === "sentence"
          ? sentenceCandidates(run.text)
          : wordCandidates(run.text, stopWords);
      for (const { segment, index } of matches)
        add(type, segment, mapOccurrence(run, index, index + segment.length));
    }
  const { results, candidates } = applyRules(
    rules,
    runs,
    groups,
    (answer, occurrence) => add("custom", answer, occurrence),
    progress,
  );
  if (results.some((result) => result.error)) return { results, plan: null };
  const custom = candidates.filter((item) => item.type === "custom");
  const resolved = rules.some((rule) => rule.enabled && rule.kind === "extract")
    ? resolveExtractions(custom)
    : custom;
  const reserved = reservedBy(resolved);
  const pool = candidates
    .filter((item) => item.type !== "custom")
    .map((item) =>
      resolved.length
        ? {
            ...item,
            occurrences: item.occurrences.filter(
              (occurrence) => !reserved(occurrence),
            ),
          }
        : item,
    )
    .filter((item) => item.occurrences.length);
  const size = pool.length + resolved.length;
  if (!size) return { results, plan: null };
  const percentage = 20;
  const count = Math.max(1, Math.round((size * percentage) / 100));
  const manual = resolved.filter((item) =>
    item.occurrences.some((o) => o.delimiters),
  );
  const extracted = resolved.filter(
    (item) => !item.occurrences.some((o) => o.delimiters),
  );
  const remaining = Math.max(0, count - manual.length);
  const items = [
    ...manual,
    ...drawAutomatic(extracted, Math.min(remaining, extracted.length), seed),
    ...drawAutomatic(pool, Math.max(0, remaining - extracted.length), seed),
  ].sort(documentOrder);
  const plan = {
    version,
    seed,
    tree,
    percentage,
    ...settings,
    rules: Object.freeze(rules.map((rule) => Object.freeze({ ...rule }))),
    grading: Object.freeze({ ...grading }),
    engineVersion: 1,
    items,
    eligibility: Object.freeze({ ...eligibility }),
    stopWords: Object.freeze({ ...stopWords }),
  };
  return { results, plan };
}

function drawAutomatic(
  candidates: PracticeItem[],
  count: number,
  seed: number,
) {
  function draw(pool: PracticeItem[], requested: number) {
    const selected = drawIndices(
      pool.length,
      Math.min(requested, pool.length),
      seed,
    );
    return pool.filter((_, index) => selected.has(index));
  }
  if (!count) return [];
  const sentences = candidates.filter((i) => i.type === "sentence");
  const words = candidates.filter((i) => i.type === "word");
  if (!sentences.length || !words.length) return draw(candidates, count);
  // Split the automatic budget first. A selected Sentence wins any shared span.
  const quota = Math.max(Math.ceil(count / 2), count - words.length);
  const chosen = draw(sentences, quota);
  const reserved = reservedBy(chosen);
  const available = words
    .map((item) => ({
      ...item,
      occurrences: item.occurrences.filter((o) => !reserved(o)),
    }))
    .filter((item) => item.occurrences.length);
  const drawnWords = draw(available, count - chosen.length);
  const missing = count - chosen.length - drawnWords.length;
  if (!missing) return [...chosen, ...drawnWords];
  const selected = new Set(chosen);
  const covered = reservedBy(drawnWords);
  const extra = sentences.filter(
    (item) => !selected.has(item) && !item.occurrences.some(covered),
  );
  return [...chosen, ...drawnWords, ...draw(extra, missing)];
}

function documentOrder(a: PracticeItem, b: PracticeItem) {
  const first = a.occurrences[0]!.spans[0]!,
    second = b.occurrences[0]!.spans[0]!;
  return first.nodeOffset - second.nodeOffset || first.start - second.start;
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
