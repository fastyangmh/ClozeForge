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

// Run in the versionchange transaction. Keep the stored tree, item order,
// keys and spans. A newer tokenizer must never redraw an earlier session.
export async function upgradeLibrary(db: Database) {
  await db.preferences.toCollection().modify((row) => {
    Object.assign(row, completeSettings(row));
  });
  for (const table of [db.documents, db.trash]) {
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
    const focused = row.items[row.focus]?.progress;
    if (focused?.outcome === "selfAssessed")
      row.occurrence = focused.revealedFrom;
  });
  await db.closedRounds.clear();
  await db.indexClosedRounds(records);
  await db.summaries.clear();
  await db.summaries.bulkPut(rebuildStatistics(records));
}
