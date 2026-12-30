import { seededOrder } from "../seededOrder";
import type { RecordedEvents } from "./history";
import { summarize, rate, type ItemResult } from "./report";

type Identity = Pick<ItemResult, "key" | "answer">;
type Evidence = Identity & {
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
  candidates: readonly Identity[] = [],
) {
  const items = new Map<string, Evidence>();
  function get({ key, answer }: Identity) {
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
    for (const result of record.results) {
      const row = get(result);
      if (result.outcome === "unanswered") continue;
      row.answered++;
      if (result.outcome === "forgotten") row.forgettingCount++;
      if (result.outcome === "recalled") row.recalled++;
      row.lastPracticedAt = record.completedAt;
      row.recent.push(result);
      if (row.recent.length > 5) row.recent.shift();
    }
  }
  return seededOrder(Array.from(items.values(), evaluate), seed).sort(compare);
}
