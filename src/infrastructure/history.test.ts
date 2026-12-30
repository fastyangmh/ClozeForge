import { Dexie } from "dexie";
import { createPracticeWorkspace } from "../features/practice/persistence";
import { expect, test, afterEach } from "vitest";
import { startPractice } from "../domain/cloze/practice";
import { beginPractice, beginRetry } from "../features/practice/session";
import { Database, LocalLibrary } from "./database";

const db = new Database("history-test");
const library = new LocalLibrary(db);
afterEach(async () => {
  await db.delete({ disableAutoOpen: false });
});

async function sessionFor(
  source = "Redis Kafka 快取 MySQL Git Rust Nginx Vim Swift Java",
) {
  const document = await library.create({ name: "note.md", source });
  return beginPractice(startPractice(document, 0)!);
}

test("repeated settlement stores one event history, clears progress, and excludes submitted text and unanswered items from learning evidence", async () => {
  const session = await sessionFor();
  const [item, other] = session.items;
  session.check(item!, "typed guess", true);
  session.requestHint(item!, 120);
  session.reveal(item!);
  session.check(other!, "unfinished");
  await library.writePractice({ kind: "save", ...session.snapshot()! });
  const report = session.finish()!;
  await Promise.all(
    [1, 2].map(() => library.writePractice({ kind: "complete", report })),
  );
  db.close();
  await db.open();
  expect(await library.readPractice()).toBeNull();
  const history = await library.readHistory();
  expect(history.records).toHaveLength(1);
  expect(history.latest).toEqual(report);
  expect(history.records[0]?.settled).toHaveLength(1);
  expect(history.records[0]?.settled[0]).toMatchObject({
    outcome: "forgotten",
    attempts: [{ correct: false }],
    hints: [{ level: 1, at: 120 }],
  });
  expect(history.forgetting.get(item!.key)).toBe(1);
  expect(JSON.stringify(await db.history.toArray())).not.toMatch(
    /typed guess|unfinished/,
  );
});

test("a failure in the summary write rolls back history and preserves the unfinished snapshot for retry", async () => {
  const session = await sessionFor("Redis");
  session.reveal(session.items[0]!);
  const saved = session.snapshot()!;
  await library.writePractice({ kind: "save", ...saved });
  const report = session.finish()!;
  const fail = () => {
    throw new Error("interrupted");
  };
  db.summaries.hook("creating", fail);
  try {
    await expect(
      library.writePractice({ kind: "complete", report }),
    ).rejects.toThrow("interrupted");
  } finally {
    db.summaries.hook("creating").unsubscribe(fail);
  }
  expect(await db.history.count()).toBe(0);
  expect(await library.readPractice()).toEqual(saved);
  await library.writePractice({ kind: "complete", report });
  expect(await db.history.count()).toBe(1);
  expect(await library.readPractice()).toBeNull();
});

test("rebuilding from permanent events isolates documents and excludes retries, self-assessed corrections and early missing answers from forgetting", async () => {
  const first = await sessionFor();
  const documentId = first.plan.version.documentId;
  const primary = first.items[0]!;
  first.reveal(primary);
  first.reveal(first.items[1]!);
  first.assessCorrect(first.items[1]!);
  const report = first.finish()!;
  await library.writePractice({ kind: "complete", report });
  const retry = beginRetry(first.history)!;
  retry.reveal(retry.items[0]!);
  const retryReport = retry.finish()!;
  await library.writePractice({ kind: "complete", report: retryReport });
  await library.writePractice({ kind: "complete", report });
  const second = beginPractice(first.plan);
  second.check(second.items[0]!, primary.answer);
  await library.writePractice({ kind: "complete", report: second.finish()! });
  const other = await sessionFor("Redis");
  other.reveal(other.items[0]!);
  await library.writePractice({ kind: "complete", report: other.finish()! });
  const rows = await db.summaries.toArray();
  expect(rows).toHaveLength(2);
  expect(await db.summaries.get(documentId)).toMatchObject({
    sessions: 2,
    answered: 3,
    selected: 4,
    counts: { recalled: 1, forgotten: 1, selfAssessed: 1, unanswered: 1 },
    rates: { recalled: 33.33, completion: 75 },
    forgetting: [{ key: primary.key, answer: primary.answer, count: 1 }],
  });
  await db.summaries.clear();
  await library.rebuildSummaries();
  expect(await db.summaries.toArray()).toEqual(rows);
  const history = await library.readHistory();
  expect(history.forgetting.get(primary.key)).toBe(1);
  expect(history.records.find((r) => r.id === report.id)?.retries).toEqual(
    retryReport.retries,
  );
  expect(
    history.records
      .filter((r) => r.documentId === documentId)
      .flatMap((r) => r.settled),
  ).toHaveLength(3);
});

test("discarding a retry cannot remove its original report or a newer version of its history", async () => {
  const session = await sessionFor("Redis");
  session.reveal(session.items[0]!);
  const report = session.finish()!;
  await library.writePractice({ kind: "complete", report });
  const retry = beginRetry(session.history)!;
  await library.writePractice({ kind: "save", ...retry.snapshot()! });
  await library.writePractice({ kind: "complete", report });
  expect(await library.readPractice()).not.toBeNull();
  await library.writePractice({ kind: "discard", id: session.id });
  expect(await library.readPractice()).toBeNull();
  expect((await library.readHistory()).latest).toEqual(report);
});

test("a failed settlement never reaches the workspace totals, retry commits once and reload restores the report", async () => {
  const document = await library.create({ name: "Redis", source: "Redis" });
  const workspace = createPracticeWorkspace(library);
  const session = workspace.start(startPractice(document, 0)!);
  session.reveal(session.items[0]!);
  await workspace.saved();
  const fail = () => {
    throw new Error("Disk full");
  };
  db.history.hook("creating", fail);
  try {
    session.finish();
    await workspace.saved();
    expect(workspace.failure.getState()?.kind).toBe("complete");
    expect(workspace.history.getState().records).toHaveLength(0);
    expect(await library.readPractice()).not.toBeNull();
  } finally {
    db.history.hook("creating").unsubscribe(fail);
  }
  workspace.retry();
  await workspace.saved();
  expect(workspace.history.getState().records).toHaveLength(1);
  const reopened = createPracticeWorkspace(library);
  await reopened.load();
  expect(reopened.history.getState()).toEqual(workspace.history.getState());
  const round = reopened.startRetry()!;
  round.check(round.items[0]!, "Redis");
  round.finish();
  await reopened.saved();
  const history = reopened.history.getState();
  expect(history.records).toHaveLength(1);
  expect(history.latest?.retries[0]?.results[0]?.outcome).toBe("recalled");
  expect(history.statistics.get(document.id)?.counts.forgotten).toBe(1);
});

test("upgrading a paused v2 retry retains the settled first pass even when the retry is discarded", async () => {
  const session = await sessionFor("Redis");
  session.reveal(session.items[0]!);
  const report = session.finish()!;
  const retry = beginRetry(session.history)!;
  retry.pause();
  const { progress, plan } = retry.snapshot()!;
  const { results, durationMs, completedAt, settled, retries } = report;
  const old = new Dexie("upgrade-pending-retry");
  old.version(2).stores({
    preferences: "",
    documents: "id, name, openedAt, sourceLength",
    versions: "id, documentId, &[documentId+revision]",
    plans: "id",
    progress: "id,updatedAt",
  });
  await old.table("documents").bulkPut(await db.documents.toArray());
  await old.table("versions").bulkPut(await db.versions.toArray());
  await old.table("plans").put({ id: session.id, plan });
  await old.table("progress").put({
    ...progress,
    primary: { results, durationMs, completedAt, settled, retries },
  });
  old.close();
  const upgraded = new Database(old.name);
  try {
    const local = new LocalLibrary(upgraded);
    expect((await local.readHistory()).latest).toEqual(report);
    expect((await local.readPractice())?.progress.status).toBe("paused");
    await local.writePractice({ kind: "discard", id: session.id });
    expect((await local.readHistory()).latest).toEqual(report);
    expect(
      (await upgraded.summaries.get(report.documentId))?.counts.forgotten,
    ).toBe(1);
  } finally {
    await upgraded.delete();
  }
});

test("stale snapshots from a second tab cannot revive completed drafts or overwrite newer rounds", async () => {
  const stale = new LocalLibrary(db);
  const first = await sessionFor("Redis");
  first.check(first.items[0]!, "Red");
  const old = first.snapshot()!;
  await library.writePractice({ kind: "save", ...old });
  await stale.readPractice();
  first.reveal(first.items[0]!);
  const report = first.finish()!;
  await library.writePractice({ kind: "complete", report });
  await stale.writePractice({ kind: "save", ...old });
  await stale.writePractice({ kind: "complete", report });
  expect(await library.readPractice()).toBeNull();
  expect(await db.progress.count()).toBe(0);
  const retry = beginRetry(first.history)!;
  const round = retry.snapshot()!;
  await library.writePractice({ kind: "save", ...round });
  await stale.writePractice({ kind: "save", ...old });
  expect(await library.readPractice()).toEqual(round);
  retry.reveal(retry.items[0]!);
  await library.writePractice({ kind: "complete", report: retry.finish()! });
  await stale.writePractice({ kind: "save", ...round });
  expect(await db.progress.count()).toBe(0);
});

test("viewing the source beside the history does not change the Library order", async () => {
  const doc = await library.create({ name: "Cache", source: "Redis" });
  await db.documents.update(doc.id, { openedAt: 1 });
  expect((await library.readDocument(doc.id)).version.source).toBe("Redis");
  expect((await library.list())[0]?.openedAt).toBe(1);
});

test("latest report follows settlement order when the system clock moves backwards", async () => {
  const { plan } = await sessionFor("Redis");
  const first = beginPractice(plan, () => 200);
  first.reveal(first.items[0]!);
  await library.writePractice({ kind: "complete", report: first.finish()! });
  const second = beginPractice(plan, () => 100);
  second.check(second.items[0]!, "Redis");
  await library.writePractice({ kind: "complete", report: second.finish()! });
  const history = await library.readHistory();
  expect(history.latest?.id).toBe(second.id);
  expect(history.records.map((record) => record.completedAt)).toEqual([
    200, 100,
  ]);
});
