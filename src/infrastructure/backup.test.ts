import { afterEach, expect, test } from "vitest";
import { Database, LocalLibrary } from "./database";
import {
  beginPractice,
  beginRetry,
  restorePractice,
} from "../features/practice/session";
import { startPractice } from "../domain/cloze/practice";
import { usePreferences, preferenceValues } from "../app/preferences";
import { version } from "../../package.json";

const source = new Database("source");
const destination = new Database("destination");
const first = new LocalLibrary(source);
const second = new LocalLibrary(destination);
afterEach(async () => {
  await Promise.all(
    [source, destination].map((db) => db.delete({ disableAutoOpen: false })),
  );
});

async function fixture() {
  const doc = await first.create({
    name: "Example.md",
    source: "# 筆記\r\n\r\nRe**dis** and Redis",
  });
  await first.favorite(doc.id, true);
  const defaults = preferenceValues(usePreferences.getInitialState());
  await first.savePreferences({
    ...defaults,
    language: "zh-TW",
    theme: "dark",
    grading: { ...defaults.grading, strict: true },
    stopWords: { english: false, chinese: true },
  });
  const session = beginPractice(startPractice(doc, 31)!);
  session.check(session.items[0]!, "private guess", true);
  session.requestHint(session.items[0]!, 100);
  session.reveal(session.items[0]!);
  const report = session.finish()!;
  await first.writePractice({ kind: "complete", report });
  const retry = beginRetry(session.history)!;
  retry.focus(retry.items[0]!, 1);
  retry.check(retry.items[0]!, "Re");
  retry.pause();
  await first.writePractice({ kind: "save", ...retry.snapshot()! });
  return { doc, report };
}

test("a versioned plaintext export includes preferences, rule settings, snapshots and history without submitting guesses or trusting a saved tree", async () => {
  const { doc, report } = await fixture();
  const text = await first.exportBackup("unsaved note");
  const data = JSON.parse(text);
  expect(data).toMatchObject({
    format: "ClozeForge",
    formatVersion: 1,
    appVersion: version,
    exportedAt: expect.any(String),
    documents: [{ id: doc.id, favorite: true }],
    versions: [doc.version],
    plans: [
      {
        id: report.id,
        versionId: doc.version.id,
        items: report.plan.items,
        engineVersion: 1,
      },
    ],
    preferences: {
      language: "zh-TW",
      theme: "dark",
      grading: { strict: true },
      stopWords: { english: false },
    },
    draft: "unsaved note",
    progress: [{ id: report.id, items: [{ progress: { draft: "Re" } }] }],
    history: [{ id: report.id, results: report.results }],
  });
  expect(new Date(data.exportedAt).toISOString()).toBe(data.exportedAt);
  expect(text).not.toMatch(/private guess|"tree":|"summaries":/);
});

test("preview checks the format and nested data before exposing a Replace action", async () => {
  await fixture();
  await second.create({ name: "Keep", source: "local" });
  const before = await second.list();
  const raw = await first.exportBackup();
  const data = JSON.parse(raw);
  for (const invalid of [
    "not json",
    "null",
    JSON.stringify({ ...data, formatVersion: 2 }),
    JSON.stringify({ ...data, format: "other" }),
    JSON.stringify({ ...data, preferences: { language: "unknown" } }),
    JSON.stringify({
      ...data,
      plans: [{ ...data.plans[0], engineVersion: 3 }],
    }),
    JSON.stringify({ ...data, exportedAt: "bad date" }),
    JSON.stringify({
      ...data,
      history: [{ ...data.history[0], results: [{ answer: "wrong" }] }],
    }),
  ]) {
    await expect(second.previewBackup(invalid)).rejects.toThrow();
  }
  const preview = await second.previewBackup(raw);
  expect(preview.incoming).toEqual({
    documents: 1,
    versions: 1,
    sessions: 1,
    unfinished: 1,
  });
  expect(preview.current).toEqual({
    documents: 1,
    versions: 1,
    sessions: 0,
    unfinished: 0,
  });
  expect(await second.list()).toEqual(before);
});

test("dangling references, duplicate identities, mismatched occurrences and bad retry outcomes never reach preview", async () => {
  await fixture();
  await second.create({ name: "Keep", source: "local" });
  const raw = await first.exportBackup();
  const before = await second.list();
  const data = JSON.parse(raw);
  for (const mutate of [
    () => (data.documents[0].versionId = "missing"),
    () => data.documents.push(data.documents[0]),
    () => (data.versions[0].documentId = "other"),
    () => (data.versions[0].source = "changed"),
    () => data.plans[0].items[0].occurrences[0].spans[0].end++,
    () =>
      data.plans[0].items[0].occurrences.push(
        data.plans[0].items[0].occurrences[0],
      ),
    () => (data.plans[0].items[0].key = "wrong"),
    () => (data.progress[0].items[0].key = "other"),
    () => (data.progress[0].focus = 9),
    () => (data.progress[0].retry = false),
    () => (data.progress[0].items[0].progress.incorrect = true),
    () => (data.history[0].results[0].outcome = "recalled"),
    () => (data.history[0].results = []),
    () => (data.history[0].id = "dangling"),
    () => (data.history[0].documentId = "dangling"),
    () =>
      data.history[0].retries.push({
        results: [],
        durationMs: 0,
        completedAt: 1,
      }),
    () => (data.history = []),
    () => (data.plans = []),
  ]) {
    Object.assign(data, JSON.parse(raw));
    mutate();
    await expect(second.previewBackup(JSON.stringify(data))).rejects.toThrow();
  }
  expect(await second.list()).toEqual(before);
});

test("Replace restores into a different library, retaining exact replay and retry state and rebuilding summaries", async () => {
  const { doc, report } = await fixture();
  const raw = await first.exportBackup("pending paste");
  const preview = await second.previewBackup(raw);
  expect(await second.list()).toEqual([]);
  expect(await preview.replace()).toBe("pending paste");
  destination.close();
  await destination.open();
  expect(await second.list()).toEqual(await first.list());
  expect(await second.loadPreferences()).toEqual(await first.loadPreferences());
  expect(await second.readHistory()).toEqual(await first.readHistory());
  expect((await second.readHistory()).latest?.plan).toEqual(report.plan);
  expect((await destination.summaries.get(doc.id))?.counts.forgotten).toBe(1);
  const saved = await second.readPractice();
  expect(saved).toEqual(await first.readPractice());
  const session = restorePractice(saved!);
  session.resume();
  expect(session.active.getState().progress.getState().draft).toBe("Re");
  expect(session.focusedOccurrence()).toBe(1);
  session.check(session.items[0]!, "Redis");
  await second.writePractice({ kind: "complete", report: session.finish()! });
  expect(
    (await second.readHistory()).latest?.retries[0]?.results[0]?.outcome,
  ).toBe("recalled");
  expect(await second.readPractice()).toBeNull();
  expect((await first.readHistory()).latest?.retries).toHaveLength(0);
});

test("an interrupted Replace rolls back every table, including prior progress, preferences and history", async () => {
  await fixture();
  const destinationDoc = await second.create({ name: "Keep", source: "Local" });
  const plan = startPractice(destinationDoc, 0)!;
  const settled = beginPractice(plan);
  settled.reveal(settled.items[0]!);
  await second.writePractice({ kind: "complete", report: settled.finish()! });
  await second.savePreferences({
    ...preferenceValues(usePreferences.getInitialState()),
    theme: "light",
  });
  const active = beginPractice(plan);
  active.check(active.items[0]!, "Loc");
  await second.writePractice({ kind: "save", ...active.snapshot()! });
  const history = await second.readHistory(),
    progress = await second.readPractice();
  const preview = await second.previewBackup(await first.exportBackup());
  const fail = () => {
    throw new Error("quota");
  };
  destination.summaries.hook("creating", fail);
  try {
    await expect(preview.replace()).rejects.toThrow("quota");
  } finally {
    destination.summaries.hook("creating").unsubscribe(fail);
  }
  expect(await second.readHistory()).toEqual(history);
  expect(await second.readPractice()).toEqual(progress);
  expect((await second.loadPreferences())?.theme).toBe("light");
  expect(await second.readDocument(destinationDoc.id)).toEqual(destinationDoc);
  expect(await second.list()).toHaveLength(1);
  await preview.replace();
  expect(await second.list()).toEqual(await first.list());
  expect(await second.readHistory()).toEqual(await first.readHistory());
});

test("if another document arrives after preview the stale Replace action cannot silently remove it", async () => {
  const preview = await second.previewBackup(await first.exportBackup());
  const added = await second.create({ name: "Keep", source: "Concurrent" });
  await expect(preview.replace()).rejects.toThrow();
  expect(await second.list()).toHaveLength(1);
  expect(await second.open(added.id)).toEqual(added);
});

test("the open workspace replaces its scratch note, preferences, active progress and reports together without flushing the displaced session later", async () => {
  const { createWorkspace } = await import("../app/workspace");
  const { report } = await fixture();
  const sender = createWorkspace(first);
  await sender.load();
  sender.edit("unfinished paste");
  const receiver = createWorkspace(second);
  const old = await second.create({ name: "Old", source: "Other" });
  await receiver.load();
  const displaced = receiver.practice.start(startPractice(old, 0)!);
  displaced.check(displaced.items[0]!, "Oth");
  const preview = await receiver.previewBackup(await sender.exportBackup());
  expect(preview.current.unfinished).toBe(1);
  await receiver.replaceBackup(preview);
  expect(receiver.state.getState().note).toBe("unfinished paste");
  expect(receiver.practice.history.getState().latest).toEqual(report);
  expect(receiver.practice.current.getState()?.id).toBe(report.id);
  expect(usePreferences.getState().theme).toBe("dark");
  displaced.pause();
  await receiver.practice.saved();
  expect((await second.readPractice())?.progress.id).toBe(report.id);
  expect(await destination.progress.count()).toBe(1);
});
