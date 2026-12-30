import { expect, test } from "vitest";
import { beginPractice } from "../features/practice/session";
import { startPractice } from "../domain/cloze/practice";
import { Database, LocalLibrary } from "./database";

test("pruning keeps the latest, five other revisions and every completed or paused reference, even after restore", async () => {
  const db = new Database();
  const library = new LocalLibrary(db);
  const first = await library.create({ name: "Book", source: "Producer" });
  const other = await library.create({ name: "Other", source: "Other" });
  const completed = beginPractice(startPractice(first, 1)!);
  completed.reveal(completed.items[0]!);
  await library.writePractice({
    kind: "complete",
    report: completed.finish()!,
  });
  const second = await library.revise(first.version, undefined, "Kafka");
  const paused = beginPractice(startPractice(second, 2)!);
  paused.check(paused.items[0]!, "Ka");
  paused.pause();
  await library.writePractice({ kind: "save", ...paused.snapshot()! });
  let latest = second;
  for (let i = 3; i <= 14; i++)
    latest = await library.revise(latest.version, undefined, "Redis " + i);
  const revisions = async () =>
    (await db.versions.where("documentId").equals(first.id).toArray())
      .map((v) => v.revision)
      .sort((a, b) => a - b);
  expect(await revisions()).toEqual([1, 2, 9, 10, 11, 12, 13, 14]);
  expect(await library.readDocument(other.id)).toEqual(other);
  const copy = new LocalLibrary(new Database("restored"));
  await (await copy.previewBackup(await library.exportBackup())).replace();
  expect((await copy.readHistory()).latest?.plan.version).toEqual(
    first.version,
  );
  expect((await copy.readPractice())?.plan.version).toEqual(second.version);
  await library.writePractice({ kind: "discard", id: paused.id });
  expect(await revisions()).toEqual([1, 9, 10, 11, 12, 13, 14]);
});

test("replay can transfer the only reference to a pruned revision without leaving a dangling backup", async () => {
  const library = new LocalLibrary(new Database());
  const original = await library.create({ name: "Book", source: "Producer" });
  const plan = startPractice(original, 12)!;
  const session = beginPractice(plan);
  await library.writePractice({ kind: "save", ...session.snapshot()! });
  let doc = original;
  for (let i = 0; i < 7; i++)
    doc = await library.revise(doc.version, undefined, "Other " + i);
  const replay = beginPractice(plan);
  await Promise.all([
    library.writePractice({ kind: "discard", id: session.id }),
    library.writePractice({ kind: "save", ...replay.snapshot()! }),
  ]);
  const copy = new LocalLibrary(new Database("restored"));
  await (await copy.previewBackup(await library.exportBackup())).replace();
  expect((await copy.readPractice())?.plan.version).toEqual(original.version);
});

test("backup checks source spans across line endings and preserves legacy CRLF history in a new LF review", async () => {
  const library = new LocalLibrary(new Database());
  const source = "Producer\r\nsends.\n\nProducer\nsends.";
  const doc = await library.create({ name: "Book", source });
  const plan = startPractice(doc, 2, { clozeType: "sentence" })!;
  const original = plan.items[0]!;
  expect(original.occurrences).toHaveLength(2);
  const session = beginPractice(plan);
  session.reveal(session.items[0]!);
  await library.writePractice({ kind: "complete", report: session.finish()! });
  const raw = await library.exportBackup();
  await library.previewBackup(raw);
  const legacy = JSON.parse(raw);
  const key = JSON.stringify([doc.id, "sentence", original.answer]);
  legacy.plans[0].items[0].key = key;
  legacy.history[0].results[0].key = key;
  const copy = new LocalLibrary(new Database("copy"));
  await (await copy.previewBackup(JSON.stringify(legacy))).replace();
  const next = await copy.revise(doc.version, undefined, "Producer\nsends.");
  const history = await copy.readHistory();
  const review = startPractice(
    next,
    4,
    { mode: "weakness", clozeType: "sentence", weakOnly: true },
    { records: history.records },
  )!;
  expect(review.items[0]?.answer).toBe("Producer\nsends");
  expect(history.forgetting.get(review.items[0]!.key)).toBe(1);
  expect(history.statistics.get(doc.id)?.forgetting[0]?.answer).toBe(
    original.answer,
  );
  expect(history.latest?.plan.items[0]?.answer).toBe("Producer\r\nsends");
});

test("two old Sentence keys that differ only by newline keep separate replay spans and one primary forgetting per session", async () => {
  const { rankWeakness } = await import("../domain/learning/weakness");
  const library = new LocalLibrary(new Database());
  const source = "Producer\r\nsends.\n\nProducer\nsends.";
  const doc = await library.create({ name: "Book", source });
  const current = startPractice(doc, 2, {
    clozeType: "sentence",
    amount: { kind: "all" },
  })!;
  const original = current.items[0]!;
  const items = original.occurrences.map((occurrence, index) => {
    const answer = index === 0 ? original.answer : "Producer\nsends";
    return {
      ...original,
      key: JSON.stringify([doc.id, "sentence", answer]),
      answer,
      occurrences: [occurrence],
    };
  });
  for (let i = 0; i < 2; i++) {
    const session = beginPractice({ ...current, target: 2, items });
    for (const item of session.items) session.reveal(item);
    await library.writePractice({
      kind: "complete",
      report: session.finish()!,
    });
  }
  const fresh = new LocalLibrary(new Database("fresh"));
  await (await fresh.previewBackup(await library.exportBackup())).replace();
  const history = await fresh.readHistory();
  expect(history.latest?.plan.items).toEqual(items);
  expect(history.latest?.results).toHaveLength(2);
  expect(history.statistics.get(doc.id)?.forgetting).toEqual([
    { key: original.key, count: 2, answer: original.answer },
  ]);
  expect(rankWeakness(doc.id, history.records, 7)).toMatchObject([
    {
      key: original.key,
      forgettingCount: 2,
      recent: ["forgotten", "forgotten"],
    },
  ]);
});
