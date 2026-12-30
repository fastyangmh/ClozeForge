import { rankWeakness } from "../learning/weakness";
import { practiceRecency, type RecordedEvents } from "../learning/history";
import { itemKey } from "./identity";
export { itemKey } from "./identity";
import { wordContext } from "./context";
import { legacyPercentage, defaultAmount, type Amount } from "./amount";
import { applyRules, type RegexRule, type RuleProgress } from "./rules";
import { reserveMarks, selectItems, type PracticeItem } from "./draw";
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
  clozeEngineVersion,
  hasExtraction,
  selectsTypeWithoutExtraction,
  selectionSettings,
  type ClozeType,
  type ClozeSelection,
  type MixedTypes,
  type PracticeMode,
} from "./selection";
export type { ClozeType } from "./selection";
export type DrawSettings = Required<
  Omit<PracticeSettings, "ignoredKeys" | "weakOnly">
>;
export type PracticeSettings = {
  mode?: PracticeMode;
  weakOnly?: boolean;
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

export type DrawHistory = {
  recency?: ReadonlyMap<string, number>;
  records?: readonly RecordedEvents[];
};
export function startPractice(
  document: Document,
  seed: number,
  settings: PracticeSettings = {},
  history: DrawHistory = {},
) {
  return analyzePractice(document, seed, settings, undefined, history).plan;
}

export function collectCandidates(
  document: Document,
  options: PracticeSettings,
  progress?: RuleProgress,
) {
  const {
    ignoredKeys = [],
    rules = [],
    eligibility = defaultEligibility,
    stopWords = defaultStopWords,
    amount = defaultAmount,
  } = options;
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
  return {
    tree,
    context,
    settings,
    results,
    stages,
    candidates,
    ignoredKeys,
    rules,
    eligibility,
    stopWords,
    amount,
  };
}

// A list of potential items retains competing automatic types. Only
// mandatory marks reserve their positions before an actual selection.
export function listCandidates(
  document: Document,
  options: PracticeSettings,
  progress?: RuleProgress,
) {
  const { results, stages, candidates } = collectCandidates(
    document,
    { ...options, ignoredKeys: [], amount: { kind: "all" } },
    progress,
  );
  // Retain ignored rows for undo, but let other Cloze Types use their positions.
  const ignored = new Set(options.ignoredKeys);
  const { manual, remaining } = reserveMarks(
    candidates.filter((item) => !ignored.has(item.key)),
  );
  const skipped = candidates.filter((item) => ignored.has(item.key));
  const items = results.some((r) => r.error)
    ? []
    : [...manual, ...remaining, ...skipped].map(({ key, answer }) => ({
        key,
        answer,
      }));
  return { results, stages, items };
}

export function analyzePractice(
  document: Document,
  seed: number,
  options: PracticeSettings = {},
  progress?: RuleProgress,
  history: DrawHistory = {},
) {
  const {
    tree,
    context,
    settings,
    results,
    stages,
    candidates,
    ignoredKeys,
    rules,
    eligibility,
    stopWords,
    amount,
  } = collectCandidates(document, options, progress);
  const { version } = document;
  const { grading = defaultGrading } = options;
  if (results.some((result) => result.error))
    return { results, stages: null, plan: null };
  const priorities =
    settings.mode === "weakness"
      ? new Map(
          rankWeakness(document.id, history.records ?? [], seed)
            .filter((item) => item.level === "high" || item.level === "medium")
            .map(({ key }, index) => [key, index]),
        )
      : undefined;
  const only = options.weakOnly ?? false;
  const eligible =
    priorities && only
      ? candidates.filter((item) => priorities.has(item.key))
      : candidates;
  const { items, target, shortfall, size } = selectItems(
    eligible,
    amount,
    seed,
    hasExtraction(rules),
    context,
    settings.mode === "custom"
      ? undefined
      : (history.recency ??
          practiceRecency(history.records ?? [], document.id)),
    priorities,
  );
  const count = items.filter((item) => priorities?.has(item.key)).length;
  if (!items.length || (priorities && !count))
    return { results, stages, plan: null };
  const plan = {
    ...(priorities && { review: { only, count } }),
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
    engineVersion: clozeEngineVersion,
    items,
    eligibility: Object.freeze({ ...eligibility }),
    stopWords: Object.freeze({ ...stopWords }),
  };
  const overlapping = eligible.length - size;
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
