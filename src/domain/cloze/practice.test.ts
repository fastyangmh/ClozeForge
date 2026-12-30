import { defaultEligibility } from "../document/eligibility";
import { expect, test } from "vitest";
import { createDocument } from "../document/document";
import { startPractice } from "./practice";

test("a seeded Word is tied to visible prose in an immutable Document Version", () => {
  const source =
    "---\ntitle: Secret\n---\r\n# Heading\r\n\r\n**Redis** and Memcached.\n";
  const document = createDocument("protocols", source);
  const session = startPractice(document, 0);
  expect(session?.version.source).toBe(source);
  expect(Object.isFrozen(session?.version)).toBe(true);
  expect(session?.item).toMatchObject({
    type: "word",
    answer: "Redis",
    occurrence: {
      spans: [{ nodeOffset: source.indexOf("Redis"), start: 0, end: 5 }],
    },
  });
  expect(startPractice(document, 0)?.item).toEqual(session?.item);
  expect(startPractice(document, 1)?.item.answer).toBe("Memcached");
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
  expect(session?.item.answer).toBe("Redis");
  expect(session?.item.occurrence.spans).toEqual([
    { nodeOffset: 0, start: 0, end: 2 },
    { nodeOffset: 4, start: 0, end: 3 },
  ]);
});

test("Word spans can include enabled inline code without consuming backticks", () => {
  const item = startPractice(createDocument("one", "Re`dis`"), 0, {
    ...defaultEligibility,
    inlineCode: true,
  })?.item;
  expect(item?.answer).toBe("Redis");
  expect(item?.occurrence.spans).toEqual([
    { nodeOffset: 0, start: 0, end: 2 },
    { nodeOffset: 2, start: 0, end: 3 },
  ]);
});

test("technical punctuation maps back to visible leaf spans in mixed-language Markdown", () => {
  const doc = createDocument("cache", "**C**++ 的 HTTP/2 和 6379。");
  expect(startPractice(doc, 0)?.item).toMatchObject({
    answer: "C++",
    occurrence: {
      spans: [
        { nodeOffset: 2, start: 0, end: 1 },
        { nodeOffset: 5, start: 0, end: 2 },
      ],
    },
  });
  expect(startPractice(doc, 1)?.item.answer).toBe("HTTP/2");
  expect(startPractice(doc, 2)?.item.answer).toBe("6379");
});

test("the session keeps its filter settings if the next draw changes", () => {
  const eligibility = { ...defaultEligibility };
  const filters = { chinese: true, english: true };
  const session = startPractice(
    createDocument("cache", "Redis"),
    3,
    eligibility,
    filters,
  );
  filters.english = false;
  eligibility.plain = false;
  expect(session?.stopWords.english).toBe(true);
  expect(session?.eligibility.plain).toBe(true);
});
