import { expect, test } from "vitest";
import { createDocument } from "../document/document";
import { analyzePractice, startPractice } from "./practice";
import type { RegexRule } from "./rules";

function rule(
  kind: RegexRule["kind"],
  pattern: string,
  flags = "u",
): RegexRule {
  return { kind, pattern, flags, enabled: true };
}
const doc = createDocument(
  "redis",
  "Use **port** 6379 or port 6379. " +
    String.fromCharCode(96) +
    "port 0000" +
    String.fromCharCode(96) +
    "\n\n# port 1111",
);

test("Extraction maps the complete match across Markdown formatting, never just a capture or excluded code", () => {
  const extract = (pattern: string) =>
    startPractice(doc, 0, {
      clozeType: "custom",
      parseMarks: false,
      rules: [rule("extract", pattern)],
    })?.items;
  expect(extract("\\d+")).toMatchObject([
    { type: "custom", answer: "6379", occurrences: [{}, {}] },
  ]);
  const phrase = extract("port (\\d+)");
  expect(phrase).toMatchObject([
    { type: "custom", answer: "port 6379", occurrences: [{}, {}] },
  ]);
  expect(phrase?.[0]?.occurrences[0]?.spans).toHaveLength(2);
  expect(extract("(?=port)")).toBeUndefined();
});
test("filters compare entire candidates, combine Includes by OR and let any Exclude win", () => {
  const note = createDocument("d", "Redis Kafka HTTP/2 6379");
  const rules = [
    rule("include", "redis", "i"),
    rule("include", "\\d", "g"),
    rule("exclude", "^6379$"),
    rule("exclude", "REDIS", "i"),
    { ...rule("exclude", "."), enabled: false },
  ];
  const input = analyzePractice(note, 0, { rules });
  expect(input.plan?.items.map((i) => i.answer)).toEqual(["HTTP/2"]);
  expect(input.results.map((r) => r.count)).toEqual([1, 2, 1, 1, null]);
  expect(
    startPractice(note, 0, { rules: [rule("exclude", "Kafka")] })?.items[0]
      ?.answer,
  ).toBe("Redis");
  expect(startPractice(note, 0, { rules: [rule("exclude", ".")] })).toBeNull();
  expect(
    startPractice(createDocument("d", "{{the}} {{and}}"), 0, {
      clozeType: "custom",
      rules: [rule("exclude", "^the$")],
    })?.items.map((i) => i.answer),
  ).toEqual(["and"]);
});

test("syntax errors identify all active bad rules and never produce a partial draw", () => {
  const result = analyzePractice(doc, 2, {
    rules: [
      rule("extract", "port (\\d+)"),
      rule("exclude", "["),
      rule("include", "digit", "ii"),
      { ...rule("include", "("), enabled: false },
    ],
  });
  expect(result.plan).toBeNull();
  expect(result.results).toEqual([
    { count: 2 },
    { count: null, error: "syntax" },
    { count: null, error: "syntax" },
    { count: null },
  ]);
});

test("Extraction overlaps prefer manual, then longer, then earlier matches without duplicate blanks", () => {
  const source = "port 6379 and {{port 6379}}. **port** 6379. tail.";
  const result = analyzePractice(createDocument("d", source), 2, {
    clozeType: "custom",
    rules: [
      rule("extract", "6379"),
      rule("extract", "port \\d+"),
      rule("extract", "port \\d+"),
      rule("extract", "(?=port)"),
    ],
  });
  expect(result.results.map((r) => r.count)).toEqual([3, 3, 3, 0]);
  expect(
    result.plan?.items.map((i) => [i.answer, i.occurrences.length]),
  ).toEqual([["port 6379", 3]]);
  const ties = startPractice(createDocument("d", "abcdef"), 0, {
    clozeType: "custom",
    rules: [rule("extract", "cdef"), rule("extract", "abcd")],
  });
  expect(ties?.items.map((i) => i.answer)).toEqual(["abcd"]);
});

test("only selected extractions can hide a competing Occurrence", () => {
  const document = createDocument("d", "port 6379 and 6379");
  const draws = [0, 1].map(
    (seed) =>
      startPractice(document, seed, {
        clozeType: "custom",
        rules: [rule("extract", "\\d+"), rule("extract", "port \\d+")],
      })!.items[0]!,
  );
  const digits = draws.find((i) => i.answer === "6379");
  expect(digits?.occurrences).toHaveLength(2);
  expect(draws.find((i) => i.answer === "port 6379")?.occurrences).toHaveLength(
    1,
  );
});

test("a seeded Mixed draw keeps the original first eligible automatic occurrence order", () => {
  const plan = startPractice(
    createDocument("d", "{{Redis}} Kafka Redis Delta Echo Foxtrot Gamma Hotel"),
    0,
    { clozeType: "mixed" },
  );
  expect(plan?.items.map((i) => i.answer)).toEqual(["Redis", "Kafka"]);
});

test("rule stages count distinct items retained at each step even when matches overlap", () => {
  const result = analyzePractice(createDocument("d", "Redis Kafka Redis"), 0, {
    rules: [rule("include", "Redis"), rule("exclude", "Kafka")],
  });
  expect(result.stages).toEqual({ before: 2, included: 1, retained: 1 });
});
