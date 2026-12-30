import { pairedWords } from "../../../test/pairedWords";
import { test, expect } from "vitest";
import { createDocument } from "../document/document";
import { itemKey, startPractice, redrawPractice } from "./practice";

const all = { kind: "all" } as const;
const count = (value: number) => ({ kind: "count" as const, value });
const tokens = (n: number) => Array.from({ length: n }, (_, i) => "Term" + i);

test("All bypasses spacing, never Ignore, Exclude, stop words or structural exclusions", () => {
  const doc = createDocument(
    "d",
    "# Heading\n\n{{the}} {{skip}} Keep Blocked Keep Hidden the Tail `code`",
  );
  const plan = startPractice(doc, 0, {
    clozeType: "mixed",
    amount: all,
    ignoredKeys: [
      itemKey("d", "word", "Hidden"),
      itemKey("d", "custom", "skip"),
      itemKey("d", "word", "skip"),
    ],
    rules: [{ kind: "exclude", pattern: "Blocked", enabled: true, flags: "u" }],
  })!;
  expect(
    plan.items.map((i) => [i.type, i.answer, i.occurrences.length]),
  ).toEqual([
    ["custom", "the", 1],
    ["word", "Keep", 2],
    ["word", "Tail", 1],
  ]);
  expect(redrawPractice(plan, 71)?.items).toEqual(plan.items);
});

test("selected manual marks, extracted phrases, Sentences and Words resolve to non-overlapping spans in priority order", () => {
  const doc = createDocument(
    "d",
    "Use {{port 6379}}. Try port 6379. This phrase. Tail.",
  );
  const settings = {
    clozeType: "mixed",
    mixedTypes: "both",
    amount: all,
    rules: ["6379", "port (\\d+)", "Try port", "Tail"].map((pattern) => ({
      kind: "extract" as const,
      pattern,
      enabled: true,
      flags: "u",
    })),
  } as const;
  const plan = startPractice(doc, 0, settings)!;
  expect(
    plan.items.map((i) => [i.type, i.answer, i.occurrences.length]),
  ).toEqual([
    ["word", "Use", 1],
    ["custom", "port 6379", 2],
    ["word", "Try", 1],
    ["sentence", "This phrase", 1],
    ["custom", "Tail", 1],
  ]);
  const positions = new Set<string>();
  for (const item of plan.items)
    for (const occurrence of item.occurrences)
      for (const span of [
        ...occurrence.spans,
        ...(occurrence.delimiters ?? []),
      ])
        for (let i = span.start; i < span.end; i++) {
          const id = span.nodeOffset + "-" + i;
          expect(positions.has(id)).toBe(false);
          positions.add(id);
        }
});
test("ordinary Words keep context in each sentence and explain 37 feasible items in a 50-item request", () => {
  const source = pairedWords;
  const plan = startPractice(createDocument("d", source), 12, {
    amount: count(50),
  })!;
  expect(plan.target).toBe(50);
  expect(plan.items).toHaveLength(37);
  expect(plan.shortfall).toBe("context");
  expect(new Set(plan.items.map((i) => i.answer.match(/\d+$/)?.[0])).size).toBe(
    37,
  );
  expect(
    startPractice(createDocument("d", source), 12, { amount: all })?.items,
  ).toHaveLength(74);
});

test("a repeated term consumes every position together, leaving alternatives visible with no adjacent Word blanks", () => {
  const doc = createDocument(
    "d",
    "Redis Redis Redis Redis Redis cache storage database memory network.",
  );
  const plan = startPractice(doc, 0, { amount: count(4) })!;
  expect(plan.items.some((i) => i.answer === "Redis")).toBe(false);
  const words = doc.version.source.replace(".", "").split(" ");
  const positions = plan.items.map((i) => words.indexOf(i.answer));
  expect(positions.every((n, i) => !i || n - positions[i - 1]! > 1)).toBe(true);
  expect(positions.length).toBeGreaterThan(0);
  expect(positions.length).toBeLessThanOrEqual(3);
  expect(
    startPractice(doc, 0, { amount: all })?.items[0]?.occurrences,
  ).toHaveLength(5);
});

test("ordinary percentage and count draws avoid adjacent Words and keep at least 60% readable", () => {
  const terms = tokens(20);
  const doc = createDocument("d", terms.join(" "));
  for (const seed of [0, 3, 10, 150, 420]) {
    for (const amount of [count(18), { kind: "percent", value: 90 }] as const) {
      const plan = startPractice(doc, seed, { amount })!;
      const indices = plan.items.map((i) => terms.indexOf(i.answer));
      expect(indices.length).toBeGreaterThanOrEqual(6);
      expect(indices.length).toBeLessThanOrEqual(8);
      expect(indices.every((n, i) => !i || n - indices[i - 1]! > 1)).toBe(true);
      expect(plan.shortfall).toBe("context");
    }
  }
});

test("a positive percentage never yields zero, and tiny notes explain limited supply", () => {
  const doc = createDocument("d", "Redis");
  expect(
    startPractice(doc, 0, { amount: { kind: "percent", value: 1 } })?.items,
  ).toHaveLength(1);
  expect(startPractice(doc, 0, { amount: count(5) })).toMatchObject({
    target: 5,
    shortfall: "available",
  });
});

test("Words leave context even when Custom spans already hide most of the sentence", () => {
  for (const source of ["{{red and blue}} green", "red and blue green"]) {
    const plan = startPractice(createDocument("d", source), 0, {
      clozeType: "mixed",
      amount: count(2),
      rules: [
        { kind: "extract", pattern: "red and blue", enabled: true, flags: "u" },
      ],
    })!;
    expect(plan.items.map((item) => item.answer)).toEqual(["red and blue"]);
    expect(plan.shortfall).toBe("context");
  }
});

test("after overlapping regex matches compete, another available extraction can fill the target", () => {
  const plan = startPractice(createDocument("d", "Word one. Second."), 1, {
    clozeType: "custom",
    amount: count(2),
    rules: ["Word", "Word one", "Second"].map((pattern) => ({
      kind: "extract",
      pattern,
      enabled: true,
      flags: "u",
    })),
  })!;
  expect(plan.items.map((i) => i.answer)).toEqual(["Word one", "Second"]);
  expect(plan.shortfall).toBeNull();
});
test("backfilling retains the selected winner even when an unselected extraction spans both answers", () => {
  const plan = startPractice(createDocument("d", "Alpha Beta Gamma Delta"), 1, {
    clozeType: "custom",
    amount: count(2),
    rules: ["Alpha Beta", "Beta", "Beta Gamma Delta", "Gamma Delta"].map(
      (pattern) => ({ kind: "extract", pattern, enabled: true, flags: "u" }),
    ),
  })!;
  expect(plan.items.map((i) => i.answer)).toEqual([
    "Alpha Beta",
    "Gamma Delta",
  ]);
});
test.each([
  "Redis Redis. Redis stores cache data safely.",
  "Redis Redis cache stores data.",
  "Redis. Redis stores cache data safely.",
])(
  "ordinary Words avoid erasing or clustering in short sentences in %s",
  (source) => {
    const plan = startPractice(createDocument("d", source), 0, {
      amount: count(1),
    })!;
    expect(plan.items[0]!.answer).not.toBe("Redis");
    expect(
      startPractice(createDocument("d", source), 0, { amount: all })!.items[0]!
        .answer,
    ).toBe("Redis");
  },
);
test("Random favors unseen then less recently practiced items, Custom follows the configured rules without a history bias", () => {
  const doc = createDocument("d", "Redis Kafka SQLite");
  const recency = new Map([
    [itemKey("d", "word", "Redis"), 100],
    [itemKey("d", "word", "Kafka"), 50],
  ]);
  expect(startPractice(doc, 0, {}, { recency })?.items[0]?.answer).toBe(
    "SQLite",
  );
  expect(
    startPractice(doc, 0, { mode: "custom" }, { recency })?.items[0]?.answer,
  ).toBe("Redis");
  recency.set(itemKey("d", "word", "SQLite"), 200);
  expect(startPractice(doc, 0, {}, { recency })?.items[0]?.answer).toBe(
    "Kafka",
  );
  expect(
    startPractice(
      doc,
      0,
      {
        mode: "custom",
        rules: [
          { kind: "exclude", pattern: "Redis", enabled: true, flags: "u" },
        ],
      },
      { recency },
    )?.items[0]?.answer,
  ).toBe("Kafka");
});
