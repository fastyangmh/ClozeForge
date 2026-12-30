import { defaultEligibility } from "../document/eligibility";
import { expect, test } from "vitest";
import { createDocument } from "../document/document";
import { defaultGrading } from "../learning/grade";
import { startPractice, redrawPractice } from "./practice";

test("a seeded Word is tied to visible prose in an immutable Document Version", () => {
  const source =
    "---\ntitle: Secret\n---\r\n# Heading\r\n\r\n**Redis** and Memcached.\n";
  const document = createDocument("protocols", source);
  const session = startPractice(document, 0);
  expect(session?.version.source).toBe(source);
  expect(Object.isFrozen(session?.version)).toBe(true);
  expect(session?.items[0]).toMatchObject({
    type: "word",
    answer: "Redis",
    occurrences: [
      {
        spans: [{ nodeOffset: source.indexOf("Redis"), start: 0, end: 5 }],
      },
    ],
  });
  expect(startPractice(document, 0)?.items[0]).toEqual(session?.items[0]);
  expect(startPractice(document, 1)?.items[0]?.answer).toBe("Memcached");
});

test.each([
  "",
  " \n\t",
  "# Title\n\n`code` [link](https://example.invalid) ![alt](image.png) $math$ ~~gone~~",
])("no Practice Session for unavailable prose in %j", (source) => {
  expect(startPractice(createDocument("empty", source), 42)).toBeNull();
});

test("one Word may span emphasized text but its mapped pieces never include delimiters", () => {
  const source = "Re**dis**.\n\n# Hidden";
  const session = startPractice(createDocument("one", source), 0);
  expect(session?.items[0]?.answer).toBe("Redis");
  expect(session?.items[0]?.occurrences[0]?.spans).toEqual([
    { nodeOffset: 0, start: 0, end: 2 },
    { nodeOffset: 4, start: 0, end: 3 },
  ]);
});

test("Word spans can include enabled inline code without consuming backticks", () => {
  const item = startPractice(createDocument("one", "Re`dis`"), 0, {
    eligibility: { ...defaultEligibility, inlineCode: true },
  })?.items[0];
  expect(item?.answer).toBe("Redis");
  expect(item?.occurrences[0]?.spans).toEqual([
    { nodeOffset: 0, start: 0, end: 2 },
    { nodeOffset: 2, start: 0, end: 3 },
  ]);
});

test("technical punctuation maps back to visible leaf spans in mixed-language Markdown", () => {
  const doc = createDocument("cache", "**C**++ 的 HTTP/2 和 6379。");
  expect(startPractice(doc, 0)?.items[0]).toMatchObject({
    answer: "C++",
    occurrences: [
      {
        spans: [
          { nodeOffset: 2, start: 0, end: 1 },
          { nodeOffset: 5, start: 0, end: 2 },
        ],
      },
    ],
  });
  expect(startPractice(doc, 1)?.items[0]?.answer).toBe("HTTP/2");
  expect(startPractice(doc, 2)?.items[0]?.answer).toBe("6379");
});

test("the session keeps its filter settings if the next draw changes", () => {
  const eligibility = { ...defaultEligibility };
  const filters = { chinese: true, english: true };
  const session = startPractice(createDocument("cache", "Redis"), 3, {
    eligibility,
    stopWords: filters,
  });
  filters.english = false;
  eligibility.plain = false;
  expect(session?.stopWords.english).toBe(true);
  expect(session?.eligibility.plain).toBe(true);
});

test("20% draws one of five distinct items across fifty eligible positions", () => {
  const source =
    "# Kafka\n\n" + "Kafka Redis Postgres Nginx Git\n\n".repeat(10) + "`Kafka`";
  const document = createDocument("systems", source);
  const plan = startPractice(document, 0);
  expect(plan?.items).toHaveLength(1);
  expect(plan?.items[0]?.answer).toBe("Kafka");
  expect(plan?.items[0]?.occurrences).toHaveLength(10);
  expect(plan?.items[0]?.occurrences[0]?.spans[0]?.nodeOffset).toBe(9);
  expect(startPractice(document, 0)?.items).toEqual(plan?.items);
  expect(startPractice(document, 1)?.items[0]?.answer).toBe("Redis");
});

test("draws without replacement and stores the selected items in reading order", () => {
  const source = Array.from({ length: 15 }, (_, index) => "Word" + index).join(
    " ",
  );
  const doc = createDocument("doc", source);
  const plan = startPractice(doc, 14);
  expect(plan?.items).toHaveLength(3);
  const offsets = plan?.items.map(
    (item) => item.occurrences[0]?.spans[0]?.start,
  );
  expect(new Set(offsets).size).toBe(3);
  expect(offsets).toEqual(offsets?.toSorted((a, b) => (a ?? 0) - (b ?? 0)));
  expect(startPractice(doc, 14)?.items).toEqual(plan?.items);
  expect(plan?.engineVersion).toBeGreaterThan(0);
});

test("identity follows exact content in its Document even after a move", () => {
  const plan = startPractice(createDocument("doc", "Kafka kafka Kafka"), 0);
  const key = plan?.items[0]?.key;
  expect(plan?.items[0]?.occurrences).toHaveLength(2);
  expect(
    startPractice(createDocument("other", "Kafka"), 0)?.items[0]?.key,
  ).not.toBe(key);
  expect(
    startPractice(createDocument("doc", "kafka"), 0)?.items[0]?.key,
  ).not.toBe(key);
  expect(
    startPractice(createDocument("doc", "# Moved\n\nKafka"), 0)?.items[0]?.key,
  ).toBe(key);
});

test("sampling does not systematically favor the last item in a 24-item note", () => {
  const words = Array.from({ length: 24 }, (_, i) => "Word" + i);
  const doc = createDocument("terms", words.join(" "));
  const runs = 1200;
  const counts = new Map<string, number>();
  for (let i = 0; i < runs; i++) {
    const seed = Math.imul(i, 2654435761) >>> 0;
    const selected = startPractice(doc, seed)!.items;
    for (const { answer } of selected)
      counts.set(answer, (counts.get(answer) ?? 0) + 1);
  }
  const expected = (runs * 5) / words.length;
  expect(counts.size).toBe(words.length);
  expect(Math.max(...counts.values())).toBeLessThan(expected * 1.25);
  expect(Math.min(...counts.values())).toBeGreaterThan(expected * 0.75);
});

test("grading settings stay with the selected Practice Items without changing identity", () => {
  const document = createDocument("doc", "Kafka kafka Ｋａｆｋａ Kafka");
  const settings = { ...defaultGrading, strict: true };
  const normalized = startPractice(document, 0)!;
  const strict = startPractice(document, 0, { grading: settings })!;
  settings.strict = false;
  expect(normalized.grading.strict).toBe(false);
  expect(strict.grading.strict).toBe(true);
  expect(strict.items).toEqual(normalized.items);
  expect(strict.items[0]?.occurrences).toHaveLength(2);
  expect(redrawPractice(strict, 1)?.grading).toEqual(strict.grading);
});

test("Sentence selection respects list items, cells, code, links and hard breaks, even without periods", () => {
  const examples = [
    ["- first entry\n- second entry", ["first entry", "second entry"]],
    ["|A|B|\n|---|---|\n|C|D|", ["A", "B", "C", "D"]],
    [
      "Read this `internal` before next. [ignore](https://example.invalid) Some more!",
      ["Read this", "before next", "Some more"],
    ],
    [
      "one block\n\nnext paragraph  \nlast line",
      ["one block", "next paragraph", "last line"],
    ],
  ] as const;
  for (const [source, expected] of examples) {
    const doc = createDocument("doc", source);
    const chosen = expected.map(
      (_, seed) =>
        startPractice(doc, seed, { clozeType: "sentence" })!.items[0]!.answer,
    );
    expect(chosen).toEqual(expected);
  }
});

test("Word and Sentence have separate identities even for the same text, and sentence replay retains every styled occurrence without delimiters", () => {
  const doc = createDocument("doc", "**Redis**. Redis! Re**dis**？");
  const sentence = startPractice(doc, 0, { clozeType: "sentence" })!;
  const word = startPractice(doc, 0)!;
  expect(sentence.items[0]).toMatchObject({
    type: "sentence",
    answer: "Redis",
  });
  expect(sentence.items[0]!.occurrences).toHaveLength(3);
  expect(sentence.items[0]!.occurrences[2]!.spans).toHaveLength(2);
  expect(sentence.items[0]!.key).not.toBe(word.items[0]!.key);
  expect(redrawPractice(sentence, 12)?.items).toEqual(sentence.items);
});
