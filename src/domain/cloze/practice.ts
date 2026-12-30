import { wordContext } from "./context";
import { legacyPercentage, defaultAmount, type Amount } from "./amount";
import { applyRules, type RegexRule, type RuleProgress } from "./rules";
import { selectItems, type PracticeItem } from "./draw";
import type { Occurrence } from "./spans";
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
  hasExtraction,
  selectsTypeWithoutExtraction,
  selectionSettings,
  type ClozeType,
  type ClozeSelection,
  type MixedTypes,
  type PracticeMode,
} from "./selection";
export type { ClozeType } from "./selection";
export type DrawSettings = Required<Omit<PracticeSettings, "ignoredKeys">>;
export type PracticeSettings = {
  mode?: PracticeMode;
  amount?: Amount;
  ignoredKeys?: readonly string[];
  rules?: readonly RegexRule[];
  clozeType?: ClozeSelection;
  parseMarks?: boolean;
  mixedTypes?: MixedTypes;
  eligibility?: Eligibility;
  stopWords?: StopWords;
  grading?: Grading;
};

export function itemKey(documentId: string, type: ClozeType, answer: string) {
  return JSON.stringify([documentId, type, answer]);
}

export function startPractice(
  document: Document,
  seed: number,
  settings: PracticeSettings = {},
  recency?: ReadonlyMap<string, number>,
) {
  return analyzePractice(document, seed, settings, undefined, recency).plan;
}

export function analyzePractice(
  document: Document,
  seed: number,
  {
    amount = defaultAmount,
    ignoredKeys = [],
    rules = [],
    eligibility = defaultEligibility,
    stopWords = defaultStopWords,
    grading = defaultGrading,
    ...options
  }: PracticeSettings = {},
  progress?: RuleProgress,
  recency?: ReadonlyMap<string, number>,
) {
  const { version } = document;
  const tree = parseDocument(version);
  const ignored = new Set(ignoredKeys);
  const groups = new Map<string, PracticeItem>();
  function add(type: ClozeType, answer: string, occurrence: Occurrence) {
    const key = itemKey(version.documentId, type, answer);
    if (ignored.has(key)) return;
    let item = groups.get(key);
    if (!item) {
      item = { key, type, answer, occurrences: [] };
      groups.set(key, item);
    }
    item.occurrences.push(occurrence);
  }
  const settings = selectionSettings(options);
  if (selectsTypeWithoutExtraction(settings, "custom"))
    for (const mark of manualMarks(tree, eligibility))
      add("custom", mark.answer, mark.occurrence);
  const runs = eligibleRuns(tree, eligibility);
  const context = wordContext();
  const words = selectsTypeWithoutExtraction(settings, "word");
  const sentences = selectsTypeWithoutExtraction(settings, "sentence");
  const protectContext = words && amount.kind !== "all";
  for (const run of runs) {
    const segments =
      sentences || protectContext ? sentenceCandidates(run.text) : [];
    if (protectContext) {
      for (const { segment, occurrence } of context.indexRun(
        run,
        stopWords,
        segments,
      ))
        add("word", segment, occurrence);
    } else if (words) {
      for (const { segment, index } of wordCandidates(run.text, stopWords))
        add("word", segment, mapOccurrence(run, index, index + segment.length));
    }
    if (sentences)
      for (const { segment, index } of segments)
        add(
          "sentence",
          segment,
          mapOccurrence(run, index, index + segment.length),
        );
  }
  const { results, stages, candidates } = applyRules(
    rules,
    runs,
    groups,
    (answer, occurrence) => add("custom", answer, occurrence),
    progress,
  );
  if (results.some((result) => result.error))
    return { results, stages: null, plan: null };
  const { items, target, shortfall, size } = selectItems(
    candidates,
    amount,
    seed,
    hasExtraction(rules),
    context,
    settings.mode === "random" ? recency : undefined,
  );
  if (!items.length) return { results, stages, plan: null };
  const plan = {
    version,
    seed,
    tree,
    percentage: legacyPercentage(amount),
    amount: Object.freeze({ ...amount }),
    target,
    shortfall,
    ignoredKeys: Object.freeze([...ignoredKeys]),
    ...settings,
    rules: Object.freeze(rules.map((rule) => Object.freeze({ ...rule }))),
    grading: Object.freeze({ ...grading }),
    engineVersion: 2,
    items,
    eligibility: Object.freeze({ ...eligibility }),
    stopWords: Object.freeze({ ...stopWords }),
  };
  const overlapping = stages.retained - size;
  return {
    results,
    stages: overlapping ? { ...stages, overlapping } : stages,
    plan,
  };
}

export type PracticeSession = NonNullable<ReturnType<typeof startPractice>>;

export function redrawPractice(plan: PracticeSession, seed: number) {
  return startPractice(
    { id: plan.version.documentId, version: plan.version },
    seed,
    plan,
  );
}
