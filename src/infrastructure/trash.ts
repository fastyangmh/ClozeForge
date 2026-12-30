import { describeDocument } from "../domain/document/library";
import type { Database } from "./database";

export type Removal =
  { kind: "trash" | "purge"; id: string } | { kind: "empty" };
async function inspect(db: Database, operation: Removal) {
  const source = operation.kind === "trash" ? db.documents : db.trash;
  const entries =
    operation.kind === "empty"
      ? await db.trash.toArray()
      : await source.where(":id").equals(operation.id).toArray();
  const ids = entries.map((entry) => entry.id);
  if (!entries.length) throw new Error("Document unavailable");
  const plans = await db.plans
    .where("plan.version.documentId")
    .anyOf(ids)
    .primaryKeys();
  const drafts = await db.editorDrafts.where("documentId").anyOf(ids).toArray();
  const counts = {
    documents: ids.length,
    versions: await db.versions.where("documentId").anyOf(ids).count(),
    sessions: await db.history.where("documentId").anyOf(ids).count(),
    unfinished: await db.progress.where(":id").anyOf(plans).count(),
    drafts: drafts.filter((draft) => draft.source !== undefined).length,
  };
  return {
    ids,
    plans,
    counts,
    label: entries.map(describeDocument).join("\n"),
    stamp: JSON.stringify([entries, plans, counts, drafts.map((d) => d.token)]),
  };
}

export async function previewRemoval(
  db: Database,
  operation: Removal,
  check: () => Promise<void>,
) {
  const preview = await db.transaction("r", db.tables, async () => {
    await check();
    return inspect(db, operation);
  });
  return {
    ids: preview.ids,
    counts: preview.counts,
    label: preview.label,
    confirm: () =>
      db.transaction("rw", db.tables, async () => {
        await check();
        const current = await inspect(db, operation);
        if (current.stamp !== preview.stamp)
          throw new Error("Data changed since preview");
        if (operation.kind !== "trash") {
          const { ids, plans } = current;
          await db.writers.where("documentId").anyOf(ids).delete();
          await db.progress.bulkDelete(plans);
          await db.plans.bulkDelete(plans);
          await db.closedRounds.where("id").anyOf(plans).delete();
          await db.history.where("documentId").anyOf(ids).delete();
          await db.versions.where("documentId").anyOf(ids).delete();
          await db.editorDrafts.where("documentId").anyOf(ids).delete();
          await db.summaries.bulkDelete(ids);
          await db.trash.bulkDelete(ids);
          // Retire stale draft and practice writers without retaining deleted ids.
          const currentGeneration = await db.replacements.count();
          await db.replacements.add("purge", currentGeneration);
          return currentGeneration + 1;
        }
        const target = current.ids[0]!;
        const entry = await db.documents.get(target);
        if (!entry) throw new Error("Missing Document");
        await db.trash.add({ ...entry, trashedAt: Date.now() });
        await db.documents.delete(target);
      }),
  };
}
