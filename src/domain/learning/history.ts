import { settle, summarize, type PracticeRecord } from "./report";

export type HistoryEntry = PracticeRecord & {
  id: string;
  documentId: string;
  versionId: string;
};
export type RecordedEvents = Omit<HistoryEntry, "settled">;

export function fromEvents(record: RecordedEvents): HistoryEntry {
  const { results, durationMs, completedAt } = record;
  return { ...record, ...settle(results, durationMs, completedAt) };
}

export function summarizeDocument(
  documentId: string,
  records: readonly RecordedEvents[],
) {
  const items = records.flatMap((record) => record.results);
  const { answered, selected, rates, counts } = summarize(items);
  const forgetting = new Map<
    string,
    { key: string; answer: string; count: number }
  >();
  for (const { key, answer, outcome } of items) {
    if (outcome !== "forgotten") continue;
    const previous = forgetting.get(key);
    if (previous) previous.count++;
    else forgetting.set(key, { key, answer, count: 1 });
  }
  return {
    documentId,
    sessions: records.length,
    answered,
    selected,
    rates,
    counts,
    forgetting: [...forgetting.values()].sort((a, b) =>
      a.key < b.key ? -1 : 1,
    ),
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
