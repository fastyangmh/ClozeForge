import {
  newSchedule,
  type BackupSchedule,
  type ScheduleChange,
} from "../domain/document/backup";
import { schemaVersion } from "./versions";
import { upgradeLibrary } from "./migrations";
import { SessionWriters, type Writer } from "./ownership";
import { previewRemoval, type Removal } from "./trash";
import { canonicalKey, parseItemKey } from "../domain/cloze/identity";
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
  SavedPractice,
  PracticeProgress,
  PracticeHistory,
  CompletedSession,
} from "../features/practice/session";
import type { DrawSettings, PracticeSession } from "../domain/cloze/practice";

import {
  sessionId,
  type PracticeStorage,
  type Claim,
  type PracticeWrite,
} from "../features/practice/persistence";
import type { SavedPreferences } from "../app/preferences";
import {
  sourceSummary,
  importMatch,
  type DocumentCopy,
  type ImportMatch,
} from "../domain/document/library";
import { Dexie, liveQuery, type Table } from "dexie";
import {
  createDocument,
  reviseDocument,
  obsoleteVersions,
  otherVersionLimit,
  type DocumentVersion,
} from "../domain/document/document";
import type {
  DocumentSummary,
  TrashedDocument,
  LibraryStorage,
} from "../domain/document/library";
import { newId } from "./random";

export type Invalidation = "upgrade" | "deleted" | "replaced";
export class Database extends Dexie {
  declare backups: Table<BackupSchedule, string>;
  declare editorDrafts: Table<
    { documentId: string; versionId: string; token: string; source?: string },
    [string, string, string]
  >;
  declare writers: Table<Writer, [string, string]>;
  declare trash: Table<TrashedDocument, string>;
  declare replacements: Table<number | "purge", number>;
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
    this.version(5).stores({
      editorDrafts: "[documentId+versionId+token],&documentId",
    });
    this.version(6).stores({ plans: "id,plan.version.id" });
    this.version(7).stores({
      trash: "id,trashedAt",
      closedRounds: "[id+round],id",
      plans: "id,plan.version.id,plan.version.documentId",
    });
    this.version(8).stores({ writers: "[id+token],&id,documentId" });
    this.version(9)
      .stores({})
      .upgrade(() => upgradeLibrary(this));
    this.version(schemaVersion)
      .stores({ backups: "" })
      .upgrade(async () => {
        const documents = [
          ...(await this.documents.toArray()),
          ...(await this.trash.toArray()),
        ];
        if (documents.length)
          await this.backups.put(newSchedule(documents), "schedule");
      });
  }

  async prune(documentId: string) {
    const ids = await this.versions
      .where("[documentId+revision]")
      .between([documentId, 0], [documentId, Infinity])
      .reverse()
      .primaryKeys();
    if (ids.length <= otherVersionLimit + 1) return;
    // Both history and progress retain their immutable Practice Session plan.
    const references = await this.plans
      .where("plan.version.id")
      .anyOf(ids)
      .uniqueKeys();
    await this.versions.bulkDelete(
      obsoleteVersions(ids, new Set(references.map(String))),
    );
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
  private readonly writers: SessionWriters;
  constructor(private readonly db: Database) {
    this.writers = new SessionWriters(db, newId());
  }
  private savedPlan: string | undefined;
  private generation: number | undefined;
  private readonly opened = new WeakMap<DocumentVersion, number>();
  // Each successful Replace retires one generation. Older tabs must reload before writing.
  private async checkGeneration() {
    const current = await this.db.replacements.count();
    this.generation ??= current;
    if (current === this.generation) return;
    // A purge invalidates the fast write path. Recheck references on the
    // next write. Only a whole-library replacement invalidates the tab.
    const retired = await this.db.replacements
      .where(":id")
      .between(this.generation, current)
      .toArray();
    if (
      current < this.generation ||
      retired.some((change) => change !== "purge")
    )
      throw new Error("Library replaced. Reload before writing.");
    this.generation = current;
    this.savedPlan = undefined;
  }

  watchTrash(next: (ids: string[]) => void, error: () => void) {
    const changes = liveQuery(() =>
      this.db.trash.toCollection().primaryKeys(),
    ).subscribe({ next, error });
    return () => changes.unsubscribe();
  }
  watchRevision(
    id: string,
    next: (version: string | undefined) => void,
    error: () => void,
  ) {
    const watcher = liveQuery(
      async () => (await this.db.documents.get(id))?.versionId,
    ).subscribe({ next, error });
    return () => watcher.unsubscribe();
  }
  watchDatabase(invalidate: (reason: Invalidation) => void) {
    const versionChange = (event: IDBVersionChangeEvent) => {
      invalidate(event.newVersion === null ? "deleted" : "upgrade");
      // Disable automatic reopening on the old schema, including after deletion.
      this.db.close();
      return false;
    };
    this.db.on("versionchange", versionChange);
    const watcher = liveQuery(async () =>
      this.db.replacements
        .orderBy(":id")
        .reverse()
        .filter((change) => typeof change === "number")
        .first(),
    ).subscribe({
      next: (replaced) => {
        if (
          typeof replaced === "number" &&
          this.generation !== undefined &&
          replaced >= this.generation
        )
          invalidate("replaced");
      },
    });
    return () => {
      this.db.on.versionchange.unsubscribe(versionChange);
      watcher.unsubscribe();
    };
  }
  listTrash() {
    return this.db.trash.orderBy("trashedAt").reverse().toArray();
  }
  async previewRemoval(operation: Removal) {
    const preview = await previewRemoval(this.db, operation, () =>
      this.checkGeneration(),
    );
    return {
      ids: preview.ids,
      counts: preview.counts,
      label: preview.label,
      confirm: async () => {
        const next = await preview.confirm();
        if (next !== undefined) this.generation = next;
        this.savedPlan = undefined;
      },
    };
  }
  restoreDocument(id: string) {
    const { documents, trash, replacements } = this.db;
    return this.db.transaction(
      "rw",
      documents,
      trash,
      replacements,
      async () => {
        await this.checkGeneration();
        const entry = await trash.get(id);
        if (!entry) throw new Error("Document unavailable");
        const restored: DocumentSummary & { trashedAt?: number } = { ...entry };
        delete restored.trashedAt;
        await documents.add(restored);
        await trash.delete(id);
      },
    );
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

  connectTab(flush: (id: string) => Promise<boolean>) {
    return this.writers.connect(flush);
  }
  watchWriter(
    id: string,
    changed: (expired?: string) => void,
    error: () => void,
  ) {
    return this.writers.watch(id, changed, error);
  }
  async openRetry(fresh: SavedPractice) {
    const { id, primary } = fresh.progress;
    const { plans, progress, writers, replacements, trash, history } = this.db;
    return this.db.transaction(
      "rw",
      [plans, progress, writers, replacements, trash, history],
      async () => {
        const prior = await history.get({ id });
        if (
          !prior ||
          prior.retries.length !== primary?.retries.length ||
          prior.versionId !== fresh.plan.version.id ||
          (await trash.get(prior.documentId))
        )
          throw new Error("Practice Report changed");
        const access = await this.openPractice(id);
        if (access) return access;
        // Discarded retries can start again, but acquiring the slot must
        // commit with the first resumable snapshot.
        await this.writers.restart(id, prior.documentId);
        await progress.add(fresh.progress);
        return { saved: fresh, writable: true };
      },
    );
  }
  async openPractice(id?: string, claim: Claim = { kind: "open" }) {
    if (claim.kind === "takeover" && id) await this.writers.requestFlush(id);
    const { plans, progress, writers, replacements, trash } = this.db;
    return this.db.transaction(
      "rw",
      [plans, progress, writers, replacements, trash],
      async () => {
        const saved = await this.readPractice(id);
        if (!saved) return null;
        const writable = await this.writers.claim(
          saved.progress.id,
          saved.plan.version.documentId,
          claim,
        );
        if (writable) this.savedPlan = saved.progress.id;
        return { saved, writable };
      },
    );
  }
  readPractice(id?: string) {
    const { plans, progress } = this.db;
    return this.db.transaction(
      "r",
      plans,
      progress,
      this.db.replacements,
      this.db.trash,
      async () => {
        await this.checkGeneration();
        const hidden = await this.db.trash.toCollection().primaryKeys();
        const unavailable = new Set(
          hidden.length
            ? await plans
                .where("plan.version.documentId")
                .anyOf(hidden)
                .primaryKeys()
            : [],
        );
        const saved = id
          ? await progress.get(id)
          : await progress
              .orderBy("updatedAt")
              .reverse()
              .filter((p) => !unavailable.has(p.id))
              .first();
        if (!saved || unavailable.has(saved.id)) return null;
        const selection = await plans.get(saved.id);
        if (!selection) throw new Error("Missing Practice Session plan");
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

  private readonly snapshots = new WeakMap<PracticeHistory, number>();
  async readHistory(previous?: PracticeHistory): Promise<PracticeHistory> {
    const { history, plans, summaries, closedRounds } = this.db;
    return this.db.transaction(
      "r",
      [
        history,
        plans,
        summaries,
        closedRounds,
        this.db.trash,
        this.db.replacements,
      ],
      async () => {
        const generation = await this.db.replacements.count();
        const hidden = new Set(
          await this.db.trash.toCollection().primaryKeys(),
        );
        const records = (
          await this.readEvents(
            previous &&
              !hidden.size &&
              this.snapshots.get(previous) === generation
              ? previous
              : undefined,
          )
        ).filter((r) => !hidden.has(r.documentId));
        const last = records.at(-1);
        const saved = last && (await plans.get(last.id));
        if (last && !saved) throw new Error("Missing completed plan");
        const stats = (await summaries.toArray()).filter(
          (row) => !hidden.has(row.documentId),
        );
        const totals =
          stats.reduce((count, doc) => count + doc.sessions, 0) ===
            records.length &&
          !stats.some((row) =>
            row.forgetting.some((item) => canonicalKey(item.key) !== item.key),
          )
            ? stats
            : rebuildStatistics(records);
        const snapshot = {
          records,
          latest: last && saved ? { ...last, plan: saved.plan } : null,
          statistics: new Map(totals.map((doc) => [doc.documentId, doc])),
          forgetting: new Map(
            totals.flatMap((doc) =>
              doc.forgetting.map(({ key, count }) => [key, count] as const),
            ),
          ),
        };
        if (!hidden.size) this.snapshots.set(snapshot, generation);
        return snapshot;
      },
    );
  }

  // Replaying can discard the only plan holding an older revision just before
  // writing its successor. Restore that immutable snapshot in the same transaction.
  private async retainReference(version: DocumentVersion) {
    const { versions, documents } = this.db;
    if (!(await documents.get(version.documentId)))
      throw new Error("Missing Document");
    if (!(await versions.where(":id").equals(version.id).count()))
      await versions.add(version);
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
        this.db.versions,
        this.db.documents,
        this.db.closedRounds,
        this.db.writers,
        this.db.replacements,
      ],
      async () => {
        await this.checkGeneration();
        const prior = await history.get({ id });
        if (!canSettleRound(prior, report)) return;
        await this.writers.finish(id, documentId);
        await this.retainReference(plan.version);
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

  // Queue a uniqueness check before native writes. Read callbacks can arrive
  // too late once the browser starts unloading the page.
  private guardWrite(tx: IDBTransaction, id: string, generation: number) {
    const generations = tx.objectStore(this.db.replacements.name);
    generations.add(generation, generation);
    generations.delete(generation);
    const unavailable = tx.objectStore(this.db.trash.name);
    unavailable.add({ id });
    unavailable.delete(id);
  }

  async writePractice(change: PracticeWrite): Promise<void> {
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
              [
                progress.name,
                this.db.writers.name,
                closedRounds.name,
                replacements.name,
                this.db.trash.name,
              ],
              "readwrite",
            );
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
          this.guardWrite(tx, change.plan.version.documentId, generation);
          this.writers.guard(tx, id, change.plan.version.documentId);
          const guard = tx.objectStore(closedRounds.name);
          guard.add({ id, round: key[1] });
          guard.delete(key);
          tx.objectStore(progress.name).put(change.progress);
          tx.commit?.();
        });
      } catch (error) {
        await this.checkGeneration();
        if (generation !== this.generation) return this.writePractice(change);
        if (!(await closedRounds.get(key))) throw error;
      }
      return;
    }
    this.savedPlan = undefined;
    const stored = await this.db.transaction(
      "rw",
      [
        plans,
        progress,
        this.db.writers,
        this.db.history,
        this.db.replacements,
        this.db.versions,
        this.db.documents,
      ],
      async (tx) => {
        await this.checkGeneration();
        const prior = await this.db.history.get({ id });
        if (change.kind === "save") {
          if (!canSaveRound(prior, change.progress.primary)) return;
          await this.writers.require(id, change.plan.version.documentId);
          await this.retainReference(change.plan.version);
          const writes = [
            progress.put(change.progress),
            plans.put({ id, plan: change.plan }),
          ];
          tx.idbtrans.commit?.();
          await Promise.all(writes);
          return id;
        } else {
          const removed = await plans.get(id);
          if (
            removed &&
            !(await this.db.documents.get(removed.plan.version.documentId))
          )
            throw new Error("Document unavailable");
          if (removed)
            await this.writers.finish(
              id,
              removed.plan.version.documentId,
              true,
            );
          await progress.delete(id);
          if (!prior) {
            await plans.delete(id);
            if (removed) await this.db.prune(removed.plan.version.documentId);
          }
        }
      },
    );
    this.savedPlan = stored;
  }

  async backupSchedule() {
    return (await this.db.backups.get("schedule")) ?? newSchedule();
  }
  watchSchedule(next: (schedule: BackupSchedule) => void, error: () => void) {
    const watcher = liveQuery(() => this.backupSchedule()).subscribe({
      next,
      error,
    });
    return () => watcher.unsubscribe();
  }
  changeBackupSchedule(change: ScheduleChange) {
    return this.db.transaction(
      "rw",
      this.db.backups,
      this.db.replacements,
      async () => {
        await this.checkGeneration();
        const schedule = await this.backupSchedule();
        if ("enabled" in change) schedule.enabled = change.enabled;
        else
          schedule.lastExport = Math.max(
            schedule.lastExport ?? 0,
            change.lastExport,
          );
        await this.db.backups.put(schedule, "schedule");
      },
    );
  }

  async previewErase() {
    const { previewErase } = await import("./backup");
    return previewErase(this.db, () => this.checkGeneration());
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
    // Another tab can erase the library while the worker is still parsing.
    // Check again after capturing the preview stamp used by Replace.
    await this.checkGeneration();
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
    return [...new Set(entry.ignoredKeys?.map(canonicalKey))];
  }
  async setIgnored(id: string, key: string, ignored: boolean) {
    parseItemKey(key, id);
    const { documents, replacements } = this.db;
    await this.db.transaction("rw", documents, replacements, async () => {
      await this.checkGeneration();
      const keys = new Set(await this.readIgnored(id));
      if (ignored) keys.add(canonicalKey(key));
      else keys.delete(canonicalKey(key));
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

  async match(copy: DocumentCopy): Promise<ImportMatch> {
    return (await this.inspectImport(copy)).match;
  }

  inspectImport({ name, source }: DocumentCopy) {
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
      return {
        sameContent: matching.map((item) => item.id),
        match: importMatch({
          exactId: matching.find((d) => d.name === name.trim())?.id,
          sameName: !!(await documents
            .where("name")
            .equals(name.trim())
            .count()),
          sameSource: matching.length > 0,
        }),
      };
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
      this.db.backups,
      async () => {
        await this.checkGeneration();
        const now = Date.now();
        const schedule = await this.backupSchedule();
        if (schedule.startedAt === null)
          await this.db.backups.put(
            { ...schedule, startedAt: now },
            "schedule",
          );
        await documents.add({
          ...(draw && { draw }),
          id: document.id,
          versionId: document.version.id,
          name: name.trim(),
          favorite: false,
          createdAt: now,
          openedAt: now,
          ...sourceSummary(source),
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

  readEditor(id: string) {
    const { documents, versions, editorDrafts, replacements } = this.db;
    return this.db.transaction(
      "r",
      [documents, versions, editorDrafts, replacements],
      async () => {
        await this.checkGeneration();
        const { version } = await this.readDocument(id);
        this.opened.set(version, this.generation!);
        const row = await editorDrafts.get({ documentId: id });
        return { version, draft: row?.source, token: row?.token || undefined };
      },
    );
  }

  async readDraft(id: string) {
    return (await this.db.editorDrafts.get({ documentId: id }))?.source;
  }

  // Queue the entire transaction synchronously on pagehide. The unique document
  // index rejects the insert if a different draft or revision owns the slot.
  async writeDraft(
    base: DocumentVersion,
    previousToken: string | undefined,
    source: string,
    nextToken = source === base.source ? undefined : newId(),
  ): Promise<string> {
    const { editorDrafts, replacements } = this.db;
    const generation = this.generation;
    if (generation === undefined)
      throw new Error("Open the document before editing");
    if (this.opened.get(base) !== generation) {
      const { version } = await this.readEditor(base.documentId);
      if (version.id !== base.id) throw new Error("Missing Document Version");
      this.opened.set(base, generation);
    }
    const token = nextToken ?? "";
    const documentId = base.documentId;
    await new Promise<void>((resolve, reject) => {
      const tx = this.db
        .backendDB()
        .transaction(
          [editorDrafts.name, replacements.name, this.db.trash.name],
          "readwrite",
        );
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      this.guardWrite(tx, documentId, generation);
      const drafts = tx.objectStore(editorDrafts.name);
      drafts.delete([documentId, base.id, previousToken ?? ""]);
      drafts.add({
        documentId,
        versionId: base.id,
        token,
        ...(token && { source }),
      });
      tx.commit?.();
    }).catch(async (error: unknown) => {
      await this.checkGeneration();
      if (this.generation === generation) throw error;
      await this.writeDraft(base, previousToken, source, nextToken);
    });
    return token;
  }

  revise(
    base: DocumentVersion,
    previousToken: string | undefined,
    source: string,
    options?: {
      rename?: { name: string; previousName: string };
      archivedKeys?: string[] | undefined;
    },
  ) {
    const { documents, versions, editorDrafts, replacements } = this.db;
    const id = base.documentId;
    const rename = options?.rename;
    return this.db.transaction(
      "rw",
      [documents, versions, editorDrafts, replacements, this.db.plans],
      async () => {
        await this.checkGeneration();
        const entry = await documents.get(id);
        const slot = await editorDrafts.get({ documentId: id });
        if (
          !entry ||
          (rename && entry.name !== rename.previousName) ||
          entry.versionId !== base.id ||
          (slot?.token ?? "") !== (previousToken ?? "")
        )
          throw new Error("Document or draft changed");
        const version = reviseDocument(base, source, newId());
        if (version !== base) {
          await versions.add(version);
          await this.db.prune(id);
        }
        await documents.update(id, {
          versionId: version.id,
          name: rename?.name.trim() || entry.name,
          ...(options?.archivedKeys && { archivedKeys: options.archivedKeys }),
          openedAt: Date.now(),
          ...sourceSummary(source),
        });
        if (slot) await editorDrafts.delete([id, base.id, slot.token]);
        await editorDrafts.add({
          documentId: id,
          versionId: version.id,
          token: "",
        });
        this.opened.set(version, this.generation!);
        return { id, version };
      },
    );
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
