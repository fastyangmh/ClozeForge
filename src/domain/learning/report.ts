import { canonicalKey } from "../cloze/identity";
import { hintStages, recallOutcome, type HintHistory } from "./hints";
import type { ResponseState } from "./response";

export type ItemResult = Pick<
  ResponseState,
  "outcome" | "attempts" | "revealedAt" | "assessedAt" | "durationMs"
> & {
  key: string;
  answer: string;
  hints: HintHistory["events"];
};

function answeredResults(results: readonly ItemResult[]) {
  return results.filter((item) => item.outcome !== "unanswered");
}

export function rate(count: number, total: number) {
  return total === 0 ? null : Math.round((count * 10000) / total) / 100;
}

export function summarize(results: readonly ItemResult[]) {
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
  const percentage = (count: number, total = answered) => rate(count, total);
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

export function itemResult(
  item: { key: string; answer: string },
  state: ResponseState,
): ItemResult {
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
  results: readonly ItemResult[],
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

// Historical snapshots could select CRLF and LF as two separate targets.
// Keep both for replay. For learning evidence, count one answer per session.
// A Forgotten result must survive even if the other spelling was recalled.
export function primaryEvidence(results: readonly ItemResult[]) {
  if (!results.some((item) => item.key.includes("\\r"))) return results;
  const unique = new Map<string, ItemResult>();
  for (const item of results) {
    const key = canonicalKey(item.key);
    const prior = unique.get(key);
    if (
      !prior ||
      prior.outcome === "unanswered" ||
      (prior.outcome !== "forgotten" && item.outcome === "forgotten")
    )
      unique.set(key, item);
  }
  return [...unique.values()];
}

export function updateForgettingCounts(
  previous: ReadonlyMap<string, number>,
  results: readonly ItemResult[],
) {
  const counts = new Map(previous);
  for (const item of results) {
    if (item.outcome === "forgotten") {
      const key = canonicalKey(item.key);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

export type RetryRound = Omit<Settlement, "settled">;

export type PracticeRecord = Settlement & { retries: readonly RetryRound[] };

export function needsRetry(outcome: ItemResult["outcome"], retry: boolean) {
  return outcome === "forgotten" || (retry && outcome === "unanswered");
}

// Validate event relationships before using an imported outcome as learning evidence.
export function validateResponse({
  answer,
  attempts,
  hints,
  outcome,
  revealedAt,
  assessedAt,
  durationMs,
}: Omit<ItemResult, "key">) {
  const attemptedMs = attempts.reduce((sum, a) => sum + a.durationMs, 0);
  const correct = attempts.at(-1)?.correct;
  const stages = hints.length ? hintStages(answer) : [];
  const expected =
    revealedAt !== null
      ? assessedAt === null
        ? "forgotten"
        : "selfAssessed"
      : correct
        ? recallOutcome({ events: hints })
        : "unanswered";
  if (
    expected !== outcome ||
    attemptedMs > durationMs ||
    attempts.slice(0, -1).some((a) => a.correct) ||
    (assessedAt !== null && revealedAt === null) ||
    (correct && revealedAt !== null) ||
    hints.some((hint, i) => hint.level !== stages[i]?.level)
  )
    throw new Error("Invalid response events");
  return {
    attemptedMs,
    clue: stages[hints.length - 1]?.clue ?? "",
    length: stages[0]?.clue.length ?? 0,
    exhausted: hints.length > 0 && hints.length === stages.length,
  };
}

export function retrySummary(primary: PracticeRecord) {
  const { retries } = primary;
  let totalDurationMs = primary.durationMs;
  const remaining = new Set(
    primary.settled
      .filter((r) => needsRetry(r.outcome, false))
      .map((r) => r.key),
  );
  const firstForgotten = remaining.size;
  let retryForgotten = 0;
  for (const retry of retries) {
    totalDurationMs += retry.durationMs;
    for (const { key, outcome } of retry.results) {
      if (!remaining.has(key)) continue;
      if (outcome === "forgotten") retryForgotten++;
      else if (!needsRetry(outcome, true)) remaining.delete(key);
    }
  }
  return {
    firstForgotten,
    totalDurationMs,
    rounds: retries.length,
    retryForgotten,
    recovered: firstForgotten - remaining.size,
    remaining,
  };
}
