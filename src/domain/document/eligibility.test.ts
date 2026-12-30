import { expect, test } from "vitest";
import { parseDocument } from "./parse";
import { createDocument } from "./document";
import {
  defaultEligibility,
  eligibleRuns,
  type Eligibility,
} from "./eligibility";

function eligible(source: string, settings: Partial<Eligibility> = {}) {
  const tree = parseDocument(createDocument("test", source).version);
  return eligibleRuns(tree, { ...defaultEligibility, ...settings })
    .map((run) => run.text.trim())
    .filter(Boolean);
}

test("excluded blocks override bold, while a list can include bold without its task marker or code", () => {
  const source = "# **Heading**\n\n- [x] **Redis** `command`\n\nPlain";
  expect(eligible(source)).toEqual(["Redis", "Plain"]);
  expect(
    eligible(source, { list: false, heading: true, plain: false }),
  ).toEqual(["Heading"]);
  expect(
    eligible(source, { emphasis: false, paragraph: false, inlineCode: true }),
  ).toEqual(["command"]);
});

test("enabling links and code still protects URLs, metadata, images and math", () => {
  const note = [
    "---",
    "title: Metadata",
    "---",
    "[**docs**](https://example.invalid) ~~old~~",
    "",
    "https://example.invalid/path",
    "",
    "<dev@example.org>",
    "",
    "[https://redirect.test](page.md)",
    "",
    "![private](local.png) $math$",
    "",
    "~~~js",
    "before https://example.org/after end",
    "~~~",
    "",
    "`www.example.com`",
    "",
    "<div>hidden</div>",
  ].join("\n");
  expect(eligible(note)).toEqual([]);
  expect(
    eligible(note, { link: true, deleted: true, code: true, inlineCode: true }),
  ).toEqual(["docs old", "before", "end"]);
});

test("quotes and table cells respect their own blocks, nested exclusions and inline choices", () => {
  const source = [
    "> **Quote**",
    "> - **Nested**",
    "",
    "| **Header** | Other |",
    "|---|---|",
    "| **Redis** | ~~old~~ |",
    "",
    "- **List** [**link**](private.md)",
    "",
    "Plain",
  ].join("\n");
  expect(eligible(source, { list: false, plain: false })).toEqual([
    "Quote",
    "Header",
    "Redis",
  ]);
  expect(eligible(source, { cell: false, quote: false, link: true })).toEqual([
    "List link",
    "Plain",
  ]);
});

test("an excluded inline node makes a hard break in visible prose", () => {
  expect(eligible("be`code`fore![img](a.jpg)after\n\nNext")).toEqual([
    "be",
    "fore",
    "after",
    "Next",
  ]);
});

test("custom-scheme autolinks stay protected even when labels are eligible", () => {
  expect(
    eligible("<urn:isbn:123> <tel:123> [label](tel:123)", { link: true }),
  ).toEqual(["label"]);
});

test("destination matching never truncates prose or consumes text after a link", () => {
  expect(eligible("Metadata:Redis")).toEqual(["Metadata:Redis"]);
  expect(
    eligible("[https://example.invalid](dest)Redis", { link: true }),
  ).toEqual(["Redis"]);
});

test("GFM drops table cells beyond the header width before selection", () => {
  expect(eligible("| one |\n| --- |\n| two | extra |")).toEqual(["one", "two"]);
});
