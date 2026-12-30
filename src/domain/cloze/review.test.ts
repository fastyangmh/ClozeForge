import { expect, test } from "vitest";
import { createDocument } from "../document/document";
import type { RecordedEvents } from "../learning/history";
import { startPractice, itemKey } from "./practice";

const words = Array.from({ length: 40 }, (_, i) => "Term" + i);
const doc = createDocument("d", words.map((w) => w + " and the.").join(" "));
const twenty = { kind: "count", value: 20 } as const;
function round(
  answers: string[],
  outcome: "forgotten" | "recalled" = "forgotten",
): RecordedEvents {
  return {
    id: outcome,
    documentId: "d",
    versionId: "v",
    completedAt: 10,
    durationMs: 10,
    retries: [],
    results: answers.map((answer) => ({
      key: itemKey("d", "word", answer),
      answer,
      outcome,
      hints: [],
      revealedAt: outcome === "forgotten" ? 10 : null,
      assessedAt: null,
      durationMs: 1,
      attempts:
        outcome === "recalled"
          ? [{ at: 10, durationMs: 1, correct: true }]
          : [],
    })),
  };
}
test("a 20-item Weakness Review with five eligible weaknesses draws all five plus fifteen other distinct items", () => {
  const weak = words.slice(0, 5);
  const plan = startPractice(
    doc,
    4,
    { mode: "weakness", amount: twenty },
    { records: [round(weak)] },
  )!;
  const answers = plan.items.map((item) => item.answer);
  expect(new Set(answers).size).toBe(20);
  expect(answers.filter((answer) => weak.includes(answer))).toEqual(weak);
  expect(plan.review).toEqual({ only: false, count: 5 });
});

test("a seeded 70/30 review prioritizes High before Medium and changes only tied choices", () => {
  const high = words.slice(0, 10),
    medium = words.slice(10, 20);
  const history = {
    records: [round([...high, ...medium]), round(medium, "recalled")],
  };
  const draw = (seed: number) =>
    startPractice(doc, seed, { mode: "weakness", amount: twenty }, history)!;
  const plan = draw(3);
  expect(plan.review?.count).toBe(14);
  expect(plan.items).toHaveLength(20);
  expect(plan.items.filter((i) => high.includes(i.answer))).toHaveLength(10);
  expect(plan.items.filter((i) => medium.includes(i.answer))).toHaveLength(4);
  expect(draw(3).items).toEqual(plan.items);
  expect(draw(7).items).not.toEqual(plan.items);
});

test("weak-only keeps the fixed target and reports the shortfall without filling with other items", () => {
  const plan = startPractice(
    doc,
    5,
    { mode: "weakness", weakOnly: true, amount: twenty },
    { records: [round(words.slice(0, 5))] },
  )!;
  expect(plan.items.map((item) => item.answer)).toEqual(words.slice(0, 5));
  expect(plan).toMatchObject({
    target: 20,
    shortfall: "available",
    review: { count: 5, only: true },
  });
});

test("excluded, absent and ignored weaknesses never silently start a Random session", () => {
  const note = createDocument(
    "d",
    "# Heading\n\nRedis Redis and Kafka. Zoo and the.",
  );
  const settings = {
    mode: "weakness",
    amount: twenty,
    ignoredKeys: [itemKey("d", "word", "Redis")],
    rules: [{ kind: "exclude", pattern: "Kafka", flags: "u", enabled: true }],
  } as const;
  const history = { records: [round(["Other", "Heading", "Redis", "Kafka"])] };
  expect(startPractice(note, 0, settings, history)).toBeNull();
  expect(startPractice(note, 0, { mode: "weakness" })).toBeNull();
  expect(
    startPractice(note, 0, { ...settings, mode: "random" })?.items.map(
      (i) => i.answer,
    ),
  ).toEqual(["Zoo"]);
});

test("a crowded High Word yields its slot to another weakness before mixing in other material", () => {
  const note = createDocument(
    "d",
    "Dense Dense Dense Dense next. " + doc.version.source,
  );
  const history = { records: [round(["Dense", ...words.slice(0, 17)])] };
  for (const seed of [0, 3, 25]) {
    const plan = startPractice(
      note,
      seed,
      { mode: "weakness", amount: twenty },
      history,
    )!;
    expect(plan.review?.count).toBe(14);
    expect(plan.items.some((i) => i.answer === "Dense")).toBe(false);
  }
});

test("a Medium extraction cannot take the only review slot from a High Word of another type", () => {
  const terms = round(["Term0", "Term2"]);
  const recovered = round(["Term2"], "recalled");
  for (const record of [terms, recovered]) {
    for (const result of record.results)
      if (result.answer === "Term2")
        result.key = itemKey("d", "custom", "Term2");
  }
  const settings = {
    mode: "weakness",
    amount: { kind: "count", value: 1 },
    rules: [
      { kind: "extract", pattern: "Term2\\b", flags: "u", enabled: true },
    ],
  } as const;
  const plan = startPractice(doc, 0, settings, {
    records: [terms, recovered],
  })!;
  expect(plan.items.map((i) => i.answer)).toEqual(["Term0"]);
});

test("Random favors unseen items before previously selected but unanswered items without treating them as weaknesses", () => {
  const seen = round(["Term0"]);
  Object.assign(seen.results[0]!, { outcome: "unanswered", revealedAt: null });
  const note = createDocument("d", "Term0 Term1");
  const history = { records: [seen] };
  expect(
    startPractice(note, 0, { mode: "random" }, history)?.items[0]?.answer,
  ).toBe("Term1");
  expect(startPractice(note, 0, { mode: "weakness" }, history)).toBeNull();
});

test("duplicate occurrences share a slot and fewer eligible items retain the target and explain the shortfall", () => {
  const note = createDocument(
    "d",
    "# Skip\n\nRedis and the. Kafka and the. Redis and the. Zoo and the.",
  );
  const plan = startPractice(
    note,
    0,
    {
      mode: "weakness",
      amount: twenty,
      ignoredKeys: [itemKey("d", "word", "Zoo")],
    },
    { records: [round(["Redis", "Zoo", "Skip"])] },
  )!;
  expect(plan).toMatchObject({
    target: 20,
    shortfall: "available",
    review: { count: 1, only: false },
  });
  expect(
    plan.items.map((item) => [item.answer, item.occurrences.length]),
  ).toEqual([
    ["Redis", 2],
    ["Kafka", 1],
  ]);
});

test("a positive percentage keeps the High item on a short note of isolated labels", () => {
  const note = createDocument("d", "Redis\n\nKafka");
  expect(
    startPractice(
      note,
      1,
      { mode: "weakness" },
      { records: [round(["Redis"])] },
    )?.items.map((i) => i.answer),
  ).toEqual(["Redis"]);
});

test("weak-only ranks all High Words before a Medium extraction even in the final slot", () => {
  const first = round(["Term0", "Term1", "Term2", "Term3"]);
  const second = round(["Term3"], "recalled");
  for (const record of [first, second])
    record.results.at(-1)!.key = itemKey("d", "custom", "Term3");
  const plan = startPractice(
    doc,
    0,
    {
      mode: "weakness",
      weakOnly: true,
      amount: { kind: "count", value: 3 },
      rules: [
        { kind: "extract", pattern: "Term3\\b", flags: "u", enabled: true },
      ],
    },
    { records: [first, second] },
  )!;
  expect(plan.items.map((i) => i.answer)).toEqual(["Term0", "Term1", "Term2"]);
});

test("supplementing a High Word with an extraction cannot erase the entire sentence", () => {
  const note = createDocument("d", "red and blue green");
  const plan = startPractice(
    note,
    5,
    {
      mode: "weakness",
      clozeType: "mixed",
      amount: { kind: "count", value: 2 },
      rules: [
        { kind: "extract", pattern: "red and blue", flags: "u", enabled: true },
      ],
    },
    { records: [round(["green"])] },
  )!;
  expect(plan.items).toHaveLength(1);
  expect(plan.items[0]?.answer).toBe("green");
  expect(plan.shortfall).toBe("context");
});

test("a Mixed review can fit a Sentence alongside a High Word repeated in another sentence", () => {
  const note = createDocument("d", "Redis and the. Redis with the.");
  const settings = {
    mode: "weakness",
    clozeType: "mixed",
    mixedTypes: "both",
    amount: { kind: "count", value: 2 },
  } as const;
  const plan = startPractice(note, 2, settings, {
    records: [round(["Redis"])],
  })!;
  expect(plan.items.map((i) => i.type).sort()).toEqual(["sentence", "word"]);
  expect(plan.items.find((i) => i.type === "word")?.occurrences).toHaveLength(
    1,
  );
  expect(plan.shortfall).toBeNull();
});

test("later non-weak Words keep every already chosen High Sentence when the other pool is large", () => {
  const note = createDocument(
    "d",
    "Alpha one. Beta two. Gamma three. Delta four. Zebra blue. Pony red.",
  );
  const first = round(["Alpha one", "Beta two", "Gamma three", "Delta four"]);
  for (const result of first.results)
    result.key = itemKey("d", "sentence", result.answer);
  const plan = startPractice(
    note,
    5,
    {
      mode: "weakness",
      clozeType: "mixed",
      mixedTypes: "both",
      amount: { kind: "count", value: 5 },
      rules: [
        {
          kind: "exclude",
          pattern: "Zebra blue|Pony red",
          flags: "",
          enabled: true,
        },
      ],
    },
    { records: [first] },
  )!;
  expect(plan.review?.count).toBe(4);
  expect(plan.items).toHaveLength(5);
});

test("one competing Sentence cannot block an unrelated Sentence in the same fill", () => {
  const note = createDocument("d", "Redis and the. Kafka and the.");
  const settings = {
    mode: "weakness",
    clozeType: "mixed",
    mixedTypes: "both",
    amount: { kind: "count", value: 3 },
    rules: [{ kind: "exclude", pattern: "^Kafka$", flags: "", enabled: true }],
  } as const;
  const plan = startPractice(note, 3, settings, {
    records: [round(["Redis"])],
  })!;
  expect(plan.items.map((i) => i.answer)).toEqual(["Redis", "Kafka and the"]);
});
