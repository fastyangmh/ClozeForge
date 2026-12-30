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
    occurrence: { nodeOffset: source.indexOf("Redis"), start: 0, end: 5 },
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
