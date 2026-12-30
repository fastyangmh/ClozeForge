import { canonicalKey } from "../cloze/identity";
import { seededOrder } from "../seededOrder";
import type { RecordedEvents } from "./history";
import { primaryEvidence, summarize, rate, type ItemResult } from "./report";

export const reviewAlgorithmVersion = 1;
export type ItemIdentity = Pick<ItemResult, "key" | "answer">;
type Evidence = ItemIdentity & {
  recent: ItemResult[];
  lastPracticedAt: number | null;
  forgettingCount: number;
  answered: number;
  recalled: number;
};

function priority(
  latest: ItemResult | undefined,
  forgotten: number,
  assisted: number,
) {
  if (!latest) return { level: "new", reason: "noEvidence" } as const;
  if (latest.outcome === "forgotten")
    return { level: "high", reason: "latestForgotten" } as const;
  if (forgotten >= 3)
    return { level: "high", reason: "frequentForgetting" } as const;
  if (forgotten)
    return { level: "medium", reason: "recentForgetting" } as const;
  if (assisted >= 2)
    return { level: "medium", reason: "frequentAssistance" } as const;
  return { level: "low", reason: "infrequentHelp" } as const;
}

function evaluate(item: Evidence) {
  const {
    key,
    answer,
    recent,
    lastPracticedAt,
    forgettingCount,
    answered,
    recalled,
  } = item;
  const { counts, rates } = summarize(recent);
  return {
    key,
    answer,
    ...priority(recent.at(-1), counts.forgotten, counts.assisted),
    recent: recent.map((result) => result.outcome),
    lastPracticedAt,
    forgettingCount,
    lifetimeRecall: rate(recalled, answered),
    recentRecall: rates.recalled,
    recentForgetting: rates.forgotten,
    recentHintUse: rates.hintUse,
  };
}

export type Weakness = ReturnType<typeof evaluate>;
const position = { high: 0, medium: 1, low: 2, new: 3 };

function compare(a: Weakness, b: Weakness) {
  return (
    position[a.level] - position[b.level] ||
    (b.recentForgetting ?? 0) - (a.recentForgetting ?? 0) ||
    (b.recentHintUse ?? 0) - (a.recentHintUse ?? 0) ||
    (a.lastPracticedAt ?? 0) - (b.lastPracticedAt ?? 0)
  );
}

// Records arrive in settlement order. Only primary answers advance the window.
export function rankWeakness(
  documentId: string,
  records: readonly RecordedEvents[],
  seed: number,
  candidates: readonly ItemIdentity[] = [],
) {
  const items = new Map<string, Evidence>();
  function get({ key, answer }: ItemIdentity) {
    key = canonicalKey(key);
    let row = items.get(key);
    if (!row) {
      row = {
        key,
        answer,
        recent: [],
        lastPracticedAt: null,
        forgettingCount: 0,
        answered: 0,
        recalled: 0,
      };
      items.set(key, row);
    }
    return row;
  }
  for (const candidate of candidates) get(candidate);
  for (const record of records) {
    if (record.documentId !== documentId) continue;
    for (const result of primaryEvidence(record.results)) {
      const row = get(result);
      if (result.outcome === "unanswered") continue;
      row.answered++;
      if (result.outcome === "forgotten") row.forgettingCount++;
      if (result.outcome === "recalled") row.recalled++;
      row.lastPracticedAt =
        result.assessedAt ??
        result.revealedAt ??
        result.attempts.at(-1)?.at ??
        record.completedAt;
      row.recent.push(result);
      if (row.recent.length > 5) row.recent.shift();
    }
  }
  const ranked = Array.from(items.values(), evaluate).sort(compare);
  // Shuffle only equal priorities. Adding New items cannot alter the order
  // of previously practiced items, even if every one has the same rates.
  for (let start = 0; start < ranked.length;) {
    let end = start + 1;
    while (end < ranked.length && compare(ranked[start]!, ranked[end]!) === 0)
      end++;
    if (end - start > 1) {
      const ties = seededOrder(ranked.slice(start, end), seed);
      for (const [index, row] of ties.entries()) ranked[start + index] = row;
    }
    start = end;
  }
  return ranked;
}
