import { sourceSummary } from "../domain/document/library";
import type { PracticeProgress } from "../features/practice/session";
import type { Database } from "./database";
import {
  selectionSettings,
  clozeEngineVersion,
} from "../domain/cloze/selection";
import { defaultAmount } from "../domain/cloze/amount";
import type { DrawSettings } from "../domain/cloze/practice";
import { fromEvents, rebuildStatistics } from "../domain/learning/history";

function completeSettings<T extends DrawSettings>(settings: T) {
  return {
    ...settings,
    ...selectionSettings(settings),
    amount: settings.amount ?? defaultAmount,
    rules: settings.rules ?? [],
  };
}

// Early snapshots could retain the occurrence of a previously focused item.
export function restoreFocus(row: PracticeProgress) {
  const focused = row.items[row.focus]?.progress;
  if (focused?.outcome === "selfAssessed")
    row.occurrence = focused.revealedFrom;
}

export function clearSubmittedDrafts(items: PracticeProgress["items"]) {
  for (const { progress } of items) if (progress.incorrect) progress.draft = "";
}

// Run in the versionchange transaction. Keep the stored tree, item order,
// keys and spans. A newer tokenizer must never redraw an earlier session.
export async function upgradeLibrary(db: Database) {
  await db.preferences.toCollection().modify((row) => {
    Object.assign(row, completeSettings(row));
  });
  for (const table of [db.documents, db.trash]) {
    // Early v1 summaries predate excerpts. Resolve their immutable version
    // in the same transaction before they can be exported.
    const missing = await table
      .filter((entry) => entry.excerpt === undefined)
      .toArray();
    for (const entry of missing) {
      const version = await db.versions.get(entry.versionId);
      if (version?.documentId !== entry.id)
        throw new Error("Missing Document Version");
      await table.update(entry.id, sourceSummary(version.source));
    }
    await table.toCollection().modify((entry) => {
      if (entry.draw) entry.draw = completeSettings(entry.draw);
    });
  }
  await db.plans.toCollection().modify((row) => {
    const { plan } = row;
    if (plan.engineVersion !== 1 && plan.engineVersion !== clozeEngineVersion)
      throw new Error("Unsupported cloze engine");
    row.plan = {
      ...completeSettings(plan),
      target: plan.target ?? plan.items.length,
      shortfall: plan.shortfall ?? null,
      ignoredKeys: plan.ignoredKeys ?? [],
    };
  });
  const records = await db.history.toArray();
  const sessions = new Map(records.map((row) => [row.id, row]));
  await db.progress.toCollection().modify((row) => {
    const primary = sessions.get(row.id);
    if (Boolean(primary) !== Boolean(row.primary))
      throw new Error("Inconsistent Retry Round");
    row.primary = primary ? fromEvents(primary) : null;
    clearSubmittedDrafts(row.items);
    restoreFocus(row);
  });
  await db.closedRounds.clear();
  await db.indexClosedRounds(records);
  await db.summaries.clear();
  await db.summaries.bulkPut(rebuildStatistics(records));
}
