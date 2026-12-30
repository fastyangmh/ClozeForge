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
