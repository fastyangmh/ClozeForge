import type { SavedPreferences } from "../app/preferences";
import type { ImportMatch } from "../domain/document/library";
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
  }
}

export class LocalLibrary implements LibraryStorage {
  constructor(private readonly db: Database) {}

  loadPreferences() {
    return this.db.preferences.get("defaults");
  }
  async savePreferences(values: SavedPreferences) {
    await this.db.preferences.put(values, "defaults");
  }

  match(name: string, source: string): Promise<ImportMatch> {
    const { documents, versions } = this.db;
    return this.db.transaction(
      "r",
      documents,
      versions,
      async (): Promise<ImportMatch> => {
        const candidates = await documents
          .where("sourceLength")
          .equals(source.length)
          .toArray();
        const copies = await versions.bulkGet(
          candidates.map((d) => d.versionId),
        );
        let sameSource = false;
        for (const [index, entry] of candidates.entries()) {
          if (copies[index]?.source !== source) continue;
          if (entry.name === name.trim())
            return { kind: "exact", id: entry.id };
          sameSource = true;
        }
        if (sameSource) return { kind: "source" };
        return {
          kind: (await documents.where("name").equals(name.trim()).count())
            ? "name"
            : "new",
        };
      },
    );
  }

  list() {
    return this.db.documents.orderBy("openedAt").reverse().toArray();
  }

  async create(name: string, source: string) {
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
