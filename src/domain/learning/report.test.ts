import { expect, test } from "vitest";
import { type PracticeOutcome } from "./response";
import { retrySummary, settle, summarize, type ItemResult } from "./report";

function result(outcome: PracticeOutcome, index: number): ItemResult {
  const correct = outcome === "assisted" || outcome === "recalled";
  return {
    key: String(index),
    answer: "Word" + index,
    outcome,
    attempts: correct ? [{ at: 3, durationMs: 2, correct: true }] : [],
    hints: outcome === "assisted" ? [{ at: 1, level: 1 }] : [],
    revealedAt:
      outcome === "forgotten" || outcome === "selfAssessed" ? 4 : null,
    assessedAt: outcome === "selfAssessed" ? 5 : null,
    durationMs: 5,
  };
}

test("Independent Recall Rate uses 18 answered items while completion uses all 20", () => {
  const outcomes: PracticeOutcome[] = [
    ...Array<"recalled">(10).fill("recalled"),
    ...Array<"assisted">(4).fill("assisted"),
    ...Array<"forgotten">(3).fill("forgotten"),
    "selfAssessed",
    "unanswered",
    "unanswered",
  ];
  const report = summarize(outcomes.map(result));
  expect(report.answered).toBe(18);
  expect(report.rates).toEqual({
    recalled: 55.56,
    assisted: 22.22,
    forgotten: 16.67,
    selfAssessed: 5.56,
    completion: 90,
    firstAttempt: 55.56,
    hintUse: 22.22,
  });
  expect(report.weak.map((item) => item.answer)).toEqual([
    "Word10",
    "Word11",
    "Word12",
    "Word13",
    "Word14",
    "Word15",
    "Word16",
  ]);
});

test("with no answers the selected items give zero completion and undefined answer rates", () => {
  expect(summarize([result("unanswered", 0)]).rates).toEqual({
    recalled: null,
    assisted: null,
    forgotten: null,
    selfAssessed: null,
    completion: 0,
    firstAttempt: null,
    hintUse: null,
  });
  expect(summarize([]).rates.completion).toBeNull();
});

test("reveals retain hint use and corrections retain independent recall without first-attempt credit", () => {
  const corrected = result("recalled", 0);
  corrected.attempts = [
    { at: 1, durationMs: 1, correct: false },
    ...corrected.attempts,
  ];
  const hints = [{ at: 1, level: 1 }];
  const report = summarize([
    corrected,
    { ...result("selfAssessed", 1), hints },
    { ...result("forgotten", 2), hints },
    { ...result("unanswered", 3), hints },
    result("recalled", 4),
  ]);
  expect(report.rates).toMatchObject({
    recalled: 50,
    firstAttempt: 25,
    hintUse: 50,
    forgotten: 25,
    selfAssessed: 25,
    completion: 80,
  });
});

test("a forgotten primary, forgotten retry and recalled retry record one recovery and preserve the first pass", () => {
  const primary = settle(
    [result("forgotten", 0), result("selfAssessed", 1)],
    20,
    100,
  );
  const before = summarize(primary.results);
  const retry = {
    results: [result("forgotten", 0)],
    completedAt: 200,
    durationMs: 20,
  };
  const recovery = {
    ...retry,
    completedAt: 300,
    results: [result("recalled", 0)],
  };
  expect(retrySummary({ ...primary, retries: [retry, recovery] })).toEqual({
    firstForgotten: 1,
    totalDurationMs: 60,
    rounds: 2,
    retryForgotten: 1,
    recovered: 1,
    remaining: new Set(),
  });
  expect(primary.settled.map((r) => r.outcome)).toEqual([
    "forgotten",
    "selfAssessed",
  ]);
  expect(summarize(primary.results)).toEqual(before);
});
