import { beforeEach, afterEach, expect, test } from "vitest";
import { Database, LocalLibrary } from "./database";
import {
  beginPractice,
  beginRetry,
  restorePractice,
} from "../features/practice/session";
import { itemKey, startPractice } from "../domain/cloze/practice";
import { usePreferences, preferenceValues } from "../app/preferences";
import { version } from "../../package.json";

const source = new Database("source");
const destination = new Database("destination");
let first: LocalLibrary;
let second: LocalLibrary;
beforeEach(() => {
  first = new LocalLibrary(source);
  second = new LocalLibrary(destination);
  usePreferences.setState(usePreferences.getInitialState());
});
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
    formatVersion: 3,
    appVersion: version,
    exportedAt: expect.any(String),
    documents: [{ id: doc.id, favorite: true }],
    versions: [doc.version],
    plans: [
      {
        id: report.id,
        versionId: doc.version.id,
        items: report.plan.items,
        engineVersion: 2,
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
    JSON.stringify({ ...data, formatVersion: 4 }),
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
    trashed: 0,
    archived: 0,
    ignored: 0,
    pasted: 0,
    editorDrafts: 0,
    versions: 1,
    sessions: 1,
    unfinished: 1,
  });
  expect(preview.current).toEqual({
    documents: 1,
    trashed: 0,
    archived: 0,
    ignored: 0,
    pasted: 0,
    editorDrafts: 0,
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

test("a restored Library draft survives reopening until replaced or saved as a document", async () => {
  const { createWorkspace } = await import("../app/workspace");
  const preview = await second.previewBackup(
    await first.exportBackup("unsaved"),
  );
  await preview.replace();
  const workspace = createWorkspace(second);
  await workspace.load();
  expect(workspace.state.getState().note).toBe("unsaved");
  const doc = await second.create({ name: "New", source: "Other" });
  await workspace.open(doc.id);
  const again = createWorkspace(second);
  await again.load();
  expect(again.state.getState().note).toBe("");
});

test("a restored library rejects stale writes and settlement from an old tab", async () => {
  const doc = await second.create({ name: "Old", source: "Redis" });
  const old = new LocalLibrary(destination);
  const active = beginPractice(startPractice(doc, 1)!);
  await old.writePractice({ kind: "save", ...active.snapshot()! });
  await (await second.previewBackup(await first.exportBackup())).replace();
  active.check(active.items[0]!, "Re");
  await expect(
    old.writePractice({ kind: "save", ...active.snapshot()! }),
  ).rejects.toThrow();
  await expect(
    old.writePractice({ kind: "complete", report: active.finish()! }),
  ).rejects.toThrow();
  await expect(
    old.savePreferences(preferenceValues(usePreferences.getInitialState())),
  ).rejects.toThrow();
  expect(await second.readPractice()).toBeNull();
  expect((await second.readHistory()).records).toHaveLength(0);
  expect(await second.list()).toHaveLength(0);
});

test("a legacy self-assessment uses its revealed occurrence even after visiting a different repeated item", async () => {
  const doc = await first.create({
    name: "Old",
    source: "Redis Kafka 快取 MySQL Git Rust Nginx Vim Swift Java\n\n快取",
  });
  const session = beginPractice(startPractice(doc, 0)!);
  session.reveal(session.items[0]!);
  session.focus(session.items[1]!, 1);
  session.assessCorrect(session.items[0]!);
  session.pause();
  const saved = session.snapshot()!;
  expect(saved.progress.occurrence).toBe(0);
  await first.writePractice({
    kind: "save",
    ...saved,
    progress: { ...saved.progress, occurrence: 1 },
  });
  await (await second.previewBackup(await first.exportBackup())).replace();
  expect((await second.readPractice())?.progress.occurrence).toBe(0);
});

test("local notes with legacy empty names remain portable", async () => {
  await first.create({ name: "", source: "# \n\nRedis" });
  await (await second.previewBackup(await first.exportBackup())).replace();
  expect((await second.list())[0]?.name.trim()).toBeTruthy();
});

test("a tampered hint cannot supply a free answer or disable all future hints", async () => {
  await fixture();
  const data = JSON.parse(await first.exportBackup());
  const hints = data.progress[0].items[0].progress.hints;
  hints.clue = "Redis";
  hints.exhausted = true;
  await expect(second.previewBackup(JSON.stringify(data))).rejects.toThrow();
});

test("Sentence settings, original spans and multiline drafts survive backup, and older Word files default safely", async () => {
  const doc = await first.create({
    name: "Sentences",
    source: "Node.js runs\r\non servers. 第二句！",
  });
  await first.savePreferences({
    ...preferenceValues(usePreferences.getInitialState()),
    clozeType: "sentence",
  });
  const plan = startPractice(doc, 0, { clozeType: "sentence" })!;
  const session = beginPractice(plan, () => 100);
  session.check(session.items[0]!, "Node.js\nruns");
  session.pause();
  await first.writePractice({ kind: "save", ...session.snapshot()! });
  const exported = await first.exportBackup();
  await (await second.previewBackup(exported)).replace();
  expect((await second.loadPreferences())?.clozeType).toBe("sentence");
  expect(await second.readPractice()).toEqual(session.snapshot());
  const data = JSON.parse(exported);
  data.plans[0].clozeType = "word";
  await expect(second.previewBackup(JSON.stringify(data))).rejects.toThrow();
  const old = beginPractice(startPractice(doc, 0)!);
  await first.writePractice({ kind: "discard", id: session.id });
  await first.writePractice({ kind: "save", ...old.snapshot()! });
  const legacy = JSON.parse(await first.exportBackup());
  legacy.formatVersion = 1;
  delete legacy.reminders;
  delete legacy.schemaVersion;
  delete legacy.clozeEngineVersion;
  delete legacy.reviewAlgorithmVersion;
  delete legacy.preferences.clozeType;
  delete legacy.plans[0].clozeType;
  legacy.plans[0].engineVersion = 1;
  delete legacy.plans[0].amount;
  delete legacy.plans[0].ignoredKeys;
  delete legacy.plans[0].target;
  delete legacy.plans[0].shortfall;
  await (await second.previewBackup(JSON.stringify(legacy))).replace();
  expect((await second.loadPreferences())?.clozeType).toBe("word");
  expect((await second.readPractice())?.plan).toEqual({
    ...old.plan,
    engineVersion: 1,
  });
});
test("a Mixed backup keeps Custom marks, original syntax and drafts but rejects fabricated marks and delimiters", async () => {
  const doc = await first.create({
    name: "marked",
    source:
      "{{**data** base}} and storage.\n\nOne two three four five six seven eight nine ten.",
  });
  const plan = startPractice(doc, 0, {
    clozeType: "mixed",
    mixedTypes: "both",
  })!;
  await first.savePreferences({
    ...preferenceValues(usePreferences.getInitialState()),
    clozeType: "mixed",
    mixedTypes: "both",
  });
  const session = beginPractice(plan, () => 108);
  session.check(session.items[0]!, "data");
  session.pause();
  await first.writePractice({ kind: "save", ...session.snapshot()! });
  const exported = await first.exportBackup();
  await (await second.previewBackup(exported)).replace();
  expect(await second.readPractice()).toEqual(session.snapshot());
  expect((await second.loadPreferences())?.mixedTypes).toBe("both");
  for (const tamper of [
    (p: typeof plan) => {
      p.items[0]!.occurrences[0]!.delimiters![0]!.end++;
    },
    (p: typeof plan) => {
      p.parseMarks = false;
    },
    (p: typeof plan) => {
      delete p.items[0]!.occurrences[0]!.delimiters;
    },
  ]) {
    const data = JSON.parse(exported);
    tamper(data.plans[0]);
    await expect(second.previewBackup(JSON.stringify(data))).rejects.toThrow();
  }
});

test("a manual mark immediately after an enabled code URL round-trips through a complete backup", async () => {
  const doc = await first.create({
    name: "edge",
    source: "`https://example.invalid/`{{Redis}}",
  });
  const plan = startPractice(doc, 0, {
    clozeType: "custom",
    eligibility: {
      ...usePreferences.getInitialState().eligibility,
      inlineCode: true,
    },
  })!;
  expect(plan.items[0]?.answer).toBe("Redis");
  const session = beginPractice(plan, () => 90);
  session.pause();
  await first.writePractice({ kind: "save", ...session.snapshot()! });
  await (await second.previewBackup(await first.exportBackup())).replace();
  expect(await second.readPractice()).toEqual(session.snapshot());
});
test("backup retains disabled and active regex rules, filtered manual marks and extracted spans without rerunning expressions", async () => {
  const doc = await first.create({
    name: "Ports",
    source: "{{the}} {{it}} port **6379**.",
  });
  const rules = [
    { kind: "extract", pattern: "port (\\d+)", flags: "u", enabled: true },
    { kind: "exclude", pattern: "^the$|^it$", flags: "", enabled: true },
    { kind: "include", pattern: "[", flags: "", enabled: false },
  ] as const;
  const plan = startPractice(doc, 0, { clozeType: "custom", rules })!;
  expect(plan.items.map((i) => i.answer)).toEqual(["port 6379"]);
  const session = beginPractice(plan, () => 100);
  session.pause();
  await first.writePractice({ kind: "save", ...session.snapshot()! });
  await first.savePreferences({
    ...preferenceValues(usePreferences.getInitialState()),
    rules,
  });
  const exported = await first.exportBackup();
  await (await second.previewBackup(exported)).replace();
  expect((await second.loadPreferences())?.rules).toEqual(rules);
  expect(await second.readPractice()).toEqual(session.snapshot());
  const edited = JSON.parse(exported);
  edited.plans[0].rules[0].enabled = false;
  await expect(second.previewBackup(JSON.stringify(edited))).rejects.toThrow();
});
test("a fixed target, shortfall reason and ignored item IDs survive transfer without changing the saved draw", async () => {
  const doc = await first.create({
    name: "pairs",
    source: "Alpha Beta. Gamma Delta. Echo Foxtrot.",
  });
  const ignoredKeys = [itemKey(doc.id, "word", "Alpha")];
  const amount = { kind: "count", value: 5 } as const;
  const plan = startPractice(doc, 0, { amount, ignoredKeys })!;
  expect(plan.shortfall).toBe("context");
  expect(plan.items).toHaveLength(3);
  await first.savePreferences({
    ...preferenceValues(usePreferences.getInitialState()),
    amount,
  });
  const session = beginPractice(plan, () => 120);
  session.pause();
  await first.writePractice({ kind: "save", ...session.snapshot()! });
  const exported = await first.exportBackup();
  await (await second.previewBackup(exported)).replace();
  expect((await second.loadPreferences())?.amount).toEqual(amount);
  expect(await second.readPractice()).toEqual(session.snapshot());
  const changed = JSON.parse(exported);
  for (const field of ["amount", "ignoredKeys", "target", "shortfall"]) {
    const incomplete = JSON.parse(exported);
    delete incomplete.plans[0][field];
    await expect(
      second.previewBackup(JSON.stringify(incomplete)),
    ).rejects.toThrow();
  }
  changed.plans[0].ignoredKeys.push(plan.items[0]!.key);
  await expect(second.previewBackup(JSON.stringify(changed))).rejects.toThrow();
});

test("a backup keeps pending draw edits with a pasted note without changing defaults for other documents", async () => {
  const { createWorkspace } = await import("../app/workspace");
  const workspace = createWorkspace(first);
  await workspace.load();
  workspace.edit("Draft");
  usePreferences.getState().setAmount({ kind: "count", value: 17 });
  await workspace.savePreferences();
  await (await second.previewBackup(await workspace.exportBackup())).replace();
  usePreferences.setState(usePreferences.getInitialState());
  const restored = createWorkspace(second);
  await restored.load();
  expect(restored.state.getState().note).toBe("Draft");
  expect(usePreferences.getState().amount).toEqual({
    kind: "count",
    value: 17,
  });
  restored.edit("");
  expect(usePreferences.getState().amount).toEqual({
    kind: "percent",
    value: 20,
  });
});

test("Ignored Items transfer independently of a frozen retry and historical results and must belong to their own Document", async () => {
  const { doc, report } = await fixture();
  const key = report.results[0]!.key;
  await first.setIgnored(doc.id, key, true);
  const raw = await first.exportBackup();
  await (await second.previewBackup(raw)).replace();
  expect(await second.readIgnored(doc.id)).toEqual([key]);
  expect(await second.readPractice()).toEqual(await first.readPractice());
  await second.setIgnored(doc.id, key, false);
  expect((await second.readPractice())?.progress.primary?.results).toEqual(
    report.results,
  );
  for (const bad of [
    [key, key],
    [itemKey("sibling", "word", "Redis")],
    ["bad"],
  ]) {
    const data = JSON.parse(raw);
    data.documents[0].ignoredKeys = bad;
    await expect(second.previewBackup(JSON.stringify(data))).rejects.toThrow();
  }
  expect(await second.readIgnored(doc.id)).toEqual([]);
});

test("a paused weak-only review restores the exact seed and selection without non-weak mandatory marks or another settlement", async () => {
  const doc = await first.create({
    name: "Review",
    source: "{{Redis}} {{Kafka}}",
  });
  const original = beginPractice(
    startPractice(doc, 2, { clozeType: "custom" })!,
    () => 100,
  );
  original.reveal(original.items[0]!);
  const report = original.finish()!;
  await first.writePractice({ kind: "complete", report });
  const plan = startPractice(
    doc,
    321,
    {
      mode: "weakness",
      weakOnly: true,
      clozeType: "custom",
      amount: { kind: "count", value: 20 },
    },
    { records: [report] },
  )!;
  expect(plan.items.map((i) => i.answer)).toEqual(["Redis"]);
  const session = beginPractice(plan, () => 200);
  session.pause();
  await first.writePractice({ kind: "save", ...session.snapshot()! });
  const text = await first.exportBackup();
  await (await second.previewBackup(text)).replace();
  expect(await second.readPractice()).toEqual(session.snapshot());
  const saved = JSON.parse(text);
  expect(saved.history).toHaveLength(1);
  const review = saved.plans.find(
    (row: { id: string }) => row.id === session.id,
  );
  review.review.count = 2;
  await expect(second.previewBackup(JSON.stringify(saved))).rejects.toThrow();
});
