import { sourceSummary } from "../domain/document/library";
import { backupVersion } from "./versions";
import { clozeEngineVersion } from "../domain/cloze/selection";
import { reviewAlgorithmVersion } from "../domain/learning/weakness";
import * as z from "zod/mini";

// The file contract is independent of Dexie's migrations.
const text = z.string();
const nonempty = z.string().check(z.minLength(1));
const id = z.string().check(z.regex(/^[a-zA-Z0-9_-]+$/));
const count = z.int().check(z.nonnegative());
const instant = z.int().check(z.nonnegative(), z.maximum(8640000000000000));
const flag = z.boolean();
const clozeType = z.enum(["word", "sentence", "custom"]);
const percent = z.int().check(z.minimum(1), z.maximum(100));
const amount = z.union([
  z.strictObject({ kind: z.literal("all") }),
  z.strictObject({
    kind: z.literal("count"),
    value: z.int().check(z.positive()),
  }),
  z.strictObject({ kind: z.literal("percent"), value: percent }),
]);
const mode = z.enum(["random", "custom"]);
const rules = z.array(
  z.strictObject({
    kind: z.enum(["include", "exclude", "extract"]),
    enabled: flag,
    pattern: text,
    flags: text,
  }),
);
const selectionType = z.enum(["word", "sentence", "custom", "mixed"]);
const mixedTypes = z.enum(["word", "sentence", "both"]);
const settings = {
  mode,
  amount,
  rules,
  clozeType: selectionType,
  parseMarks: flag,
  mixedTypes,
  grading: z.strictObject({
    strict: flag,
    ignoreCase: flag,
    trim: flag,
    collapseWhitespace: flag,
    foldWidth: flag,
    terminalPunctuation: flag,
  }),
  stopWords: z.strictObject({ english: flag, chinese: flag }),
  eligibility: z.strictObject({
    paragraph: flag,
    list: flag,
    quote: flag,
    cell: flag,
    heading: flag,
    code: flag,
    plain: flag,
    emphasis: flag,
    inlineCode: flag,
    link: flag,
    deleted: flag,
  }),
};
// Only the first export format predates these settings.
const legacySettings = {
  ...settings,
  mode: z._default(mode, "random"),
  amount: z._default(amount, { kind: "percent", value: 20 }),
  rules: z._default(rules, []),
  clozeType: z._default(selectionType, "word"),
  parseMarks: z._default(flag, true),
  mixedTypes: z._default(mixedTypes, "word"),
};
const draw = z.strictObject({ ...legacySettings, amount });
const appearance = {
  language: z.enum(["en", "zh-TW", "system"]),
  theme: z.enum(["light", "dark", "system"]),
};
const itemKeys = z.array(nonempty);
const document = {
  id,
  versionId: id,
  name: text,
  favorite: flag,
  trashedAt: z.optional(instant),
  createdAt: instant,
  openedAt: instant,
  sourceLength: count,
  excerpt: text,
  draw: z.optional(draw),
  archivedKeys: z.optional(itemKeys),
  ignoredKeys: z.optional(itemKeys),
};
const version = z.strictObject({
  id,
  documentId: id,
  source: text,
  revision: z.int().check(z.positive()),
});
const span = z.strictObject({ nodeOffset: count, start: count, end: count });
const occurrence = z.strictObject({
  spans: z.array(span).check(z.minLength(1)),
  delimiters: z.optional(z.array(span).check(z.minLength(2))),
});
const item = z.strictObject({
  key: nonempty,
  type: clozeType,
  answer: nonempty,
  occurrences: z.array(occurrence).check(z.minLength(1)),
});
const selection = {
  id,
  versionId: id,
  seed: z.uint32(),
  items: z.array(item).check(z.minLength(1)),
  ...legacySettings,
};
const target = z.int().check(z.positive());
const shortfall = z.nullable(z.enum(["available", "overlap", "context"]));
const review = z.optional(z.strictObject({ only: flag, count: target }));
const planMode = z.enum(["random", "custom", "weakness"]);
const plan = z.discriminatedUnion("engineVersion", [
  z.strictObject({
    ...selection,
    engineVersion: z.literal(1),
    percentage: z.literal(20),
    ignoredKeys: z._default(itemKeys, []),
    target: z.optional(target),
    shortfall: z._default(shortfall, null),
  }),
  z.strictObject({
    ...selection,
    engineVersion: z.literal(2),
    mode: z._default(planMode, "random"),
    review,
    percentage: percent,
    amount,
    ignoredKeys: itemKeys,
    target,
    shortfall,
  }),
]);
const attempt = z.strictObject({
  at: instant,
  durationMs: count,
  correct: flag,
});
const hints = z
  .array(
    z.strictObject({
      at: instant,
      level: z.int().check(z.minimum(1), z.maximum(5)),
    }),
  )
  .check(z.maxLength(5));
const response = {
  outcome: z.enum([
    "unanswered",
    "recalled",
    "assisted",
    "forgotten",
    "selfAssessed",
  ]),
  revealedAt: z.nullable(instant),
  assessedAt: z.nullable(instant),
  attempts: z.array(attempt),
  durationMs: count,
};
const result = z.strictObject({
  key: nonempty,
  answer: nonempty,
  ...response,
  hints,
});
const round = {
  results: z.array(result),
  durationMs: count,
  completedAt: instant,
};
const history = z.strictObject({
  id,
  documentId: id,
  versionId: id,
  ...round,
  retries: z.array(z.strictObject(round)),
});
const progress = z.strictObject({
  id,
  updatedAt: instant,
  status: z.enum(["inProgress", "paused"]),
  durationMs: count,
  focus: count,
  occurrence: count,
  retry: flag,
  items: z
    .array(
      z.strictObject({
        key: nonempty,
        progress: z.strictObject({
          ...response,
          hints: z.strictObject({
            events: hints,
            clue: text,
            length: count,
            exhausted: flag,
          }),
          errors: count,
          focusedAt: z.null(),
          focusedMsAtLastAttempt: count,
          composing: z.literal(false),
          revealedFrom: count,
          draft: text,
          incorrect: flag,
        }),
      }),
    )
    .check(z.minLength(1)),
});

const editorDrafts = z.array(
  z.strictObject({ documentId: id, versionId: id, source: text }),
);
const common = {
  format: z.literal("ClozeForge"),
  appVersion: nonempty,
  exportedAt: z.iso.datetime(),
  versions: z.array(version),
  draft: text,
  history: z.array(history),
  progress: z.array(progress),
};
const versioned = {
  ...common,
  schemaVersion: z.int().check(z.positive()),
  clozeEngineVersion: z.literal(clozeEngineVersion),
  reviewAlgorithmVersion: z.literal(reviewAlgorithmVersion),
  documents: z.array(
    z.strictObject({
      ...document,
      draw: z.optional(z.strictObject(settings)),
    }),
  ),
  editorDrafts,
  draftDraw: z.optional(z.strictObject(settings)),
  preferences: z.strictObject({ ...settings, ...appearance }),
  plans: z.array(
    z.strictObject({
      ...selection,
      ...settings,
      mode: planMode,
      review,
      engineVersion: z.literal([1, clozeEngineVersion]),
      percentage: percent,
      ignoredKeys: itemKeys,
      target,
      shortfall,
    }),
  ),
};
const file = z.discriminatedUnion("formatVersion", [
  z.strictObject({
    ...common,
    formatVersion: z.literal(1),
    documents: z.array(
      z.strictObject({ ...document, excerpt: z.optional(text) }),
    ),
    editorDrafts: z._default(editorDrafts, []),
    draftDraw: z.optional(draw),
    preferences: z.strictObject({ ...legacySettings, ...appearance }),
    plans: z.array(plan),
  }),
  z.strictObject({ ...versioned, formatVersion: z.literal(2) }),
  z.strictObject({
    ...versioned,
    formatVersion: z.literal(backupVersion),
    reminders: flag,
  }),
]);
export function parseBackup(text: string) {
  const data = file.parse(JSON.parse(text));
  if (data.formatVersion !== 1) return data;
  const sources = new Map(data.versions.map((v) => [v.id, v.source]));
  return {
    ...data,
    documents: data.documents.map((doc) => ({
      ...doc,
      excerpt:
        doc.excerpt ?? sourceSummary(sources.get(doc.versionId) ?? "").excerpt,
    })),
  };
}
export type Backup = ReturnType<typeof parseBackup>;
