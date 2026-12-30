import { expect, test } from "vitest";
import { createDocument } from "../document/document";
import { defaultEligibility } from "../document/eligibility";
import { startPractice, redrawPractice } from "./practice";

test("Custom Only selects every eligible mark, preserving source and grouping styled and stop-word answers", () => {
  const source =
    "# {{Heading}}\n\n{{the}} {{  **data** base  }} {{the}}\n\n{{的}} {{first\nsecond}}\n\n`{{literal}}` [{{link}}](https://example.invalid) ~~{{gone}}~~\n\n~~~\n{{code}}\n~~~";
  const plan = startPractice(createDocument("d", source), 0, {
    clozeType: "custom",
    eligibility: { ...defaultEligibility, inlineCode: true, code: true },
  })!;
  expect(
    plan?.items.map((i) => [i.type, i.answer, i.occurrences.length]),
  ).toEqual([
    ["custom", "the", 2],
    ["custom", "data base", 1],
    ["custom", "的", 1],
    ["custom", "first\nsecond", 1],
  ]);
  expect(plan.items[1]?.occurrences[0]?.spans).toHaveLength(2);
  expect(plan.version.source).toBe(source);
  expect(redrawPractice(plan, 4)?.items).toEqual(plan.items);
});
const words = (n: number) =>
  Array.from({ length: n }, (_, i) => "Term" + i).join(" ");
test("Mixed reserves five manual items in a 20-item draw and keeps every one even above budget", () => {
  const marked = "{{Alpha}} {{Beta}} {{Gamma}} {{Delta}} {{the}}";
  const doc = createDocument("d", marked + " " + words(95));
  const plan = startPractice(doc, 22, { clozeType: "mixed" })!;
  expect(plan.items.slice(0, 5).map((i) => i.type)).toEqual(
    Array(5).fill("custom"),
  );
  expect(plan.items.filter((i) => i.type === "word")).toHaveLength(15);
  expect(plan.items).toHaveLength(20);
  expect(plan.items.slice(5).every((i) => i.answer.startsWith("Term"))).toBe(
    true,
  );
  const small = startPractice(createDocument("d", marked + " New"), 3, {
    clozeType: "mixed",
  })!;
  expect(small.items).toEqual(plan.items.slice(0, 5));
  expect(redrawPractice(plan, 44)?.items.slice(0, 5)).toEqual(small.items);
});

test("an identical Word remains eligible outside marks and has a separate Practice Item identity", () => {
  const plan = startPractice(
    createDocument("d", "{{Redis}} Redis Redis " + words(8)),
    0,
    { clozeType: "mixed" },
  )!;
  expect(
    plan.items.map((i) => [i.type, i.answer, i.occurrences.length]),
  ).toEqual([
    ["custom", "Redis", 1],
    ["word", "Redis", 2],
  ]);
  expect(plan.items[0]!.key).not.toBe(plan.items[1]!.key);
});

test("template opt-out leaves marks literal, and unavailable or malformed marks never create a Custom exercise", () => {
  const doc = createDocument("d", "{{cache}}");
  expect(
    startPractice(doc, 0, { clozeType: "custom", parseMarks: false }),
  ).toBeNull();
  expect(
    startPractice(doc, 0, { clozeType: "mixed", parseMarks: false })?.items,
  ).toEqual(startPractice(doc, 0)?.items);
  for (const source of [
    "{{ }} {{}} {{{extra}}} {{hanging",
    "{{cross\n\nblocks}}",
    "{{a `code` b}}",
    "{{a [link](https://example.invalid) b}}",
    "# {{heading}}",
    "- {{one\n- two}}",
  ])
    expect(
      startPractice(createDocument("d", source), 0, { clozeType: "custom" }),
    ).toBeNull();
});
test("Mixed can draw Sentence, Word or both without consuming a manual mark or producing overlapping blanks", () => {
  const paragraphs = Array.from(
    { length: 30 },
    (_, i) => "Value" + i + " stores Data" + i + ".",
  );
  const doc = createDocument(
    "d",
    ["Read {{this}} now.", ...paragraphs].join("\n\n"),
  );
  for (const mixedTypes of ["word", "sentence", "both"] as const) {
    const plan = startPractice(doc, 0, { clozeType: "mixed", mixedTypes })!;
    const types = new Set(plan.items.map((i) => i.type));
    expect(types).toEqual(
      new Set(
        mixedTypes === "both"
          ? ["word", "sentence", "custom"]
          : ["custom", mixedTypes],
      ),
    );
    const claimed = new Set<string>();
    for (const item of plan.items) {
      for (const { spans } of item.occurrences)
        for (const { nodeOffset, start, end } of spans)
          for (let i = start; i < end; i++) {
            const id = nodeOffset + "-" + i;
            expect(claimed.has(id)).toBe(false);
            claimed.add(id);
          }
    }
    expect(plan.items.every((item) => !item.answer.includes("{{"))).toBe(true);
  }
});

test("Mixed fills a shortfall from remaining Sentences when the first Sentence consumes all eligible Words", () => {
  const doc = createDocument(
    "d",
    "{{X}}\n\nAlpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa.\n\nThis is it.",
  );
  const plan = startPractice(doc, 0, {
    clozeType: "mixed",
    mixedTypes: "both",
  })!;
  expect(plan.items.map((i) => i.type)).toEqual([
    "custom",
    "sentence",
    "sentence",
  ]);
});
