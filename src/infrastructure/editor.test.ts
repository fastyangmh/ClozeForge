import { expect, test } from "vitest";
import { Database, LocalLibrary } from "./database";

test("an editor draft survives reopening and backup, and only an explicit changed save creates a revision", async () => {
  const db = new Database();
  const library = new LocalLibrary(db);
  const first = await library.create({
    name: "README.md",
    source: "Redis\r\n",
  });
  await library.favorite(first.id, true);
  const token = await library.writeDraft(first.version, undefined, "Kafka");
  db.close();
  await db.open();
  const copy = new LocalLibrary(db);
  expect(await copy.readDraft(first.id)).toBe("Kafka");
  expect(await copy.readDocument(first.id)).toEqual(first);
  const backup = await copy.exportBackup();
  const restored = new LocalLibrary(new Database("other"));
  await (await restored.previewBackup(backup)).replace();
  expect(await restored.readDraft(first.id)).toBe("Kafka");
  const next = await copy.revise(first.version, token, "Kafka");
  expect(next).toMatchObject({
    id: first.id,
    version: { revision: 2, source: "Kafka" },
  });
  expect(await copy.readDraft(first.id)).toBeUndefined();
  expect(
    await copy.revise(next.version, undefined, "Kafka", {
      rename: { name: "other.md", previousName: "README.md" },
    }),
  ).toEqual(next);
  expect(await copy.list()).toMatchObject([
    {
      id: first.id,
      favorite: true,
      name: "other.md",
      sourceLength: 5,
      excerpt: "Kafka",
    },
  ]);
  expect(await db.versions.count()).toBe(2);
  expect(await db.versions.get(first.version.id)).toEqual(first.version);
});

test("a stale save, a reimport over a draft or a write failure cannot displace the last local copy", async () => {
  const db = new Database();
  const library = new LocalLibrary(db);
  const { id, version } = await library.create({
    name: "test",
    source: "Alpha",
  });
  const token = await library.writeDraft(version, undefined, "Bravo");
  await expect(library.revise(version, undefined, "Charlie")).rejects.toThrow();
  await expect(
    library.writeDraft(version, undefined, "Delta"),
  ).rejects.toThrow();
  const fail = () => {
    throw new Error("quota");
  };
  db.versions.hook("creating", fail);
  await expect(library.revise(version, token, "Echo")).rejects.toThrow("quota");
  db.versions.hook("creating").unsubscribe(fail);
  expect(await library.readDraft(id)).toBe("Bravo");
  expect(await library.readDocument(id)).toEqual({ id, version });
  await library.revise(version, token, "Echo");
  await expect(library.revise(version, undefined, "Foxtrot")).rejects.toThrow();
  await expect(
    library.writeDraft(version, undefined, "Golf"),
  ).rejects.toThrow();
});

test("a replaced library rejects pending editor writes and forged draft links", async () => {
  const db = new Database();
  const library = new LocalLibrary(db);
  const { version, id } = await library.create({
    name: "Cache",
    source: "Redis",
  });
  const tab = new LocalLibrary(db);
  await tab.readEditor(id);
  const backup = await library.exportBackup();
  await (await library.previewBackup(backup)).replace();
  await expect(tab.writeDraft(version, undefined, "stale")).rejects.toThrow();
  const draft = { documentId: id, versionId: version.id, source: "changed" };
  for (const editorDrafts of [
    [draft, draft],
    [{ ...draft, versionId: "absent" }],
    [{ ...draft, documentId: "absent" }],
  ])
    await expect(
      library.previewBackup(
        JSON.stringify({ ...JSON.parse(backup), editorDrafts }),
      ),
    ).rejects.toThrow();
  expect(await library.readDraft(id)).toBeUndefined();
});

test("a backup cannot point to an old revision and block the next save", async () => {
  const library = new LocalLibrary(new Database());
  const { version } = await library.create({ name: "Cache", source: "Redis" });
  await library.revise(version, undefined, "Kafka");
  const data = JSON.parse(await library.exportBackup());
  data.documents[0].versionId = version.id;
  await expect(library.previewBackup(JSON.stringify(data))).rejects.toThrow();
});
