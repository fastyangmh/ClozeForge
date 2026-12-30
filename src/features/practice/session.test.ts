import { expect, test } from "vitest";
import { createDocument } from "../../domain/document/document";
import { redrawPractice, startPractice } from "../../domain/cloze/practice";
import { beginPractice, beginRetry } from "./session";

test("Hint Events are recorded once per distinct stage and the complete answer earns Assisted", () => {
  const plan = startPractice(createDocument("note", "API API"), 0)!;
  const session = beginPractice(plan);
  const item = session.items[0]!;
  session.check(item, "A");
  for (const at of [10, 20, 30, 40, 50]) session.requestHint(item, at);
  const progress = item.progress.getState();
  expect(progress.draft).toBe("A");
  expect(progress.errors).toBe(0);
  expect(progress.hints.events).toEqual([
    { at: 10, level: 1 },
    { at: 20, level: 2 },
    { at: 30, level: 4 },
  ]);
  expect(progress.hints.clue).toBe("AP_");
  expect(progress.hints.exhausted).toBe(true);
  expect(session.completed.getState()).toBe(0);
  expect(session.check(item, "I", true)).toBe(false);
  expect(session.check(item, "API")).toBe(true);
  expect(item.progress.getState().outcome).toBe("assisted");
  expect(item.progress.getState().errors).toBe(1);
  expect(session.completed.getState()).toBe(1);
});

test("mistakes without Hint Events still earn Recalled and a resolved item refuses hints", () => {
  const session = beginPractice(
    startPractice(createDocument("note", "Consumer"), 1)!,
  );
  const item = session.items[0]!;
  session.check(item, "Co", true);
  session.check(item, "Consumer");
  session.requestHint(item, 20);
  expect(item.progress.getState().outcome).toBe("recalled");
  expect(item.progress.getState().hints.events).toHaveLength(0);
});

function timedPractice(source: string, now: () => number) {
  const plan = startPractice(createDocument("doc", source), 0)!;
  const session = beginPractice(plan, now);
  return { session, item: session.items[0]! };
}

test("only submitted Attempts and focused time count toward Recalled after two corrections", () => {
  let at = 1000;
  const { session, item } = timedPractice("Redis", () => at);
  expect(item.progress.getState().outcome).toBe("unanswered");
  session.focus(item);
  at += 200;
  session.check(item, "Re");
  expect(item.progress.getState().attempts).toHaveLength(0);
  session.submit();
  at += 400;
  session.check(item, "Redi", true);
  session.blur(item);
  at += 1000;
  session.focus(item);
  at += 100;
  session.check(item, "Redis");
  const state = item.progress.getState();
  expect(state.outcome).toBe("recalled");
  expect(state.durationMs).toBe(700);
  expect(state.attempts).toEqual([
    { at: 1200, correct: false, durationMs: 200 },
    { at: 1600, correct: false, durationMs: 400 },
    { at: 2700, correct: true, durationMs: 100 },
  ]);
  expect(state.draft).toBe("");
  expect(state.errors).toBe(2);
});

test("a Reveal without a submission defaults to Forgotten and can be Self-assessed correct exactly once", () => {
  let at = 700;
  const { session, item } = timedPractice("Redis Redis", () => at);
  session.assessCorrect(item);
  expect(item.progress.getState().outcome).toBe("unanswered");
  session.reveal(item);
  expect(item.progress.getState().outcome).toBe("forgotten");
  expect(item.progress.getState().revealedAt).toBe(700);
  expect(session.completed.getState()).toBe(1);
  at = 900;
  session.assessCorrect(item);
  at = 1200;
  session.assessCorrect(item);
  session.reveal(item);
  session.requestHint(item, at);
  session.check(item, "Redis");
  expect(item.progress.getState()).toMatchObject({
    outcome: "selfAssessed",
    attempts: [],
    revealedAt: 700,
    assessedAt: 900,
    hints: { events: [] },
  });
  expect(session.completed.getState()).toBe(1);
});

test("correcting a revealed answer preserves prior Hint Events and submitted Attempts without storing text", () => {
  let at = 0;
  const { session, item } = timedPractice("Redis", () => at);
  session.focus(item);
  session.requestHint(item, 100);
  at = 200;
  session.check(item, "other", true);
  at = 300;
  session.reveal(item);
  at = 400;
  session.assessCorrect(item);
  expect(item.progress.getState()).toMatchObject({
    outcome: "selfAssessed",
    draft: "",
    durationMs: 300,
    hints: { events: [{ at: 100, level: 1 }] },
    attempts: [{ correct: false, at: 200, durationMs: 200 }],
    revealedAt: 300,
    assessedAt: 400,
  });
  expect(JSON.stringify(item.progress.getState())).not.toContain("other");
});

test("after revealing a different item, the original item can be self-assessed without altering the other outcome", () => {
  const session = beginPractice(
    startPractice(
      createDocument(
        "test",
        "Redis Kafka Git Vim Java Rust Docker MySQL Postgres Nginx",
      ),
      0,
    )!,
  );
  const first = session.items[0]!,
    second = session.items[1]!;
  session.reveal(first);
  session.reveal(second);
  session.assessCorrect(first);
  expect(first.progress.getState().outcome).toBe("selfAssessed");
  expect(second.progress.getState().outcome).toBe("forgotten");
  expect(session.completed.getState()).toBe(2);
});

test("finishing early settles just the answered primary result once and leaves the other item Unanswered", () => {
  let at = 20;
  const plan = startPractice(
    createDocument(
      "doc",
      "Redis Kafka Git Vim Java Rust Docker MySQL Postgres Nginx",
    ),
    0,
  )!;
  const session = beginPractice(plan, () => at);
  const [first, second] = session.items;
  session.reveal(first!);
  session.check(second!, "secret draft");
  expect(session.history.getState().records).toHaveLength(0);
  at = 3050;
  const report = session.finish()!;
  expect(session.lifecycle.getState().status).toBe("completed");
  expect(report.durationMs).toBe(3030);
  expect(report.results.map((row) => row.outcome)).toEqual([
    "forgotten",
    "unanswered",
  ]);
  expect(report.settled.map((row) => row.answer)).toEqual(["Redis"]);
  expect(JSON.stringify(report.results)).not.toContain("secret draft");
  expect(second!.progress.getState().draft).toBe("");
  session.assessCorrect(first!);
  session.reveal(second!);
  session.finish();
  session.discard();
  expect(session.lifecycle.getState().status).toBe("completed");
  expect(session.history.getState().records).toHaveLength(1);
  expect(session.history.getState().latest).toEqual(report);
  expect(session.history.getState().records[0]).not.toHaveProperty("plan");
  expect(session.history.getState().forgetting.get(first!.key)).toBe(1);
  expect(first!.progress.getState().outcome).toBe("forgotten");
  expect(second!.progress.getState().outcome).toBe("unanswered");
});

test("Paused sessions keep progress but accrue no time or learning effects until resumed and finished", () => {
  let at = 100;
  const { session, item } = timedPractice("Redis", () => at);
  session.focus(item);
  session.check(item, "Re");
  at = 500;
  session.pause();
  expect(session.lifecycle.getState().status).toBe("paused");
  session.reveal(item);
  session.check(item, "Redis");
  session.requestHint(item, 600);
  expect(item.progress.getState().draft).toBe("Re");
  expect(item.progress.getState().hints.events).toHaveLength(0);
  expect(session.history.getState().records).toHaveLength(0);
  at = 8500;
  session.resume();
  session.focus(item);
  at = 9100;
  session.check(item, "Redis");
  expect(session.history.getState().records).toHaveLength(0);
  const report = session.finish()!;
  expect(report.durationMs).toBe(1000);
  expect(report.results[0]?.durationMs).toBe(1000);
  expect(report.results[0]?.outcome).toBe("recalled");
});

test("discarding a paused session clears all progress and can never settle it", () => {
  const { session, item } = timedPractice("Redis", () => 200);
  session.requestHint(item, 100);
  session.check(item, "Re", true);
  session.pause();
  session.discard();
  session.resume();
  expect(session.finish()).toBeNull();
  expect(session.lifecycle.getState().status).toBe("discarded");
  expect(session.history.getState().records).toHaveLength(0);
  expect(item.progress.getState()).toMatchObject({
    draft: "",
    errors: 0,
    attempts: [],
    hints: { events: [] },
  });
});

test("Retry Rounds reuse the original occurrences and history, without settling again", () => {
  const { session, item } = timedPractice(
    "Redis Redis Kafka Java Docker Ubuntu Server Nginx Linux",
    () => 10,
  );
  const { history } = session;
  expect(beginRetry(history)).toBeNull();
  session.reveal(item);
  const other = session.items[1]!;
  session.reveal(other);
  session.assessCorrect(other);
  const primary = session.finish()!;
  const first = beginRetry(history)!;
  expect(first.retry?.number).toBe(1);
  expect(first.plan.version).toBe(primary.plan.version);
  expect(first.items.map((i) => i.key)).toEqual([item.key]);
  expect(first.positions).toBe(2);
  first.reveal(first.items[0]!);
  first.finish();
  expect(first.finish()).toBeNull();
  const second = beginRetry(history)!;
  expect(second.retry?.number).toBe(2);
  second.check(second.items[0]!, item.answer);
  const report = second.finish()!;
  expect(report.settled).toEqual(primary.settled);
  expect(report.plan).toBe(primary.plan);
  expect(report.retries.map((r) => r.results[0]?.outcome)).toEqual([
    "forgotten",
    "recalled",
  ]);
  expect(beginRetry(history)).toBeNull();
  const { records, forgetting } = history.getState();
  expect(forgetting.get(item.key)).toBe(1);
  expect(records).toHaveLength(1);
  expect(records[0]?.settled).toBe(primary.settled);
  expect(records[0]?.retries).toEqual(report.retries);
  expect(records[0]).not.toHaveProperty("plan");
});

test("discarding a retry preserves the previous report and a fresh draw records an independent session", () => {
  const { session, item } = timedPractice("Redis", () => 10);
  session.reveal(item);
  const primary = session.finish();
  const retry = beginRetry(session.history)!;
  retry.check(retry.items[0]!, item.answer);
  retry.discard();
  expect(session.history.getState().latest).toBe(primary);
  const fresh = beginPractice(
    redrawPractice(session.plan, 81)!,
    () => 20,
    session.history,
  );
  expect(fresh.plan.seed).toBe(81);
  expect(fresh.retry).toBeNull();
  fresh.check(fresh.items[0]!, item.answer);
  expect(fresh.finish()?.retries).toEqual([]);
  expect(session.history.getState().records).toHaveLength(2);
  expect(beginRetry(session.history)).toBeNull();
});

test("additional rounds keep unanswered items and remove assisted and self-assessed recoveries", () => {
  const { session } = timedPractice(
    "Redis Kafka Git Vim Java Rust Docker MySQL Postgres Nginx PHP SSH DNS Python HTML",
    () => 10,
  );
  for (const item of session.items) session.reveal(item);
  session.finish();
  const first = beginRetry(session.history)!;
  const [assisted, corrected, skipped] = first.items;
  first.requestHint(assisted!, 20);
  first.check(assisted!, assisted!.answer);
  first.reveal(corrected!);
  first.assessCorrect(corrected!);
  first.finish();
  const second = beginRetry(session.history)!;
  expect(second.items.map((i) => i.key)).toEqual([skipped!.key]);
  const report = second.finish()!;
  expect(report.retries[0]?.results.map((r) => r.outcome)).toEqual([
    "assisted",
    "selfAssessed",
    "unanswered",
  ]);
  expect(report.retries[1]?.results[0]?.hints).toEqual([]);
  expect(report.settled.every((r) => r.outcome === "forgotten")).toBe(true);
});

test("a stale retry cannot overwrite a later settlement", () => {
  const { session, item } = timedPractice("Redis", () => 10);
  session.reveal(item);
  session.finish();
  const stale = beginRetry(session.history)!;
  const fresh = beginPractice(session.plan, () => 40, session.history).finish();
  expect(stale.finish()).toBeNull();
  expect(session.history.getState().latest).toBe(fresh);
});
