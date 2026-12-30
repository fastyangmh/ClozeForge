import { canonicalKey } from "../cloze/identity";
import {
  updateForgettingCounts,
  primaryEvidence,
  settle,
  summarize,
  type PracticeRecord,
} from "./report";

export type HistoryEntry = PracticeRecord & {
  id: string;
  documentId: string;
  versionId: string;
};
export type RecordedEvents = Omit<HistoryEntry, "settled">;

export function canSaveRound(
  prior: RecordedEvents | undefined,
  primary: PracticeRecord | null,
) {
  if (!prior || !primary) return !prior && !primary;
  return prior.retries.length === primary.retries.length;
}

export function canSettleRound(
  prior: RecordedEvents | undefined,
  next: RecordedEvents,
) {
  return next.retries.length === (prior ? prior.retries.length + 1 : 0);
}

export function fromEvents(record: RecordedEvents): HistoryEntry {
  const { results, durationMs, completedAt } = record;
  return { ...record, ...settle(results, durationMs, completedAt) };
}

export function summarizeDocument(
  documentId: string,
  records: readonly RecordedEvents[],
) {
  const items = records.flatMap((record) => primaryEvidence(record.results));
  const { answered, selected, rates, counts } = summarize(items);
  const countsByKey = updateForgettingCounts(new Map(), items);
  const answers = new Map(
    items.map(({ key, answer }) => [canonicalKey(key), answer]),
  );
  const forgetting = Array.from(countsByKey, ([key, count]) => ({
    key,
    count,
    answer: answers.get(key)!,
  }));
  return {
    documentId,
    sessions: records.length,
    answered,
    selected,
    rates,
    counts,
    forgetting: forgetting.sort((a, b) => (a.key < b.key ? -1 : 1)),
  };
}

export type DocumentStatistics = ReturnType<typeof summarizeDocument>;

export function rebuildStatistics(records: readonly RecordedEvents[]) {
  const grouped = new Map<string, RecordedEvents[]>();
  for (const record of records) {
    const group = grouped.get(record.documentId) ?? [];
    group.push(record);
    grouped.set(record.documentId, group);
  }
  return Array.from(grouped, ([id, rows]) => summarizeDocument(id, rows));
}

// Use settlement order, so a clock adjustment cannot make old items look new.
export function practiceRecency(
  records: readonly RecordedEvents[],
  documentId: string,
) {
  const last = new Map<string, number>();
  records.forEach((record, index) => {
    if (record.documentId !== documentId) return;
    for (const result of record.results)
      last.set(canonicalKey(result.key), index);
  });
  return last;
}
