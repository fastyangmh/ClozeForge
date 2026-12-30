import type { HintHistory } from "./hints";
import type { ResponseState } from "./response";

export type PrimaryResult = Pick<
  ResponseState,
  "outcome" | "attempts" | "revealedAt" | "assessedAt" | "durationMs"
> & {
  key: string;
  answer: string;
  hints: HintHistory["events"];
};

function answeredResults(results: readonly PrimaryResult[]) {
  return results.filter((item) => item.outcome !== "unanswered");
}

export function summarize(results: readonly PrimaryResult[]) {
  const answeredItems = answeredResults(results);
  const answered = answeredItems.length;
  const counts = {
    recalled: 0,
    assisted: 0,
    forgotten: 0,
    selfAssessed: 0,
    unanswered: 0,
  };
  for (const { outcome } of results) counts[outcome]++;
  const percentage = (count: number, total = answered) =>
    total === 0 ? null : Math.round((count * 10000) / total) / 100;
  const firstAttempt = answeredItems.filter(
    (item) => item.outcome === "recalled" && item.attempts[0]?.correct,
  ).length;
  const hintUse = answeredItems.filter((item) => item.hints.length > 0).length;
  return {
    answered,
    counts,
    selected: results.length,
    rates: {
      recalled: percentage(counts.recalled),
      assisted: percentage(counts.assisted),
      forgotten: percentage(counts.forgotten),
      selfAssessed: percentage(counts.selfAssessed),
      completion: percentage(answered, results.length),
      firstAttempt: percentage(firstAttempt),
      hintUse: percentage(hintUse),
    },
    weak: answeredItems.filter(
      (item) => item.outcome === "assisted" || item.outcome === "forgotten",
    ),
  };
}

export function primaryResult(
  item: { key: string; answer: string },
  state: ResponseState,
): PrimaryResult {
  const { outcome, attempts, revealedAt, assessedAt, durationMs, hints } =
    state;
  return {
    key: item.key,
    answer: item.answer,
    outcome,
    attempts,
    revealedAt,
    assessedAt,
    durationMs,
    hints: hints.events,
  };
}

export function settle(
  results: readonly PrimaryResult[],
  durationMs: number,
  completedAt: number,
) {
  return {
    results,
    durationMs,
    completedAt,
    settled: answeredResults(results),
  };
}
export type Settlement = ReturnType<typeof settle>;

export function updateForgettingCounts(
  previous: ReadonlyMap<string, number>,
  session: Settlement,
) {
  const counts = new Map(previous);
  for (const item of session.settled) {
    if (item.outcome === "forgotten")
      counts.set(item.key, (counts.get(item.key) ?? 0) + 1);
  }
  return counts;
}
