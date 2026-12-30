import type { PracticeSession } from "../domain/cloze/practice";
import type { PracticeProgress } from "../features/practice/session";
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
import { Dexie, type Table } from "dexie";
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
  }
}

export class LocalLibrary implements LibraryStorage, PracticeStorage {
  constructor(private readonly db: Database) {}
  private savedPlan: string | undefined;

  readPractice() {
    const { plans, progress } = this.db;
    return this.db.transaction("r", plans, progress, async () => {
      const saved = await progress.orderBy("updatedAt").last();
      if (!saved) return null;
      const selection = await plans.get(saved.id);
      if (!selection) throw new Error("Missing Practice Session plan");
      this.savedPlan = saved.id;
      return { plan: selection.plan, progress: saved };
    });
  }

  async writePractice(change: PracticeWrite) {
    const { plans, progress } = this.db;
    // Enqueue the snapshot directly, without a read round trip before a pause or page exit.
    if (change.kind === "save" && this.savedPlan === change.progress.id) {
      await this.db.transaction("rw", progress, (tx) => {
        const write = progress.put(change.progress);
        // Ask IndexedDB to commit as soon as the request is queued. A navigation can
        // destroy the page before its success callback would trigger auto-commit.
        tx.idbtrans.commit?.();
        return write;
      });
      return;
    }
    this.savedPlan = undefined;
    await this.db.transaction("rw", plans, progress, async () => {
      if (change.kind === "save") {
        const { id } = change.progress;
        await Promise.all([
          plans.put({ id, plan: change.plan }),
          progress.put(change.progress),
        ]);
      } else {
        const id = sessionId(change);
        await Promise.all([progress.delete(id), plans.delete(id)]);
      }
    });
    this.savedPlan = change.kind === "save" ? change.progress.id : undefined;
  }

  loadPreferences() {
    return this.db.preferences.get("defaults");
  }
  async savePreferences(next: SavedPreferences, previous?: SavedPreferences) {
    const { preferences } = this.db;
    await this.db.transaction("rw", preferences, async () => {
      const stored = await preferences.get("defaults");
      const merged =
        stored && previous ? mergeSettings(stored, previous, next) : next;
      await preferences.put(merged, "defaults");
    });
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

  async create({ name, source }: DocumentCopy) {
    const document = createDocument(newId(), source, newId());
    const { documents, versions } = this.db;
    await this.db.transaction("rw", documents, versions, async () => {
      const now = Date.now();
      await documents.add({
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
    });
    return document;
  }

  open(id: string) {
    const { documents, versions } = this.db;
    return this.db.transaction("rw", documents, versions, async () => {
      const entry = await documents.get(id);
      const version = entry && (await versions.get(entry.versionId));
      if (!version || version.documentId !== id)
        throw new Error("Missing Document Version");
      await documents.update(id, { openedAt: Date.now() });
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
    if (!(await this.db.documents.update(id, metadata)))
      throw new Error("Missing Document");
  }
}

// A different tab may have written other fields since this workspace loaded.
function mergeSettings(
  stored: SavedPreferences,
  before: SavedPreferences,
  next: SavedPreferences,
) {
  function changed<T extends object>(current: T, previous: T, values: T): T {
    const result = { ...current };
    for (const key in values)
      if (values[key] !== previous[key]) result[key] = values[key];
    return result;
  }
  return {
    ...changed(stored, before, next),
    grading: changed(stored.grading, before.grading, next.grading),
    stopWords: changed(stored.stopWords, before.stopWords, next.stopWords),
    eligibility: changed(
      stored.eligibility,
      before.eligibility,
      next.eligibility,
    ),
  };
}
