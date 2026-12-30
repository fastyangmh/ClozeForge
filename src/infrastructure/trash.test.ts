import { expect, test } from "vitest";
import { Database, LocalLibrary } from "./database";
import { beginPractice } from "../features/practice/session";
import { startPractice } from "../domain/cloze/practice";
import { drawValues, usePreferences } from "../app/preferences";

async function studied(library: LocalLibrary, name: string) {
  const doc = await library.create(
    { name, source: "Producer" },
    {
      ...drawValues(usePreferences.getInitialState()),
      amount: { kind: "all" },
    },
  );
  const session = beginPractice(startPractice(doc, 5)!);
  session.reveal(session.items[0]!);
  await library.writePractice({ kind: "complete", report: session.finish()! });
  return { doc, session };
}

test("Trash hides a Document from all active paths and restores its exact identity and data after backup", async () => {
  const db = new Database();
  const library = new LocalLibrary(db);
  const other = await studied(library, "Other");
  const { doc, session } = await studied(library, "Cache.md");
  await library.favorite(doc.id, true);
  const next = await library.revise(
    doc.version,
    undefined,
    "Producer Producer",
  );
  const paused = beginPractice(startPractice(next, 5)!);
  paused.check(paused.items[0]!, "Pro");
  paused.pause();
  await library.writePractice({ kind: "save", ...paused.snapshot()! });
  await library.writeDraft(next.version, undefined, "new draft");
  const preview = await library.previewRemoval({ kind: "trash", id: doc.id });
  expect(preview.counts).toEqual({
    documents: 1,
    versions: 2,
    sessions: 1,
    unfinished: 1,
    drafts: 1,
  });
  expect(await library.list()).toHaveLength(2);
  await preview.confirm();
  expect(await library.list()).toMatchObject([{ id: other.doc.id }]);
  expect(await library.listTrash()).toMatchObject([
    { id: doc.id, name: "Cache.md" },
  ]);
  expect(
    await library.match({ name: "Cache.md", source: "Producer Producer" }),
  ).toEqual({ kind: "new" });
  await expect(library.readDocument(doc.id)).rejects.toThrow();
  expect(await library.readPractice()).toBeNull();
  const active = await library.readHistory();
  expect(active.latest?.documentId).toBe(other.doc.id);
  expect(active.statistics.has(doc.id)).toBe(false);
  expect(active.forgetting.get(other.session.items[0]!.key)).toBe(1);
  expect(active.forgetting.has(session.items[0]!.key)).toBe(false);
  const copy = new LocalLibrary(new Database("restored"));
  await (await copy.previewBackup(await library.exportBackup())).replace();
  expect(await copy.listTrash()).toMatchObject([{ id: doc.id }]);
  expect(await copy.readPractice()).toBeNull();
  await copy.restoreDocument(doc.id);
  expect(await copy.readDocument(doc.id)).toEqual(next);
  expect(
    (await copy.list()).find((entry) => entry.id === doc.id),
  ).toMatchObject({ favorite: true, draw: { amount: { kind: "all" } } });
  expect((await copy.readHistory()).forgetting.get(session.items[0]!.key)).toBe(
    1,
  );
  expect((await copy.readPractice())?.progress.items[0]?.progress.draft).toBe(
    "Pro",
  );
  expect(await copy.readDraft(doc.id)).toBe("new draft");
});

test("permanent deletion clears every dependent table, guards stale writers and leaves the other Document intact", async () => {
  const db = new Database();
  const library = new LocalLibrary(db);
  const { doc, session } = await studied(library, "A");
  const other = await studied(library, "B");
  const stale = new LocalLibrary(db);
  const paused = beginPractice(startPractice(doc, 1)!);
  const change = { kind: "save" as const, ...paused.snapshot()! };
  await stale.writePractice(change);
  const token = await stale.writeDraft(doc.version, undefined, "draft");
  await (await library.previewRemoval({ kind: "trash", id: doc.id })).confirm();
  await expect(stale.writePractice(change)).rejects.toThrow();
  await expect(
    stale.writeDraft(doc.version, token, "changed"),
  ).rejects.toThrow();
  await expect(
    stale.writePractice({ kind: "complete", report: paused.finish()! }),
  ).rejects.toThrow();
  const purge = await library.previewRemoval({ kind: "purge", id: doc.id });
  expect(purge.counts).toMatchObject({
    documents: 1,
    sessions: 1,
    unfinished: 1,
    drafts: 1,
  });
  await purge.confirm();
  for (const table of db.tables) {
    const values = JSON.stringify(await table.toArray());
    for (const removed of [doc.id, doc.version.id, session.id, paused.id])
      expect(values).not.toContain(removed);
  }
  await expect(stale.writePractice(change)).rejects.toThrow();
  await expect(stale.writeDraft(doc.version, token, "stale")).rejects.toThrow();
  expect(await library.listTrash()).toEqual([]);
  expect((await library.readHistory()).latest?.id).toBe(other.session.id);
  await library.favorite(other.doc.id, true);
  expect((await library.list())[0]?.favorite).toBe(true);
  const recovered = new LocalLibrary(new Database("after-purge"));
  await (await recovered.previewBackup(await library.exportBackup())).replace();
  expect(await recovered.listTrash()).toHaveLength(0);
  const history = await recovered.readHistory();
  expect(history.latest?.id).toBe(other.session.id);
  expect(history.forgetting.get(other.session.items[0]!.key)).toBe(1);
  expect(history.forgetting.has(session.items[0]!.key)).toBe(false);
  expect(await recovered.readPractice()).toBeNull();
});

test("empty trash rejects a stale confirmation and rolls back the entire batch on a dependent write failure", async () => {
  const db = new Database();
  const library = new LocalLibrary(db);
  const { doc: first } = await studied(library, "One");
  const { doc: second } = await studied(library, "Two");
  await (
    await library.previewRemoval({ kind: "trash", id: first.id })
  ).confirm();
  const stale = await library.previewRemoval({ kind: "empty" });
  await (
    await library.previewRemoval({ kind: "trash", id: second.id })
  ).confirm();
  await expect(stale.confirm()).rejects.toThrow();
  const all = await library.previewRemoval({ kind: "empty" });
  expect(all.counts.documents).toBe(2);
  const fail = () => {
    throw new Error("interrupted");
  };
  db.summaries.hook("deleting", fail);
  await expect(all.confirm()).rejects.toThrow("interrupted");
  db.summaries.hook("deleting").unsubscribe(fail);
  expect(await library.listTrash()).toHaveLength(2);
  expect(await db.history.count()).toBe(2);
  await all.confirm();
  expect(await library.listTrash()).toHaveLength(0);
  expect(await db.versions.count()).toBe(0);
  expect(await db.closedRounds.count()).toBe(0);
});

test("a late draft cannot recreate private data after permanent deletion, even from the tab that purged it", async () => {
  const library = new LocalLibrary(new Database());
  const { id, version } = await library.create({
    name: "Draft",
    source: "Data",
  });
  await (await library.previewRemoval({ kind: "trash", id: id })).confirm();
  await (await library.previewRemoval({ kind: "purge", id: id })).confirm();
  await expect(
    library.writeDraft(version, undefined, "private"),
  ).rejects.toThrow();
  expect(await library.readDraft(id)).toBeUndefined();
});

test("purging another Document does not disable an unrelated tab's pending saves", async () => {
  const db = new Database(),
    library = new LocalLibrary(db),
    tab = new LocalLibrary(db);
  const { id } = await library.create({ name: "Gone", source: "Redis" });
  const doc = await tab.create({ name: "Other", source: "Redis" });
  const session = beginPractice(startPractice(doc, 8)!);
  await tab.writePractice({ kind: "save", ...session.snapshot()! });
  const token = await tab.writeDraft(doc.version, undefined, "edit");
  await (await library.previewRemoval({ kind: "trash", id: id })).confirm();
  await (await library.previewRemoval({ kind: "purge", id: id })).confirm();
  session.pause();
  await Promise.all([
    tab.writePractice({ kind: "save", ...session.snapshot()! }),
    tab.writeDraft(doc.version, token, "another edit"),
  ]);
  expect(await tab.readDraft(doc.id)).toBe("another edit");
  expect((await tab.readPractice())?.progress.id).toBe(session.id);
});

test("incremental history cannot substitute a purged session for another tab's settlement", async () => {
  const db = new Database(),
    tab = new LocalLibrary(db),
    owner = new LocalLibrary(db);
  const { doc } = await studied(tab, "A");
  const before = await tab.readHistory();
  await (await owner.previewRemoval({ kind: "trash", id: doc.id })).confirm();
  await (await owner.previewRemoval({ kind: "purge", id: doc.id })).confirm();
  const { doc: b } = await studied(owner, "B");
  const { doc: c } = await studied(tab, "C");
  const after = await tab.readHistory(before);
  expect(after.records.map((row) => row.documentId)).toEqual([b.id, c.id]);
});
