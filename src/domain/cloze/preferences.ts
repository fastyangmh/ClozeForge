import type { DrawSettings } from "./practice";

export type DrawChange = { before: DrawSettings; next: DrawSettings };

// Apply only current edits over a saved Document or another tab's changes.
export function mergeSettings<T extends DrawSettings>(
  stored: T,
  before: T,
  next: T,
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
