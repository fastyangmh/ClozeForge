import { newSchedule } from "../domain/document/backup";
import type { DocumentSummary } from "../domain/document/library";
import { backupVersion, schemaVersion } from "./versions";
import { clozeEngineVersion } from "../domain/cloze/selection";
import { reviewAlgorithmVersion } from "../domain/learning/weakness";
import { newId } from "./random";
import type { DrawSettings } from "../domain/cloze/practice";
import { analyzeBackup } from "./analysis";
import { rebuildStatistics } from "../domain/learning/history";
import type { restoreRecords } from "./backup-records";
import { version as appVersion } from "../../package.json";
import {
  drawValues,
  preferenceValues,
  usePreferences,
} from "../app/preferences";
import type { Database } from "./database";

async function allDocuments(db: Database) {
  return [...(await db.documents.toArray()), ...(await db.trash.toArray())];
}

export async function exportBackup(
  db: Database,
  draft?: string,
  draftDraw?: DrawSettings,
) {
  const snapshot = await db.transaction("r", db.tables, async () => ({
    format: "ClozeForge",
    formatVersion: backupVersion,
    schemaVersion,
    reminders:
      (await db.backups.get("schedule"))?.enabled === false ? false : undefined,
    clozeEngineVersion,
    reviewAlgorithmVersion,
    appVersion,
    exportedAt: new Date().toISOString(),
    preferences:
      (await db.preferences.get("defaults")) ??
      preferenceValues(usePreferences.getInitialState()),
    documents: await allDocuments(db),
    versions: await db.versions.toArray(),
    editorDrafts: (await db.editorDrafts.toArray()).flatMap(
      ({ documentId, versionId, source }) =>
        source === undefined ? [] : [{ documentId, versionId, source }],
    ),
    draft: draft ?? (await db.restoredDraft.get("current")) ?? "",
    draftDraw:
      draft === undefined
        ? await db.preferences
            .get("draft")
            .then((v) => (v ? drawValues(v) : undefined))
        : draft
          ? draftDraw
          : undefined,
    plans: (await db.plans.toArray()).map(({ id, plan }) => {
      const {
        version,
        items,
        mode,
        review,
        clozeType,
        parseMarks,
        mixedTypes,
        rules,
        seed,
        percentage,
        amount,
        target,
        shortfall,
        ignoredKeys,
        grading,
        eligibility,
        engineVersion,
        stopWords,
      } = plan;
      return {
        id,
        versionId: version.id,
        seed,
        items,
        mode,
        review,
        clozeType,
        parseMarks,
        mixedTypes,
        rules,
        percentage,
        amount,
        target,
        shortfall,
        ignoredKeys,
        grading,
        eligibility,
        engineVersion,
        stopWords,
      };
    }),
    history: await db.history.toArray(),
    progress: (await db.progress.toArray()).map(({ primary, ...snapshot }) => ({
      ...snapshot,
      retry: primary !== null,
    })),
  }));
  return JSON.stringify(snapshot);
}

function details(
  documents: readonly DocumentSummary[],
  editorDrafts: number,
  draft: string | undefined,
) {
  return {
    documents: documents.length,
    trashed: documents.filter((doc) => "trashedAt" in doc).length,
    archived: documents.reduce(
      (n, doc) => n + (doc.archivedKeys?.length ?? 0),
      0,
    ),
    ignored: documents.reduce(
      (n, doc) => n + (doc.ignoredKeys?.length ?? 0),
      0,
    ),
    pasted: draft ? 1 : 0,
    editorDrafts,
  };
}

// Compare the mutable records as well as counts. A rename or a different
// draft can otherwise be lost even though the number of rows hasn't changed.
async function inspectCurrent(db: Database) {
  return db.transaction("r", db.tables, async () => {
    const documents = await allDocuments(db);
    const progress = await db.progress.toArray();
    const drafts = await db.editorDrafts.toArray();
    const paste = await db.restoredDraft.get("current");
    const counts = {
      ...details(
        documents,
        drafts.filter((d) => d.source !== undefined).length,
        paste,
      ),
      versions: await db.versions.count(),
      sessions: await db.history.count(),
      unfinished: progress.length,
    };
    const stamp = JSON.stringify([
      counts,
      documents,
      progress,
      (await db.backups.get("schedule"))?.enabled ?? true,
      await db.preferences.get("defaults"),
      await db.preferences.get("draft"),
      await db.closedRounds.count(),
      await db.replacements.count(),
      paste,
      drafts,
    ]);
    return { counts, stamp };
  });
}

// Retain only anonymous generation markers. They prevent a sleeping tab
// from restoring data through a late progress write or editor autosave.
async function clearLibrary(db: Database) {
  const generation = await db.replacements.count();
  await db.replacements.add(generation, generation);
  for (const table of db.tables)
    if (table.name !== db.replacements.name) await table.clear();
}

export async function previewErase(db: Database, check: () => Promise<void>) {
  const { counts, stamp } = await db.transaction("r", db.tables, async () => {
    await check();
    return inspectCurrent(db);
  });
  return {
    counts,
    erase: () =>
      db.transaction("rw", db.tables, async () => {
        await check();
        if ((await inspectCurrent(db)).stamp !== stamp)
          throw new Error("Library changed before erasure");
        await clearLibrary(db);
      }),
  };
}

export async function previewBackup(
  db: Database,
  text: string | ArrayBuffer,
  signal: AbortSignal,
) {
  const data = await analyzeBackup(text, signal);
  const { counts: current, stamp } = await inspectCurrent(db);
  const incoming = {
    ...details(data.documents, data.editorDrafts.length, data.draft),
    versions: data.versions.length,
    sessions: data.history.length,
    unfinished: data.progress.length,
  };
  return {
    current,
    incoming,
    exportedAt: data.exportedAt,
    formatVersion: data.formatVersion,
    replace: () => replace(db, data, stamp),
  };
}

async function replace(
  db: Database,
  data: ReturnType<typeof restoreRecords>,
  stamp: string,
) {
  const summaries = rebuildStatistics(data.history);
  await db.transaction("rw", db.tables, async () => {
    if ((await inspectCurrent(db)).stamp !== stamp)
      throw new Error("Library changed since preview");
    const previous = await db.backups.get("schedule");
    await clearLibrary(db);
    const schedule = newSchedule(data.documents);
    schedule.lastExport = previous?.lastExport ?? null;
    schedule.enabled = data.formatVersion === 1 || data.reminders !== false;
    await db.backups.put(schedule, "schedule");
    if (data.draft) await db.restoredDraft.add(data.draft, "current");
    await db.editorDrafts.bulkAdd(
      data.editorDrafts.map((draft) => ({ ...draft, token: newId() })),
    );
    await db.documents.bulkAdd(
      data.documents.filter((doc) => doc.trashedAt === undefined),
    );
    await db.trash.bulkAdd(
      data.documents.flatMap((doc) =>
        doc.trashedAt === undefined
          ? []
          : [{ ...doc, trashedAt: doc.trashedAt }],
      ),
    );
    await db.versions.bulkAdd(data.versions);
    await db.preferences.add(data.preferences, "defaults");
    if (data.draft && data.draftDraw)
      await db.preferences.add(
        { ...data.preferences, ...data.draftDraw },
        "draft",
      );
    await db.plans.bulkAdd(data.plans);
    await db.progress.bulkAdd(data.progress);
    await db.history.bulkAdd(data.history);
    await db.indexClosedRounds(data.history);
    await db.summaries.bulkAdd(summaries);
  });
  return data.draft;
}

export type BackupPreview = Awaited<ReturnType<typeof previewBackup>>;
