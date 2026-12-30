import { beginPractice } from "../features/practice/session";
import { startPractice } from "../domain/cloze/practice";
import { preferenceValues, usePreferences } from "../app/preferences";
import { afterEach, beforeEach, expect, test } from "vitest";
import { Database, LocalLibrary } from "./database";

const db = new Database("library-test");
const library = new LocalLibrary(db);
beforeEach(async () => {
  await db.open();
});
afterEach(async () => {
  await db.delete();
});

test("an imported copy keeps its own identity and immutable version after renaming, favoriting and reopening the database", async () => {
  const source = "# 快取\r\n\r\nRedis\n";
  const original = await library.create({ name: "cache.md", source: source });
  expect(original.id).not.toBe(original.version.id);
  expect(original.version.documentId).toBe(original.id);
  await library.rename(original.id, "Local cache");
  await library.favorite(original.id, true);
  db.close();
  await db.open();
  expect(db.verno).toBe(10);
  const saved = await library.open(original.id);
  expect(saved.version).toEqual(original.version);
  expect(Object.isFrozen(saved.version)).toBe(true);
  expect(await library.list()).toMatchObject([
    {
      id: original.id,
      name: "Local cache",
      favorite: true,
      versionId: original.version.id,
    },
  ]);
});

test("two chosen same-name copies have separate identities and exact matches require equal source", async () => {
  const first = await library.create({ name: "note.md", source: "Redis" });
  const second = await library.create({ name: "note.md", source: "Kafka" });
  expect(first.id).not.toBe(second.id);
  expect(first.version.id).not.toBe(second.version.id);
  expect(await library.match({ name: "note.md", source: "Kafka" })).toEqual({
    kind: "exact",
    id: second.id,
  });
  expect(await library.match({ name: "note.md", source: "Other" })).toEqual({
    kind: "name",
  });
  expect(await library.match({ name: "new.md", source: "Redis" })).toEqual({
    kind: "source",
  });
  expect(await library.match({ name: "new.md", source: "Other" })).toEqual({
    kind: "new",
  });
  await library.rename(second.id, "Queue");
  expect((await library.open(first.id)).version.source).toBe("Redis");
  expect((await library.list()).map((d) => d.name).sort()).toEqual([
    "Queue",
    "note.md",
  ]);
});

test("failed version creation rolls back its metadata and invalid targets do not create rows", async () => {
  const fail = () => {
    throw new Error("Interrupted");
  };
  db.versions.hook("creating", fail);
  try {
    await expect(
      library.create({ name: "note.md", source: "test" }),
    ).rejects.toThrow("Interrupted");
  } finally {
    db.versions.hook("creating").unsubscribe(fail);
  }
  expect(await library.list()).toEqual([]);
  await expect(library.open("missing")).rejects.toThrow();
  await expect(library.rename("missing", " ")).rejects.toThrow();
  await expect(library.favorite("missing", true)).rejects.toThrow();
});

test("language, theme and the practice defaults survive a database reopen without serializing actions", async () => {
  const values = preferenceValues(usePreferences.getInitialState());
  const next = {
    ...values,
    theme: "dark",
    language: "zh-TW",
    grading: { ...values.grading, strict: true },
  } as const;
  await library.savePreferences(next);
  db.close();
  await db.open();
  expect(await library.loadPreferences()).toEqual(next);
});

test("an import can share a name with one copy and content with a different copy", async () => {
  await library.create({ name: "one.md", source: "Redis" });
  await library.create({ name: "two.md", source: "Kafka" });
  expect(await library.match({ name: "one.md", source: "Kafka" })).toEqual({
    kind: "both",
  });
});

test("a change to one grading flag preserves a different change from another tab", async () => {
  const initial = preferenceValues(usePreferences.getInitialState());
  const first = { ...initial, grading: { ...initial.grading, trim: false } };
  const second = {
    ...initial,
    grading: { ...initial.grading, ignoreCase: false },
  };
  await library.savePreferences(first, initial);
  await library.savePreferences(second, initial);
  expect((await library.loadPreferences())?.grading).toMatchObject({
    trim: false,
    ignoreCase: false,
  });
});

test("save progress against a single immutable plan, then remove it on discard", async () => {
  const document = await library.create({ name: "cache", source: "Redis" });
  const session = beginPractice(startPractice(document, 5)!, () => 100);
  const item = session.items[0]!;
  await library.writePractice({ kind: "save", ...session.snapshot()! });
  session.requestHint(item, 100);
  session.check(item, "Red");
  session.pause();
  await library.writePractice({ kind: "save", ...session.snapshot()! });
  db.close();
  await db.open();
  expect(await db.plans.count()).toBe(1);
  const saved = await library.readPractice();
  expect(saved).toEqual(session.snapshot());
  expect(saved!.plan.version.id).toBe(document.version.id);
  await library.writePractice({ kind: "discard", id: session.id });
  expect(await library.readPractice()).toBeNull();
  expect(await db.plans.count()).toBe(0);
  expect(await library.list()).toHaveLength(1);
});

test("ignoring a Practice Item survives reopen, belongs to one Document and Cloze Type, and can be undone", async () => {
  const copy = { name: "cache.md", source: "Redis Redis." };
  const a = await library.create(copy);
  const b = await library.create(copy);
  const word = startPractice(a, 1)!.items[0]!;
  await library.setIgnored(a.id, word.key, true);
  db.close();
  await db.open();
  expect(await library.readIgnored(b.id)).toEqual([]);
  expect(
    (await library.list()).find((d) => d.id === a.id)?.ignoredKeys,
  ).toEqual([word.key]);
  const ignoredKeys = await library.readIgnored(a.id);
  expect(
    startPractice(a, 2, {
      ignoredKeys,
      rules: [{ kind: "include", enabled: true, pattern: "Redis", flags: "u" }],
    }),
  ).toBeNull();
  expect(
    startPractice(a, 2, {
      ignoredKeys,
      rules: [{ kind: "extract", enabled: true, pattern: "Redis", flags: "u" }],
    })?.items[0],
  ).toMatchObject({ answer: "Redis", type: "custom" });
  await expect(library.setIgnored(b.id, word.key, true)).rejects.toThrow();
  await library.setIgnored(a.id, word.key, false);
  expect(await library.readIgnored(a.id)).toEqual([]);
});
