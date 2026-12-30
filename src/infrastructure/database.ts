import { parseItemKey } from "../domain/cloze/identity";
import { mergeSettings, type DrawChange } from "../domain/cloze/preferences";
import {
  canSaveRound,
  canSettleRound,
  rebuildStatistics,
  fromEvents,
  type RecordedEvents,
  summarizeDocument,
  type DocumentStatistics,
} from "../domain/learning/history";

import type {
  PracticeProgress,
  PracticeHistory,
  CompletedSession,
} from "../features/practice/session";
import type { DrawSettings, PracticeSession } from "../domain/cloze/practice";

import {
  sessionId,
  type PracticeStorage,
  type PracticeWrite,
} from "../features/practice/persistence";
import type { SavedPreferences } from "../app/preferences";
import {
  importMatch,
  type DocumentCopy,
  type ImportMatch,
} from "../domain/document/library";
import { Dexie, liveQuery, type Table } from "dexie";
import {
  createDocument,
  type DocumentVersion,
} from "../domain/document/document";
import type {
  DocumentSummary,
  LibraryStorage,
} from "../domain/document/library";
import { newId } from "./random";

export class Database extends Dexie {
  declare replacements: Table<number, number>;
  declare restoredDraft: Table<string, string>;
  declare closedRounds: Table<{ id: string; round: number }, [string, number]>;
  declare summaries: Table<DocumentStatistics, string>;
  declare history: Table<RecordedEvents, number>;
  declare plans: Table<{ id: string; plan: PracticeSession }, string>;
  declare progress: Table<PracticeProgress, string>;
  declare preferences: Table<SavedPreferences, string>;
  declare documents: Table<DocumentSummary, string>;
  declare versions: Table<DocumentVersion, string>;

  constructor(name = "ClozeForge") {
    super(name);
    this.version(1).stores({
      preferences: "",
      documents: "id, name, openedAt, sourceLength",
      versions: "id, documentId, &[documentId+revision]",
    });
    this.version(2).stores({ plans: "id", progress: "id,updatedAt" });
    this.version(3)
      .stores({
        // The database sequence preserves settlement order even if the clock changes.
        history: "++, &id, documentId",
        summaries: "documentId",
        closedRounds: "[id+round]",
      })
      .upgrade(async () => {
        // In v2 a retry snapshot held the only durable copy of its completed rounds.
        const records: RecordedEvents[] = [];
        for (const { id, primary } of await this.progress
          .orderBy("updatedAt")
          .toArray()) {
          if (!primary) continue;
          const saved = await this.plans.get(id);
          if (!saved) throw new Error("Missing retry plan");
          const { results, durationMs, completedAt, retries } = primary;
          const { version } = saved.plan;
          records.push({
            id,
            documentId: version.documentId,
            versionId: version.id,
            results,
            durationMs,
            completedAt,
            retries,
          });
        }
        await this.history.bulkAdd(records);
        await this.summaries.bulkPut(rebuildStatistics(records));
        await this.indexClosedRounds(records);
      });
    this.version(4).stores({ replacements: "", restoredDraft: "" });
  }
  async indexClosedRounds(records: readonly RecordedEvents[]) {
    await this.closedRounds.bulkPut(
      records.flatMap(({ id, retries }) =>
        Array.from({ length: retries.length + 1 }, (_, round) => ({
          id,
          round,
        })),
      ),
    );
  }
}

export class LocalLibrary implements LibraryStorage, PracticeStorage {
  constructor(private readonly db: Database) {}
  private savedPlan: string | undefined;
  private generation: number | undefined;
  // Each successful Replace retires one generation. Older tabs must reload before writing.
  private async checkGeneration() {
    const current = await this.db.replacements.count();
    this.generation ??= current;
    if (current !== this.generation)
      throw new Error("Library replaced. Reload before writing.");
  }

  readRestoredDraft() {
    return this.db.restoredDraft.get("current");
  }
  async clearRestoredDraft(original: string) {
    const { restoredDraft, replacements, preferences } = this.db;
    await this.db.transaction(
      "rw",
      restoredDraft,
      replacements,
      preferences,
      async () => {
        await this.checkGeneration();
        if ((await restoredDraft.get("current")) === original) {
          await restoredDraft.delete("current");
          await preferences.delete("draft");
        }
      },
    );
  }

  readPractice() {
    const { plans, progress } = this.db;
    return this.db.transaction(
      "r",
      plans,
      progress,
      this.db.replacements,
      async () => {
        await this.checkGeneration();
        const saved = await progress.orderBy("updatedAt").last();
        if (!saved) return null;
        const selection = await plans.get(saved.id);
        if (!selection) throw new Error("Missing Practice Session plan");
        this.savedPlan = saved.id;
        return { plan: selection.plan, progress: saved };
      },
    );
  }

  async rebuildSummaries() {
    const { history, summaries } = this.db;
    await this.db.transaction("rw", history, summaries, async () => {
      const rebuilt = rebuildStatistics(await history.toArray());
      await summaries.clear();
      await summaries.bulkPut(rebuilt);
    });
  }

  // After a single new settlement, read just that row. A concurrent settlement
  // or a change to an earlier session falls back to the complete event stream.
  private async readEvents(previous?: PracticeHistory) {
    const { history, closedRounds } = this.db;
    if (previous) {
      const known = previous.records;
      const expected =
        known.reduce((count, record) => count + 1 + record.retries.length, 0) +
        1;
      if ((await closedRounds.count()) === expected) {
        const latest = await history.toCollection().last();
        if (latest) {
          const before = known.at(-1);
          if (
            before?.id === latest.id &&
            before.retries.length + 1 === latest.retries.length
          )
            return [...known.slice(0, -1), fromEvents(latest)];
          if (
            !latest.retries.length &&
            (await history.count()) === known.length + 1
          )
            return [...known, fromEvents(latest)];
        }
      }
    }
    return (await history.toArray()).map(fromEvents);
  }

  async readHistory(previous?: PracticeHistory): Promise<PracticeHistory> {
    const { history, plans, summaries, closedRounds } = this.db;
    return this.db.transaction(
      "r",
      history,
      plans,
      summaries,
      closedRounds,
      async () => {
        const records = await this.readEvents(previous);
        const last = records.at(-1);
        const saved = last && (await plans.get(last.id));
        if (last && !saved) throw new Error("Missing completed plan");
        const stats = await summaries.toArray();
        const totals =
          stats.reduce((count, doc) => count + doc.sessions, 0) ===
          records.length
            ? stats
            : rebuildStatistics(records);
        return {
          records,
          latest: last && saved ? { ...last, plan: saved.plan } : null,
          statistics: new Map(totals.map((doc) => [doc.documentId, doc])),
          forgetting: new Map(
            totals.flatMap((doc) =>
              doc.forgetting.map(({ key, count }) => [key, count] as const),
            ),
          ),
        };
      },
    );
  }

  private async complete(report: CompletedSession) {
    const { history, plans, progress, summaries } = this.db;
    const {
      id,
      plan,
      documentId,
      versionId,
      results,
      completedAt,
      durationMs,
      retries,
    } = report;
    await this.db.transaction(
      "rw",
      [
        history,
        plans,
        progress,
        summaries,
        this.db.closedRounds,
        this.db.replacements,
      ],
      async () => {
        await this.checkGeneration();
        const prior = await history.get({ id });
        if (!canSettleRound(prior, report)) return;
        await this.db.closedRounds.add({ id, round: retries.length });
        if (prior) {
          await history.where("id").equals(id).modify({ retries });
        } else {
          await plans.put({ id, plan });
          await history.add({
            id,
            documentId,
            versionId,
            results,
            completedAt,
            durationMs,
            retries,
          });
          const rows = await history
            .where("documentId")
            .equals(documentId)
            .toArray();
          await summaries.put(summarizeDocument(documentId, rows));
        }
        await progress.delete(id);
      },
    );
  }

  async writePractice(change: PracticeWrite) {
    if (change.kind === "complete") {
      this.savedPlan = undefined;
      return this.complete(change.report);
    }
    const { plans, progress } = this.db;
    const id = sessionId(change);
    const generation = this.generation;
    if (
      change.kind === "save" &&
      this.savedPlan === id &&
      generation !== undefined &&
      this.db.isOpen()
    ) {
      // Queue everything before navigating away. A unique key prevents a stale tab
      // from committing after the round has closed, without waiting for a read first.
      const key: [string, number] = [
        id,
        change.progress.primary
          ? change.progress.primary.retries.length + 1
          : 0,
      ];
      const { closedRounds, replacements } = this.db;
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = this.db
            .backendDB()
            .transaction(
              [progress.name, closedRounds.name, replacements.name],
              "readwrite",
            );
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
          const generations = tx.objectStore(replacements.name);
          generations.add(generation, generation);
          generations.delete(generation);
          const guard = tx.objectStore(closedRounds.name);
          guard.add({ id, round: key[1] });
          guard.delete(key);
          tx.objectStore(progress.name).put(change.progress);
          tx.commit?.();
        });
      } catch (error) {
        await this.checkGeneration();
        if (!(await closedRounds.get(key))) throw error;
      }
      return;
    }
    this.savedPlan = undefined;
    const stored = await this.db.transaction(
      "rw",
      plans,
      progress,
      this.db.history,
      this.db.replacements,
      async (tx) => {
        await this.checkGeneration();
        const prior = await this.db.history.get({ id });
        if (change.kind === "save") {
          if (!canSaveRound(prior, change.progress.primary)) return;
          const writes = [
            progress.put(change.progress),
            plans.put({ id, plan: change.plan }),
          ];
          tx.idbtrans.commit?.();
          await Promise.all(writes);
          return id;
        } else {
          await progress.delete(id);
          if (!prior) await plans.delete(id);
        }
      },
    );
    this.savedPlan = stored;
  }

  async exportBackup(draft?: string, draftDraw?: DrawSettings) {
    await this.checkGeneration();
    const { exportBackup } = await import("./backup");
    return exportBackup(this.db, draft, draftDraw);
  }

  async previewBackup(
    text: string | ArrayBuffer,
    signal = new AbortController().signal,
  ) {
    await this.checkGeneration();
    const { previewBackup } = await import("./backup");
    const preview = await previewBackup(this.db, text, signal);
    return {
      ...preview,
      replace: async () => {
        const draft = await preview.replace();
        this.generation = undefined;
        this.savedPlan = undefined;
        return draft;
      },
    };
  }

  watchIgnored(id: string, next: (keys: string[]) => void, error: () => void) {
    const changes = liveQuery(() => this.readIgnored(id)).subscribe({
      next,
      error,
    });
    return () => changes.unsubscribe();
  }
  async readIgnored(id: string) {
    const entry = await this.db.documents.get(id);
    if (!entry) throw new Error("Missing Document");
    return entry.ignoredKeys ?? [];
  }
  async setIgnored(id: string, key: string, ignored: boolean) {
    parseItemKey(key, id);
    const { documents, replacements } = this.db;
    await this.db.transaction("rw", documents, replacements, async () => {
      await this.checkGeneration();
      const keys = new Set(await this.readIgnored(id));
      if (ignored) keys.add(key);
      else keys.delete(key);
      await documents.update(id, { ignoredKeys: [...keys] });
    });
  }

  async readDraw(id: string) {
    return (await this.db.documents.get(id))?.draw;
  }
  loadPreferences(scope: "defaults" | "draft" = "defaults") {
    return this.db.preferences.get(scope);
  }
  async savePreferences(
    next: SavedPreferences,
    previous?: SavedPreferences,
    changes: ReadonlyMap<string, DrawChange> = new Map(),
  ) {
    const { preferences } = this.db;
    await this.db.transaction(
      "rw",
      preferences,
      this.db.documents,
      this.db.replacements,
      async () => {
        await this.checkGeneration();
        const stored = await preferences.get("defaults");
        const merged =
          stored && previous ? mergeSettings(stored, previous, next) : next;
        await preferences.put(merged, "defaults");
        for (const [id, change] of changes) {
          const entry = await this.db.documents.get(id);
          if (!entry) throw new Error("Missing Document");
          const draw = entry.draw
            ? mergeSettings(entry.draw, change.before, change.next)
            : change.next;
          await this.db.documents.update(id, { draw });
        }
      },
    );
  }

  match({ name, source }: DocumentCopy): Promise<ImportMatch> {
    const { documents, versions } = this.db;
    return this.db.transaction("r", documents, versions, async () => {
      const candidates = await documents
        .where("sourceLength")
        .equals(source.length)
        .toArray();
      const copies = await versions.bulkGet(candidates.map((d) => d.versionId));
      const matching = candidates.filter(
        (_, index) => copies[index]?.source === source,
      );
      return importMatch({
        exactId: matching.find((d) => d.name === name.trim())?.id,
        sameName: !!(await documents.where("name").equals(name.trim()).count()),
        sameSource: matching.length > 0,
      });
    });
  }

  list() {
    return this.db.documents.orderBy("openedAt").reverse().toArray();
  }

  async create({ name, source }: DocumentCopy, draw?: DrawSettings) {
    const document = createDocument(newId(), source, newId());
    const { documents, versions } = this.db;
    await this.db.transaction(
      "rw",
      documents,
      versions,
      this.db.replacements,
      async () => {
        await this.checkGeneration();
        const now = Date.now();
        await documents.add({
          ...(draw && { draw }),
          id: document.id,
          versionId: document.version.id,
          name: name.trim(),
          favorite: false,
          createdAt: now,
          openedAt: now,
          sourceLength: source.length,
          excerpt: source.trim().slice(0, 48).replace(/\s+/g, " "),
        });
        await versions.add(document.version);
      },
    );
    return document;
  }

  open(id: string) {
    const { documents, versions } = this.db;
    return this.db.transaction(
      "rw",
      documents,
      versions,
      this.db.replacements,
      async () => {
        await this.checkGeneration();
        const doc = await this.readDocument(id);
        await documents.update(id, { openedAt: Date.now() });
        return doc;
      },
    );
  }
  readDocument(id: string) {
    const { documents, versions } = this.db;
    return this.db.transaction("r", documents, versions, async () => {
      const entry = await documents.get(id);
      const version = entry && (await versions.get(entry.versionId));
      if (!version || version.documentId !== id)
        throw new Error("Missing Document Version");
      return { id, version: Object.freeze(version) };
    });
  }

  async rename(id: string, name: string) {
    if (!name.trim()) throw new Error("Empty Document name");
    await this.update(id, { name: name.trim() });
  }
  favorite(id: string, favorite: boolean) {
    return this.update(id, { favorite });
  }

  private async update(
    id: string,
    metadata: Pick<DocumentSummary, "name"> | Pick<DocumentSummary, "favorite">,
  ) {
    await this.db.transaction(
      "rw",
      this.db.documents,
      this.db.replacements,
      async () => {
        await this.checkGeneration();
        if (!(await this.db.documents.update(id, metadata)))
          throw new Error("Missing Document");
      },
    );
  }
}
