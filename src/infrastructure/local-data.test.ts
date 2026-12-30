import { test, expect, vi } from "vitest";
import { Database, LocalLibrary } from "./database";
import { beginPractice } from "../features/practice/session";
import { startPractice } from "../domain/cloze/practice";
import { backupDue } from "../domain/document/backup";

const day = 86400000;
test("30 days from first Document or confirmed full export, even after purge, opt-out and re-enabling", async () => {
  const db = new Database();
  const library = new LocalLibrary(db);
  const clock = vi.spyOn(Date, "now").mockReturnValue(day);
  try {
    const first = await library.create({ name: "Note", source: "Redis" });
    clock.mockReturnValue(day * 5);
    await library.create({ name: "Two", source: "Kafka" });
    await (
      await library.previewRemoval({ kind: "trash", id: first.id })
    ).confirm();
    await (await library.previewRemoval({ kind: "empty" })).confirm();
    const before = await library.backupSchedule();
    expect(backupDue(before, day * 31 - 1)).toBe(false);
    expect(backupDue(before, day * 31)).toBe(true);
    await library.exportBackup();
    expect(await library.backupSchedule()).toEqual(before);
    await library.changeBackupSchedule({ enabled: false });
    expect(backupDue(await library.backupSchedule(), day * 31)).toBe(false);
    clock.mockReturnValue(day * 35);
    await library.changeBackupSchedule({ enabled: true });
    expect(backupDue(await library.backupSchedule(), day * 35)).toBe(true);
    await library.changeBackupSchedule({ lastExport: 35 * day });
    await library.changeBackupSchedule({ lastExport: 34 * day });
    const later = await new LocalLibrary(db).backupSchedule();
    expect(backupDue(later, 65 * day - 1)).toBe(false);
    expect(backupDue(later, 65 * day)).toBe(true);
  } finally {
    clock.mockRestore();
  }
});

test("only the reminder preference travels to another origin, and confirming a download during preview keeps Replace possible", async () => {
  const a = new LocalLibrary(new Database("a"));
  await a.changeBackupSchedule({ enabled: false });
  await a.changeBackupSchedule({ lastExport: 1000 });
  const raw = await a.exportBackup();
  expect(raw).not.toContain("lastExport");
  const b = new LocalLibrary(new Database("b"));
  const preview = await b.previewBackup(raw);
  await b.changeBackupSchedule({ lastExport: 2000 });
  await preview.replace();
  expect(await b.backupSchedule()).toMatchObject({
    enabled: false,
    lastExport: 2000,
  });
  const fresh = new LocalLibrary(new Database("fresh"));
  await (await fresh.previewBackup(raw)).replace();
  expect(await fresh.backupSchedule()).toMatchObject({
    enabled: false,
    lastExport: null,
  });
});

test("erase guards against stale confirmation and removes every user record together while retiring old writers", async () => {
  const db = new Database();
  const owner = new LocalLibrary(db),
    other = new LocalLibrary(db);
  await owner.changeBackupSchedule({ enabled: false });
  const doc = await other.create({ name: "Book", source: "Redis" });
  const session = beginPractice(startPractice(doc, 5)!);
  session.reveal(session.items[0]!);
  await other.writePractice({ kind: "complete", report: session.finish()! });
  const paused = beginPractice(session.plan);
  await other.writePractice({ kind: "save", ...paused.snapshot()! });
  await other.writeDraft(doc.version, undefined, "unsaved");
  const preview = await owner.previewErase();
  await other.rename(doc.id, "New");
  await expect(preview.erase()).rejects.toThrow();
  expect(await db.documents.count()).toBe(1);
  await (await owner.previewRemoval({ kind: "trash", id: doc.id })).confirm();
  const fresh = await owner.previewErase();
  expect(fresh.counts).toMatchObject({
    trashed: 1,
    unfinished: 1,
    sessions: 1,
    editorDrafts: 1,
  });
  await fresh.erase();
  for (const table of db.tables)
    if (table.name !== "replacements")
      expect(await table.count(), table.name).toBe(0);
  await expect(other.changeBackupSchedule({ enabled: true })).rejects.toThrow();
  await expect(other.create({ name: "Old", source: "old" })).rejects.toThrow();
  await expect(
    other.writePractice({ kind: "save", ...paused.snapshot()! }),
  ).rejects.toThrow();
  expect(await db.progress.count()).toBe(0);
});

test("erasure while a backup is still being parsed also retires the stale Replace action", async () => {
  const analysis = await import("./analysis");
  const db = new Database();
  const old = new LocalLibrary(db),
    current = new LocalLibrary(db);
  await old.create({ name: "Old", source: "Remove this" });
  const file = await old.exportBackup();
  const read = analysis.analyzeBackup;
  let start!: () => void, finish!: () => void;
  const entered = new Promise<void>((resolve) => {
    start = resolve;
  });
  const release = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const spy = vi
    .spyOn(analysis, "analyzeBackup")
    .mockImplementationOnce(async (text, signal) => {
      start();
      await release;
      return read(text, signal);
    });
  try {
    const restore = old
      .previewBackup(file)
      .then((preview) => preview.replace());
    await entered;
    await (await current.previewErase()).erase();
    finish();
    await expect(restore).rejects.toThrow();
    expect(await db.documents.count()).toBe(0);
  } finally {
    spy.mockRestore();
  }
});

test("an interrupted erasure leaves every record and generation intact", async () => {
  const db = new Database();
  const library = new LocalLibrary(db);
  await library.create({ name: "Note", source: "Redis" });
  await library.changeBackupSchedule({ enabled: false });
  const before = await library.exportBackup();
  const preview = await library.previewErase();
  db.backups.hook("deleting", () => {
    throw new Error("interrupted");
  });
  await expect(preview.erase()).rejects.toThrow();
  expect(await db.replacements.count()).toBe(0);
  expect({
    ...JSON.parse(await library.exportBackup()),
    exportedAt: null,
  }).toEqual({ ...JSON.parse(before), exportedAt: null });
});

test("format 3 carries the reminder switch explicitly while format 2 still imports with the original default", async () => {
  const library = new LocalLibrary(new Database());
  const latest = JSON.parse(await library.exportBackup());
  expect(latest).toMatchObject({ formatVersion: 3, reminders: true });
  delete latest.reminders;
  await expect(library.previewBackup(JSON.stringify(latest))).rejects.toThrow();
  await library.changeBackupSchedule({ enabled: false });
  latest.formatVersion = 2;
  await (await library.previewBackup(JSON.stringify(latest))).replace();
  expect((await library.backupSchedule()).enabled).toBe(true);
});
