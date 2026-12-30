import { createHistory } from "./session";
import { vi, afterEach } from "vitest";
import { createPracticeWorkspace, type PracticeWrite } from "./persistence";
import { expect, test } from "vitest";
import { createDocument } from "../../domain/document/document";
import { startPractice } from "../../domain/cloze/practice";
import { beginPractice, beginRetry, restorePractice } from "./session";

function plan() {
  return startPractice(
    createDocument(
      "doc",
      "Redis Kafka 快取 MySQL Git Rust Nginx Vim Swift Java\n\n快取",
    ),
    0,
  )!;
}

test("resume the same Document Version, selected spans, occurrence, partial Chinese answer and hint without charging the interruption", () => {
  let at = 100;
  const session = beginPractice(plan(), () => at);
  const [first, second] = session.items;
  session.check(first!, "Redis");
  session.focus(second!, 1);
  at = 400;
  session.requestHint(second!, at);
  session.check(second!, "快");
  at = 600;
  const saved = structuredClone(session.snapshot()!);
  at = 9000;
  const restored = restorePractice(saved, () => at);
  expect(restored.plan).toEqual(session.plan);
  expect(Object.isFrozen(restored.plan.version)).toBe(true);
  expect(restored.id).toBe(session.id);
  expect(restored.completed.getState()).toBe(1);
  expect(restored.active.getState().answer).toBe("快取");
  expect(restored.focusedOccurrence()).toBe(1);
  expect(restored.lifecycle.getState()).toEqual({
    status: "paused",
    durationMs: 500,
  });
  const active = restored.active.getState();
  expect(active.progress.getState()).toMatchObject({
    draft: "快",
    durationMs: 500,
    focusedAt: null,
    composing: false,
    hints: { events: [{ level: 1, at: 400 }] },
  });
  at = 12000;
  restored.resume();
  restored.focus(active);
  at = 12200;
  restored.check(active, "快取");
  const report = restored.finish()!;
  expect(report.results.map((r) => r.outcome)).toEqual([
    "recalled",
    "assisted",
  ]);
  expect(report.durationMs).toBe(700);
  expect(report.results[1]?.durationMs).toBe(700);
  expect(restored.snapshot()).toBeNull();
});

test("time off the Practice screen never accumulates, even with repeated hide notifications", () => {
  let at = 10;
  const session = beginPractice(plan(), () => at);
  const first = session.items[0]!;
  session.focus(first);
  at = 110;
  session.setVisible(false);
  at = 200;
  session.setVisible(false);
  expect(session.snapshot()?.progress.durationMs).toBe(100);
  at = 9000;
  session.setVisible(true);
  session.focus(first);
  at = 9040;
  session.setVisible(true);
  at = 9100;
  session.pause();
  at = 10000;
  session.setVisible(true);
  expect(session.snapshot()?.progress).toMatchObject({
    durationMs: 200,
    status: "paused",
  });
  session.resume();
  const report = session.finish()!;
  expect(report.durationMs).toBe(200);
  expect(report.results[0]?.durationMs).toBe(200);
});

test("resuming a second retry preserves the first round and the primary forgetting", () => {
  const session = beginPractice(plan());
  session.reveal(session.items[0]!);
  session.finish();
  const retry = beginRetry(session.history)!;
  retry.reveal(retry.items[0]!);
  retry.finish();
  const next = beginRetry(session.history)!;
  next.check(next.items[0]!, "Re");
  const resumed = restorePractice(structuredClone(next.snapshot()!));
  expect(resumed.id).toBe(session.id);
  expect(resumed.retry?.number).toBe(2);
  expect(resumed.items).toHaveLength(1);
  resumed.resume();
  resumed.check(resumed.items[0]!, "Redis");
  const report = resumed.finish()!;
  expect(report.retries.map((round) => round.results[0]?.outcome)).toEqual([
    "forgotten",
    "recalled",
  ]);
  expect(report.results.map((result) => result.outcome)).toEqual([
    "forgotten",
    "unanswered",
  ]);
  expect(resumed.history.getState().forgetting.get(session.items[0]!.key)).toBe(
    1,
  );
});

afterEach(() => {
  vi.useRealTimers();
});

function tracking() {
  const changes: PracticeWrite[] = [];
  const storage = {
    openPractice: async () => null,
    openRetry: async () => {
      throw new Error("No settled session");
    },
    readHistory: async () => createHistory().getState(),
    writePractice: async (change: PracticeWrite) => {
      changes.push(change);
    },
  };
  const workspace = createPracticeWorkspace(storage);
  const session = workspace.start(plan());
  return { session, workspace, changes, storage };
}

test("unresolved drafts debounce for 500 ms of inactivity and navigation and pause flush immediately", async () => {
  vi.useFakeTimers();
  const { session, workspace, changes } = tracking();
  const item = session.items[1]!;
  session.focus(item);
  await workspace.saved();
  const count = changes.length;
  session.check(item, "快");
  await vi.advanceTimersByTimeAsync(400);
  session.check(item, "快取中");
  await vi.advanceTimersByTimeAsync(499);
  expect(changes).toHaveLength(count);
  await vi.advanceTimersByTimeAsync(1);
  expect(changes).toHaveLength(count + 1);
  expect(changes.at(-1)).toMatchObject({
    kind: "save",
    progress: { items: [{}, { progress: { draft: "快取中" } }] },
  });
  session.check(item, "快");
  session.setVisible(false);
  await workspace.saved();
  expect(changes.at(-1)).toMatchObject({
    kind: "save",
    progress: { items: [{}, { progress: { draft: "快" } }] },
  });
  session.setVisible(true);
  session.check(item, "改");
  session.pause();
  await workspace.saved();
  expect(changes.at(-1)).toMatchObject({
    kind: "save",
    progress: { status: "paused", items: [{}, { progress: { draft: "改" } }] },
  });
  session.discard();
  await vi.advanceTimersByTimeAsync(600);
  expect(changes.at(-1)).toEqual({ kind: "discard", id: session.id });
});

test("attempts, Hint Events, Reveal and assessment are durable before any draft timer", async () => {
  vi.useFakeTimers();
  const { session, workspace, changes } = tracking();
  const item = session.items[0]!;
  const latest = async () => {
    await workspace.saved();
    const last = changes.at(-1);
    if (last?.kind !== "save") throw new Error("No progress");
    return last.progress.items[0]!.progress;
  };
  session.check(item, "incorrect", true);
  expect((await latest()).attempts).toHaveLength(1);
  session.requestHint(item, 12);
  expect((await latest()).hints.events).toHaveLength(1);
  session.reveal(item);
  expect(await latest()).toMatchObject({ outcome: "forgotten", draft: "" });
  session.assessCorrect(item);
  expect((await latest()).outcome).toBe("selfAssessed");
  session.check(session.items[1]!, "快取");
  await workspace.saved();
  expect(changes.at(-1)).toMatchObject({
    progress: { items: [{}, { progress: { outcome: "recalled" } }] },
  });
  session.finish();
  await vi.advanceTimersByTimeAsync(600);
  expect(changes.at(-1)?.kind).toBe("complete");
  expect(JSON.stringify(changes.at(-1))).not.toContain("incorrect");
});

test("failed writes expose the latest portable draft for export and can be retried", async () => {
  const { session, workspace, storage } = tracking();
  await workspace.saved();
  const write = vi
    .spyOn(storage, "writePractice")
    .mockRejectedValueOnce(new Error("full"));
  session.requestHint(session.items[0]!, 100);
  await workspace.saved();
  expect(workspace.failure.getState()).toBeTruthy();
  session.check(session.items[1]!, "快");
  expect(workspace.recovery()).toMatchObject({
    kind: "save",
    progress: { items: [{}, { progress: { draft: "快" } }] },
  });
  workspace.retry();
  await workspace.saved();
  expect(workspace.failure.getState()).toBeNull();
  expect(write).toHaveBeenCalledTimes(2);
  session.discard();
});

test("an earlier pending event never delays handing the navigation draft to IndexedDB", async () => {
  const { session, workspace, storage, changes } = tracking();
  await workspace.saved();
  let finish!: () => void;
  const earlier = new Promise<void>((resolve) => {
    finish = resolve;
  });
  vi.spyOn(storage, "writePractice").mockReturnValueOnce(earlier);
  session.requestHint(session.items[0]!, 1);
  session.check(session.items[0]!, "Re");
  session.setVisible(false);
  const saved = changes.at(-1);
  finish();
  await workspace.saved();
  expect(saved).toMatchObject({
    kind: "save",
    progress: { items: [{ progress: { draft: "Re" } }, {}] },
  });
});

test("a failed save can never be retried or exported once discard is confirmed", async () => {
  const { session, workspace, storage, changes } = tracking();
  await workspace.saved();
  vi.spyOn(storage, "writePractice").mockRejectedValueOnce(new Error("full"));
  session.requestHint(session.items[0]!, 10);
  await workspace.saved();
  session.discard();
  const recovery = workspace.recovery();
  workspace.retry();
  await workspace.saved();
  expect(changes.at(-1)?.kind).toBe("discard");
  expect(recovery).toBeNull();
});

test("an old failed discard does not prevent export or debounce of a newer draft", async () => {
  vi.useFakeTimers();
  const { session, workspace, storage } = tracking();
  await workspace.saved();
  const write = vi
    .spyOn(storage, "writePractice")
    .mockRejectedValue(new Error("full"));
  session.discard();
  const next = workspace.start(plan());
  await workspace.saved();
  next.check(next.items[0]!, "Re");
  expect(workspace.recovery()).toMatchObject({
    kind: "save",
    progress: { id: next.id, items: [{ progress: { draft: "Re" } }, {}] },
  });
  write.mockResolvedValueOnce(undefined);
  workspace.retry();
  await workspace.saved();
  expect(workspace.failure.getState()?.kind).toBe("discard");
  next.check(next.items[0]!, "Red");
  workspace.retry();
  await vi.advanceTimersByTimeAsync(500);
  expect(write.mock.calls.at(-1)?.[0]).toMatchObject({
    kind: "save",
    progress: { id: next.id, items: [{ progress: { draft: "Red" } }, {}] },
  });
});

test("submitted text stays out of progress and recovery but later unfinished edits are resumable", async () => {
  const { session, workspace, storage, changes } = tracking();
  await workspace.saved();
  session.check(session.items[0]!, "a private guess", true);
  await workspace.saved();
  expect(JSON.stringify(changes.at(-1))).not.toContain("a private guess");
  vi.spyOn(storage, "writePractice").mockRejectedValueOnce(new Error("full"));
  session.requestHint(session.items[0]!, 1);
  await workspace.saved();
  expect(JSON.stringify(workspace.recovery())).not.toContain("a private guess");
  session.check(session.items[0]!, "partial");
  expect(session.snapshot()?.progress.items[0]?.progress.draft).toBe("partial");
  session.discard();
});

test("a quota alert stays visible until retry actually commits the latest progress", async () => {
  const { session, workspace, storage } = tracking();
  await workspace.saved();
  let commit!: () => void;
  const delayed = new Promise<void>((resolve) => {
    commit = resolve;
  });
  vi.spyOn(storage, "writePractice")
    .mockRejectedValueOnce(new Error("quota"))
    .mockReturnValueOnce(delayed);
  session.requestHint(session.items[0]!, 1);
  await workspace.saved();
  workspace.retry();
  expect(workspace.failure.getState()?.kind).toBe("save");
  expect(workspace.recovery()).toBeTruthy();
  commit();
  await workspace.saved();
  expect(workspace.failure.getState()).toBeNull();
});
