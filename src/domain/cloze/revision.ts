import type { Document, RevisionPreview } from "../document/document";
import { eligibleRuns } from "../document/eligibility";
import {
  canonicalKey,
  canonicalContent,
  itemKey,
  parseItemKey,
} from "./identity";
import { collectCandidates, type PracticeSettings } from "./practice";
import type { Eligibility } from "../document/eligibility";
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
const allText: Eligibility = {
  paragraph: true,
  heading: true,
  list: true,
  quote: true,
  cell: true,
  code: true,
  plain: true,
  emphasis: true,
  inlineCode: true,
  link: true,
  deleted: true,
};
export class RevisionRuleError extends Error {
  constructor(readonly index: number) {
    super("Invalid revision rule");
  }
}
function identities(
  document: Document,
  settings: PracticeSettings,
  tracked: Set<string>,
  progress?: RuleProgress,
) {
  const { tree, candidates, results } = collectCandidates(
    document,
    { ...settings, ignoredKeys: [], amount: { kind: "all" } },
    progress,
  );
  const invalid = results.findIndex((result) => result.error);
  if (invalid >= 0) throw new RevisionRuleError(invalid);
  const keys = new Set(candidates.map((item) => item.key));
  if (!tracked.size) return keys;
  const missing = Array.from(tracked)
    .filter((key) => !keys.has(key))
    .map((key) => parseItemKey(key));
  if (!missing.length) return keys;
  const types = new Set(missing.map((item) => item.type));
  function include(key: string) {
    if (tracked.has(key)) keys.add(key);
  }
  // Eligibility limits draws, not whether previously studied text still exists.
  const runs = eligibleRuns(tree, allText);
  if (types.has("custom")) {
    const text = runs.map((run) => canonicalContent(run.text)).join("\u0000");
    for (const item of missing)
      if (item.type === "custom" && text.includes(item.answer))
        keys.add(item.key);
  }
  for (const run of runs) {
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
): RevisionPreview {
  const belongs = (key: string) => parseItemKey(key).documentId === document.id;
  const archived = new Set(archivedKeys.filter(belongs).map(canonicalKey));
  const tracked = new Set([
    ...knownKeys.filter(belongs).map(canonicalKey),
    ...archived,
  ]);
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
