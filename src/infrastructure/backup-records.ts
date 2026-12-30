import type { Backup } from "./backup-format";
import {
  parseDocument,
  type DocumentVersion,
} from "../domain/document/document";
import {
  eligibleRuns,
  mapOccurrence,
  type TextSpan,
} from "../domain/document/eligibility";
import { fromEvents } from "../domain/learning/history";
import { type ItemResult } from "../domain/learning/report";
import { hintStages } from "../domain/learning/hints";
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

type Items = PracticeSession["items"];

// Recreate trusted syntax from source. Validate the recorded spans directly
// so that a different segmenter never gets to redraw a saved selection.
function checkSelection({
  items,
  tree,
  eligibility,
  version,
}: PracticeSession) {
  const locations = new Map<
    number,
    ((span: TextSpan, answer: string) => TextSpan[] | undefined)[]
  >();
  for (const run of eligibleRuns(tree, eligibility)) {
    for (const part of run.parts) {
      const parts = locations.get(part.nodeOffset) ?? [];
      parts.push(({ start }, answer) => {
        if (start < part.start || start >= part.end) return;
        const index = part.runStart + start - part.start;
        if (run.text.startsWith(answer, index))
          return mapOccurrence(run, index, index + answer.length).spans;
      });
      locations.set(part.nodeOffset, parts);
    }
  }
  const keys = new Set<string>();
  const spans: TextSpan[] = [];
  for (const item of items) {
    check(
      !keys.has(item.key) &&
        item.key ===
          JSON.stringify([version.documentId, item.type, item.answer]),
    );
    keys.add(item.key);
    for (const occurrence of item.occurrences) {
      const first = occurrence.spans[0]!;
      check(
        locations.get(first.nodeOffset)?.some((find) => {
          const expected = find(first, item.answer);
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
  spans.sort((a, b) => a.nodeOffset - b.nodeOffset || a.start - b.start);
  for (let i = 1; i < spans.length; i++) {
    const previous = spans[i - 1]!,
      next = spans[i]!;
    check(
      previous.nodeOffset !== next.nodeOffset || previous.end <= next.start,
    );
  }
}

function checkResponse({
  answer,
  attempts,
  hints,
  outcome,
  revealedAt,
  assessedAt,
  durationMs,
}: Omit<ItemResult, "key">) {
  const correct = attempts.at(-1)?.correct;
  check(!attempts.slice(0, -1).some((a) => a.correct));
  check(attempts.reduce((sum, a) => sum + a.durationMs, 0) <= durationMs);
  if (hints.length) {
    const stages = hintStages(answer);
    check(hints.every((hint, index) => hint.level === stages[index]?.level));
  }
  if (assessedAt !== null) check(revealedAt !== null);
  if (revealedAt !== null) {
    check(
      !correct &&
        outcome === (assessedAt !== null ? "selfAssessed" : "forgotten"),
    );
  } else
    check(
      outcome ===
        (correct ? (hints.length ? "assisted" : "recalled") : "unanswered"),
    );
}

function checkRound(items: Items, results: readonly ItemResult[]) {
  check(items.length > 0 && results.length === items.length);
  return items.filter(({ key, answer }, index) => {
    const result = results[index]!;
    check(result.key === key && result.answer === answer);
    checkResponse(result);
    return result.outcome === "forgotten" || result.outcome === "unanswered";
  });
}

function checkProgress(items: Items, progress: PracticeProgress) {
  const focused = items[progress.focus];
  check(
    focused?.occurrences[progress.occurrence] &&
      progress.items.length === items.length,
  );
  for (const [index, { key, progress: p }] of progress.items.entries()) {
    const item = items[index]!;
    check(item.key === key && item.occurrences[p.revealedFrom]);
    checkResponse({ ...p, answer: item.answer, hints: p.hints.events });
    check((p.outcome === "unanswered" && !p.incorrect) || !p.draft);
    check(p.errors === p.attempts.filter((a) => !a.correct).length);
    check(
      p.focusedMsAtLastAttempt ===
        p.attempts.reduce((sum, a) => sum + a.durationMs, 0),
    );
  }
}

function restorePlan(
  { id, versionId, ...selection }: Backup["plans"][number],
  versions: Map<string, DocumentVersion>,
) {
  const version = versions.get(versionId);
  check(version);
  const plan: PracticeSession = {
    ...selection,
    version,
    tree: parseDocument(version),
  };
  checkSelection(plan);
  return { id, plan };
}

export function restoreRecords(data: Backup) {
  const documents = byId(data.documents);
  const versions = byId(data.versions);
  const revisions = new Set<string>();
  for (const { documentId, revision } of versions.values()) {
    const key = JSON.stringify([documentId, revision]);
    check(documents.has(documentId) && !revisions.has(key));
    revisions.add(key);
  }
  for (const doc of documents.values()) {
    const version = versions.get(doc.versionId);
    check(
      version?.documentId === doc.id &&
        version.source.length === doc.sourceLength,
    );
  }
  const plans = byId(data.plans.map((row) => restorePlan(row, versions)));
  const history = byId(data.history);
  const remaining = new Map<string, Items>();
  for (const row of history.values()) {
    const plan = plans.get(row.id)?.plan;
    check(
      plan &&
        plan.version.id === row.versionId &&
        plan.version.documentId === row.documentId,
    );
    checkRound(plan.items, row.results);
    let targets = plan.items.filter(
      (_, i) => row.results[i]?.outcome === "forgotten",
    );
    for (const round of row.retries)
      targets = checkRound(targets, round.results);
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
