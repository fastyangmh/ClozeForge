import type { Document } from "../document/document";
import { eligibleRuns } from "../document/eligibility";
import { itemKey, parseItemKey } from "./identity";
import { collectCandidates, type PracticeSettings } from "./practice";
import { manualMarks } from "./manual";
import { sentenceCandidates } from "./sentences";
import { wordCandidates } from "./words";
import type { RuleProgress } from "./rules";

export type RevisionInput = {
  document: Document;
  source: string;
  settings: PracticeSettings;
  knownKeys?: readonly string[];
  archivedKeys?: readonly string[];
};

// Newly discovered items follow the document's draw settings. Also check the
// types the learner has studied, even when the current draw omits those types.
function identities(
  document: Document,
  settings: PracticeSettings,
  tracked: Set<string>,
  progress?: RuleProgress,
) {
  const { tree, candidates, eligibility, results } = collectCandidates(
    document,
    { ...settings, ignoredKeys: [], amount: { kind: "all" } },
    progress,
  );
  if (results.some((result) => result.error))
    throw new Error("Invalid document rules");
  const keys = new Set(candidates.map((item) => item.key));
  if (!tracked.size) return keys;
  const types = new Set(Array.from(tracked, (key) => parseItemKey(key).type));
  function include(key: string) {
    if (tracked.has(key)) keys.add(key);
  }
  if (types.has("custom"))
    for (const mark of manualMarks(tree, eligibility))
      include(itemKey(document.id, "custom", mark.answer));
  for (const run of eligibleRuns(tree, eligibility)) {
    if (types.has("word"))
      for (const word of wordCandidates(run.text, {
        english: false,
        chinese: false,
      }))
        include(itemKey(document.id, "word", word.segment));
    if (types.has("sentence"))
      for (const sentence of sentenceCandidates(run.text))
        include(itemKey(document.id, "sentence", sentence.segment));
  }
  return keys;
}

// This resemblance is only a warning. It never selects an identity or uses
// the learner's grading preferences.
function resemblance(key: string) {
  const { type, answer } = parseItemKey(key);
  return JSON.stringify([
    type,
    answer.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim(),
  ]);
}
export function compareRevision(
  {
    document,
    source,
    settings,
    knownKeys = [],
    archivedKeys = [],
  }: RevisionInput,
  progress?: RuleProgress,
) {
  const belongs = (key: string) => parseItemKey(key).documentId === document.id;
  const archived = new Set(archivedKeys.filter(belongs));
  const tracked = new Set([...knownKeys.filter(belongs), ...archived]);
  const before = identities(document, settings, tracked, progress);
  const after = identities(
    { ...document, version: { ...document.version, source } },
    settings,
    tracked,
    progress,
  );
  for (const key of tracked) if (!archived.has(key)) before.add(key);
  const known = new Set([...before, ...archived]);
  const similar = new Set(Array.from(known, resemblance));
  let retained = 0,
    added = 0,
    uncertain = 0,
    removed = 0;
  for (const key of after) {
    if (known.has(key)) retained++;
    else if (similar.has(resemblance(key))) uncertain++;
    else added++;
    archived.delete(key);
  }
  for (const key of before)
    if (!after.has(key)) {
      archived.add(key);
      removed++;
    }
  return { retained, added, removed, uncertain, archivedKeys: [...archived] };
}
export type RevisionPreview = ReturnType<typeof compareRevision>;
