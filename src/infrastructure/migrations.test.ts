import Dexie from "dexie";
import fixture from "../../test/library-v2.json";
import { drawValues, usePreferences } from "../app/preferences";
import { itemKey } from "../domain/cloze/identity";
import { restorePractice } from "../features/practice/session";
import { test, expect } from "vitest";
import { version } from "../../package.json";
import { Database, LocalLibrary } from "./database";
import { startPractice } from "../domain/cloze/practice";
import { beginPractice } from "../features/practice/session";

test("new exports distinguish the producer, store, transfer contract, draw and review versions", async () => {
  const db = new Database(),
    library = new LocalLibrary(db);
  const doc = await library.create({ name: "Cache", source: "Node.js" });
  const session = beginPractice(startPractice(doc, 2)!, () => 123);
  session.check(session.items[0]!, "unretained", true);
  session.pause();
  await library.writePractice({ kind: "save", ...session.snapshot()! });
  const exported = await library.exportBackup();
  const data = JSON.parse(exported);
  expect(data).toMatchObject({
    formatVersion: 3,
    appVersion: version,
    schemaVersion: db.verno,
    clozeEngineVersion: 2,
    reviewAlgorithmVersion: 1,
    plans: [{ engineVersion: 2 }],
  });
  expect(exported).not.toContain("unretained");
  const copy = new LocalLibrary(new Database("copy"));
  for (const invalid of [
    { formatVersion: 4 },
    { schemaVersion: -1 },
    { reviewAlgorithmVersion: 2 },
    { clozeEngineVersion: 3 },
    { clozeEngineVersion: 1 },
    { reviewAlgorithmVersion: undefined },
    { preferences: { ...data.preferences, rules: undefined } },
    { editorDrafts: undefined },
  ]) {
    await expect(
      copy.previewBackup(JSON.stringify({ ...data, ...invalid })),
    ).rejects.toThrow();
  }
  await (await copy.previewBackup(exported)).replace();
  expect(await copy.readPractice()).toEqual(session.snapshot());
});

async function legacy(name: string) {
  const old = new Dexie(name);
  old.version(2).stores({
    preferences: "",
    documents: "id, name, openedAt, sourceLength",
    versions: "id, documentId, &[documentId+revision]",
    plans: "id",
    progress: "id,updatedAt",
  });
  // Rows generated with the v2 snapshot code (217ccf4). The selected Word
  // deliberately ends before .js to simulate a different tokenizer.
  await old.table("preferences").put(fixture.preferences, "defaults");
  for (const key of ["documents", "versions", "plans", "progress"] as const)
    await old.table(key).add(fixture[key]);
  old.close();
  return {
    old,
    items: fixture.plans.plan.items,
    session: fixture.plans,
    doc: fixture.documents,
  };
}
test("v2 upgrade keeps actual token boundaries, partial retry and exact replay through a fresh profile", async () => {
  const { items, doc, session } = await legacy("legacy");
  const db = new Database("legacy"),
    library = new LocalLibrary(db);
  expect(await library.loadPreferences()).toMatchObject({
    mode: "random",
    clozeType: "word",
    amount: { kind: "percent", value: 20 },
    theme: "dark",
  });
  expect(await library.readPractice()).toMatchObject({
    plan: {
      items,
      engineVersion: 1,
      ignoredKeys: [],
      target: 1,
      shortfall: null,
    },
    progress: {
      id: session.id,
      primary: { documentId: doc.id },
      items: [{ progress: { draft: "No" } }],
    },
  });
  const exported = await library.exportBackup();
  expect(JSON.parse(exported).progress[0].items[0].progress.draft).toBe("No");
  const fresh = new LocalLibrary(new Database("fresh"));
  await (await fresh.previewBackup(exported)).replace();
  const saved = (await fresh.readPractice())!;
  expect(saved.plan.items).toEqual(items);
  expect(
    (await fresh.readHistory()).statistics.get(doc.id)?.counts.forgotten,
  ).toBe(1);
  const resumed = restorePractice(saved);
  resumed.resume();
  resumed.check(resumed.items[0]!, "Node");
  await fresh.writePractice({ kind: "complete", report: resumed.finish()! });
  const history = await fresh.readHistory();
  expect(history.latest?.retries[0]?.results[0]?.outcome).toBe("recalled");
  const replay = beginPractice(history.latest!.plan);
  expect(replay.plan.items[0]?.occurrences).toEqual(items[0]?.occurrences);
  expect(history.statistics.get(doc.id)?.counts.forgotten).toBe(1);
});

test("an interrupted upgrade keeps the complete v2 schema and source records available for another attempt", async () => {
  const { old, session } = await legacy("interrupted");
  const broken = new Database(old.name);
  let writes = 0;
  broken.summaries.hook("creating", () => {
    // The second rebuild happens in the latest migration, after the v3 recovery.
    if (++writes === 2) throw new Error("quota");
  });
  await expect(broken.open()).rejects.toThrow();
  expect(writes).toBe(2);
  broken.close();
  await old.open();
  expect(old.backendDB().version).toBe(20);
  expect(old.backendDB().objectStoreNames.contains("history")).toBe(false);
  expect(await old.table("progress").get(session.id)).toMatchObject({
    items: [{ progress: { draft: "No" } }],
  });
  old.close();
  const recovered = new LocalLibrary(new Database(old.name));
  expect((await recovered.readHistory()).latest?.id).toBe(session.id);
  expect((await recovered.readPractice())?.plan.items[0]?.answer).toBe("Node");
});

test("restore preview totals include trash, archived and ignored items, rules, revisions and partial edits", async () => {
  const db = new Database(),
    library = new LocalLibrary(db);

  const doc = await library.create(
    { name: "Queue", source: "Producer" },
    {
      ...drawValues(usePreferences.getInitialState()),
      rules: [{ enabled: true, kind: "include", pattern: "Prod", flags: "i" }],
    },
  );
  const key = itemKey(doc.id, "word", "Producer");
  await library.setIgnored(doc.id, key, true);
  const revised = await library.revise(doc.version, undefined, "Consumer", {
    archivedKeys: [key],
  });
  await library.writeDraft(revised.version, undefined, "Edit");
  await (await library.previewRemoval({ kind: "trash", id: doc.id })).confirm();
  const raw = await library.exportBackup("pending");
  const fresh = new LocalLibrary(new Database("copy"));
  const preview = await fresh.previewBackup(raw);
  expect(preview.incoming).toMatchObject({
    documents: 1,
    versions: 2,
    trashed: 1,
    archived: 1,
    ignored: 1,
    editorDrafts: 1,
    pasted: 1,
  });
  await preview.replace();
  const again = await fresh.previewBackup(raw);
  expect(again.current).toEqual(preview.incoming);
  expect(await fresh.listTrash()).toEqual(await library.listTrash());
  expect(await fresh.readDraft(doc.id)).toBe("Edit");
  await fresh.restoreDocument(doc.id);
  expect(await fresh.readDocument(doc.id)).toEqual(revised);
  expect(await fresh.readIgnored(doc.id)).toEqual([key]);
});

test("inconsistent metadata, impossible engine combinations or leaked submitted text do not reach Replace", async () => {
  const library = new LocalLibrary(new Database());
  const doc = await library.create({ name: "Note", source: "Redis" });
  const session = beginPractice(startPractice(doc, 2)!);
  session.check(session.items[0]!, "wrong", true);
  session.pause();
  await library.writePractice({ kind: "save", ...session.snapshot()! });
  const raw = await library.exportBackup();
  const data = JSON.parse(raw);
  for (const mutate of [
    () => (data.documents[0].excerpt = "other"),
    () =>
      Object.assign(data.plans[0], {
        engineVersion: 1,
        target: 2,
        shortfall: "context",
      }),
    () =>
      Object.assign(data.plans[0], {
        engineVersion: 1,
        ignoredKeys: [itemKey(doc.id, "word", "other")],
      }),
    () => (data.draftDraw = drawValues(usePreferences.getInitialState())),
    () =>
      (data.plans[0].rules = [
        { enabled: true, kind: "extract", pattern: "[", flags: "" },
      ]),
    () => {
      data.plans[0].engineVersion = 1;
      data.plans[0].amount = { kind: "all" };
    },
    () =>
      (data.progress[0].items[0].progress.attempts[0].text = "submitted text"),
    () => (data.progress[0].items[0].progress.draft = "wrong"),
  ]) {
    Object.assign(data, JSON.parse(raw));
    delete data.draftDraw;
    mutate();
    await expect(library.previewBackup(JSON.stringify(data))).rejects.toThrow();
  }
  expect(await library.readDocument(doc.id)).toEqual(doc);
});

test("first schema notes without excerpts can be moved via new and legacy backups", async () => {
  const original = new Dexie("first");
  original.version(1).stores({
    preferences: "",
    documents: "id, name, openedAt, sourceLength",
    versions: "id, documentId, &[documentId+revision]",
  });
  const doc = { ...fixture.documents, excerpt: undefined };
  await original.table("documents").add(doc);
  await original.table("versions").add(fixture.versions);
  original.close();
  const library = new LocalLibrary(new Database("first"));
  expect(await library.list()).toEqual([fixture.documents]);
  const fresh = new LocalLibrary(new Database("fresh"));
  const data = JSON.parse(await library.exportBackup());
  await (await fresh.previewBackup(JSON.stringify(data))).replace();
  expect(await fresh.list()).toEqual([fixture.documents]);
  data.documents = [doc];
  const legacyData = {
    ...data,
    formatVersion: 1,
    reminders: undefined,
    schemaVersion: undefined,
    reviewAlgorithmVersion: undefined,
    clozeEngineVersion: undefined,
  };
  await (await fresh.previewBackup(JSON.stringify(legacyData))).replace();
  expect(await fresh.list()).toEqual([fixture.documents]);
  await expect(fresh.previewBackup(JSON.stringify(data))).rejects.toThrow();
});

test("early schema 2 incorrect drafts lose submitted text but preserve attempts and another session's unfinished draft", async () => {
  const { old } = await legacy("early");
  await old.open();
  const progress = fixture.earlier;
  await old.table("plans").add({ ...fixture.plans, id: progress.id });
  await old.table("progress").add(progress);
  old.close();
  const db = new Database(old.name);
  const library = new LocalLibrary(db);
  expect((await db.progress.get("earlier"))?.items[0]?.progress).toMatchObject({
    incorrect: true,
    draft: "",
    errors: 1,
  });
  const result = await library.exportBackup();
  expect(result).not.toContain("old guess");
  const fresh = new Database("fresh");
  await (await new LocalLibrary(fresh).previewBackup(result)).replace();
  expect(
    (await fresh.progress.get("earlier"))?.items[0]?.progress.attempts,
  ).toHaveLength(1);
  expect((await fresh.progress.get("session"))?.items[0]?.progress.draft).toBe(
    "No",
  );
});

test("an early backup with a submitted draft is sanitized before an upgraded re-export", async () => {
  const { old } = await legacy("archive");
  await old.open();
  await old.table("plans").add({ ...fixture.plans, id: "earlier" });
  await old.table("progress").add(fixture.earlier);
  old.close();
  const source = new LocalLibrary(new Database("archive"));
  const data = JSON.parse(await source.exportBackup());
  data.progress[0].items[0].progress.draft = "old guess";
  const legacyData = {
    ...data,
    formatVersion: 1,
    reminders: undefined,
    schemaVersion: undefined,
    reviewAlgorithmVersion: undefined,
    clozeEngineVersion: undefined,
  };
  const fresh = new LocalLibrary(new Database("fresh"));
  await (await fresh.previewBackup(JSON.stringify(legacyData))).replace();
  expect(await fresh.exportBackup()).not.toContain("old guess");
});

test("a paste edited after preview cannot be lost during replacement", async () => {
  const { createWorkspace } = await import("../app/workspace");
  const local = new LocalLibrary(new Database("local"));
  const workspace = createWorkspace(local);
  await workspace.load();
  workspace.edit("First note");
  const preview = await workspace.previewBackup(await local.exportBackup());
  expect(preview.current.pasted).toBe(1);
  workspace.edit("Changed note");
  await expect(workspace.replaceBackup(preview)).rejects.toThrow(
    "Paste changed",
  );
  expect(workspace.state.getState().note).toBe("Changed note");
});
