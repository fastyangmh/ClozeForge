import { restoreFocus, clearSubmittedDrafts } from "./migrations";
import { compileRule, type RuleProgress } from "../domain/cloze/rules";
import { canonicalContent, parseItemKey } from "../domain/cloze/identity";
import { legacyPercentage } from "../domain/cloze/amount";
import { manualMarks } from "../domain/cloze/manual";
import {
  validReview,
  hasExtraction,
  canProduceType,
  selectsTypeWithoutExtraction,
} from "../domain/cloze/selection";
import type { Backup } from "./backup-format";
import { parseDocument } from "../domain/document/parse";
import type { DocumentVersion } from "../domain/document/document";
import {
  eligibleRuns,
  mapOccurrence,
  type TextSpan,
} from "../domain/document/eligibility";
import { fromEvents } from "../domain/learning/history";
import {
  needsRetry,
  validateResponse,
  type ItemResult,
} from "../domain/learning/report";
import { pastedName, sourceSummary } from "../domain/document/library";
import { itemKey } from "../domain/cloze/practice";
import type { PracticeSession } from "../domain/cloze/practice";
import type { PracticeProgress } from "../features/practice/session";

function check(value: unknown): asserts value {
  if (!value) throw new Error("Inconsistent backup");
}

function byId<T extends { id: string }>(rows: T[]) {
  const map = new Map(rows.map((row) => [row.id, row]));
  check(map.size === rows.length);
  return map;
}

function checkKeys(documentId: string, keys: readonly string[]) {
  const unique = new Set(keys);
  check(unique.size === keys.length);
  for (const key of keys) parseItemKey(key, documentId);
  return unique;
}

type Items = PracticeSession["items"];

// Recreate trusted syntax from source. Validate the recorded spans directly
// so that a different segmenter never gets to redraw a saved selection.
function checkSelection(plan: PracticeSession) {
  const { items, tree, eligibility, version } = plan;
  const ignored = checkKeys(version.documentId, plan.ignoredKeys);
  const marks = new Map<string, string>();
  if (selectsTypeWithoutExtraction(plan, "custom"))
    for (const { answer, occurrence } of manualMarks(tree, eligibility)) {
      if (!ignored.has(itemKey(version.documentId, "custom", answer)))
        marks.set(JSON.stringify(occurrence), answer);
    }
  const locations = new Map<
    number,
    ((
      span: TextSpan,
      answer: string,
      length: number,
    ) => TextSpan[] | undefined)[]
  >();
  for (const run of eligibleRuns(tree, eligibility)) {
    for (const part of run.parts) {
      const parts = locations.get(part.nodeOffset) ?? [];
      parts.push(({ start }, answer, length) => {
        if (start < part.start || start >= part.end) return;
        const index = part.runStart + start - part.start;
        if (
          canonicalContent(run.text.slice(index, index + length)) ===
          canonicalContent(answer)
        )
          return mapOccurrence(run, index, index + length).spans;
      });
      locations.set(part.nodeOffset, parts);
    }
  }
  const keys = new Set<string>();
  const spans: TextSpan[] = [];
  for (const item of items) {
    check(
      !ignored.has(item.key) &&
        canProduceType(plan, item.type) &&
        !keys.has(item.key) &&
        (item.key === itemKey(version.documentId, item.type, item.answer) ||
          item.key ===
            JSON.stringify([version.documentId, item.type, item.answer])),
    );
    keys.add(item.key);
    for (const occurrence of item.occurrences) {
      if (item.type === "custom" && occurrence.delimiters) {
        const key = JSON.stringify(occurrence);
        check(
          canonicalContent(marks.get(key) ?? "") ===
            canonicalContent(item.answer),
        );
        marks.delete(key);
        // Marks are already verified against the same eligible prose used at generation.
        // Enabling inline code for automatic questions can change URL boundaries.
        spans.push(...occurrence.delimiters!, ...occurrence.spans);
        continue;
      }
      check(!occurrence.delimiters);
      if (item.type === "custom") check(hasExtraction(plan.rules));
      const first = occurrence.spans[0]!;
      check(
        locations.get(first.nodeOffset)?.some((find) => {
          const expected = find(
            first,
            item.answer,
            occurrence.spans.reduce((n, span) => n + span.end - span.start, 0),
          );
          return (
            expected?.length === occurrence.spans.length &&
            expected.every(({ nodeOffset, start, end }, i) => {
              const actual = occurrence.spans[i]!;
              return (
                actual.nodeOffset === nodeOffset &&
                actual.start === start &&
                actual.end === end
              );
            })
          );
        }),
      );
      spans.push(...occurrence.spans);
    }
  }
  check(
    !marks.size ||
      plan.review?.only ||
      plan.rules.some((rule) => rule.enabled && rule.kind !== "extract"),
  );
  spans.sort((a, b) => a.nodeOffset - b.nodeOffset || a.start - b.start);
  for (let i = 1; i < spans.length; i++) {
    const previous = spans[i - 1]!,
      next = spans[i]!;
    check(
      previous.nodeOffset !== next.nodeOffset || previous.end <= next.start,
    );
  }
}

function checkRound(
  items: Items,
  results: readonly ItemResult[],
  retry: boolean,
) {
  check(items.length > 0 && results.length === items.length);
  return items.filter(({ key, answer }, index) => {
    const result = results[index]!;
    check(result.key === key && result.answer === answer);
    validateResponse(result);
    return needsRetry(result.outcome, retry);
  });
}

function checkProgress(items: Items, progress: PracticeProgress) {
  const focused = items[progress.focus];
  restoreFocus(progress);
  check(
    focused?.occurrences[progress.occurrence] &&
      progress.items.length === items.length,
  );
  for (const [index, { key, progress: p }] of progress.items.entries()) {
    const item = items[index]!;
    check(item.key === key && item.occurrences[p.revealedFrom]);
    const evidence = validateResponse({
      ...p,
      answer: item.answer,
      hints: p.hints.events,
    });
    check(
      evidence.clue === p.hints.clue &&
        evidence.exhausted === p.hints.exhausted &&
        evidence.length === p.hints.length,
    );
    check((p.outcome === "unanswered" && !p.incorrect) || !p.draft);
    check(!p.incorrect || (p.errors > 0 && p.outcome === "unanswered"));
    check(p.errors === p.attempts.filter((a) => !a.correct).length);
    check(p.focusedMsAtLastAttempt === evidence.attemptedMs);
  }
}

function restorePlan(
  { id, versionId, ...selection }: Backup["plans"][number],
  versions: Map<string, DocumentVersion>,
  trees: Map<string, PracticeSession["tree"]>,
  report?: RuleProgress,
) {
  const version = versions.get(versionId);
  check(version);
  const tree = trees.get(versionId) ?? parseDocument(version);
  trees.set(versionId, tree);
  const { review, ...settings } = { review: undefined, ...selection };
  check(validReview(settings.mode, review, settings.items.length));
  const plan: PracticeSession = {
    ...settings,
    ...(review && { review }),
    target: selection.target ?? selection.items.length,
    version,
    tree,
  };
  if (plan.engineVersion === 1)
    check(
      plan.amount.kind === "percent" &&
        plan.percentage === 20 &&
        plan.target === plan.items.length &&
        plan.shortfall === null &&
        !plan.ignoredKeys.length &&
        plan.mode === "random" &&
        !plan.review,
    );
  // Only compiled rules can have produced a plan. Do not run user expressions
  // or reject unfinished rules in editable settings.
  for (const [index, rule] of plan.rules.entries()) {
    if (!rule.enabled) continue;
    report?.(index);
    compileRule(rule);
    report?.(null);
  }
  check(plan.percentage === legacyPercentage(plan.amount));
  check(plan.amount.kind !== "count" || plan.target === plan.amount.value);
  check((plan.shortfall !== null) === plan.target > plan.items.length);
  checkSelection(plan);
  return { id, plan };
}

export function restoreRecords(data: Backup, report?: RuleProgress) {
  check(data.draft || !data.draftDraw);
  const documents = byId(data.documents);
  const versions = byId(data.versions);
  const revisions = new Set<string>();
  for (const { documentId, revision } of versions.values()) {
    const key = JSON.stringify([documentId, revision]);
    const parent = documents.get(documentId);
    check(
      parent &&
        (versions.get(parent.versionId)?.revision ?? 0) >= revision &&
        !revisions.has(key),
    );
    revisions.add(key);
  }
  for (const doc of documents.values()) {
    const version = versions.get(doc.versionId);
    check(
      version?.documentId === doc.id &&
        version.source.length === doc.sourceLength &&
        sourceSummary(version.source).excerpt === doc.excerpt,
    );
    checkKeys(doc.id, doc.ignoredKeys ?? []);
    checkKeys(doc.id, doc.archivedKeys ?? []);
    if (!doc.name.trim()) doc.name = pastedName(version.source);
  }
  const edited = new Set<string>();
  for (const draft of data.editorDrafts) {
    check(
      documents.get(draft.documentId)?.versionId === draft.versionId &&
        !edited.has(draft.documentId),
    );
    edited.add(draft.documentId);
  }
  const trees = new Map<string, PracticeSession["tree"]>();
  const plans = byId(
    data.plans.map((row) => restorePlan(row, versions, trees, report)),
  );
  const history = byId(data.history);
  const remaining = new Map<string, Items>();
  for (const row of history.values()) {
    const plan = plans.get(row.id)?.plan;
    check(
      plan &&
        plan.version.id === row.versionId &&
        plan.version.documentId === row.documentId,
    );
    let targets = checkRound(plan.items, row.results, false);
    for (const round of row.retries)
      targets = checkRound(targets, round.results, true);
    remaining.set(row.id, targets);
  }
  const progress = byId(
    data.progress.map(({ retry, ...row }) => {
      const plan = plans.get(row.id)?.plan;
      const prior = history.get(row.id);
      check(plan && retry === Boolean(prior));
      const snapshot: PracticeProgress = {
        ...row,
        primary: prior ? fromEvents(prior) : null,
      };
      if (data.formatVersion === 1) clearSubmittedDrafts(snapshot.items);
      checkProgress(remaining.get(row.id) ?? plan.items, snapshot);
      return snapshot;
    }),
  );
  for (const id of plans.keys()) check(history.has(id) || progress.has(id));
  return {
    ...data,
    plans: [...plans.values()],
    progress: [...progress.values()],
  };
}
