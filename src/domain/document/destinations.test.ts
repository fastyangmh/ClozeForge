import { expect, test } from "vitest";
import { destinations } from "./destinations";
import { createDocument } from "./document";
import { parseDocument } from "./parse";

test("only fully qualified web references without embedded credentials can be offered", () => {
  const resolve = destinations({ type: "root", children: [] });
  const target = (url: string) => resolve({ type: "image", url });
  expect(target("HTTPS://EXAMPLE.INVALID/path")?.href).toBe(
    "https://example.invalid/path",
  );
  expect(target("http://example.invalid/")?.protocol).toBe("http:");
  for (const url of [
    "/same-origin",
    "//example.invalid",
    "file:///home",
    "https:host",
    "http:///site",
    "mailto:person@example.invalid",
    "data:,private",
    "JaVaScRiPt:void",
    "blob:https://example.invalid",
    "https://name:pass@example.invalid",
    "https://a\\b",
    "https://[",
    "https://example.invalid/\u0001",
  ])
    expect(target(url), url).toBeUndefined();
});

test("an earlier reference definition cannot be overridden by a later one", () => {
  const resolve = destinations(
    parseDocument(
      createDocument(
        "Fixture",
        "[ref]: /private\n\n[REF]: https://example.invalid",
      ).version,
    ),
  );
  expect(
    resolve({
      type: "linkReference",
      referenceType: "full",
      identifier: "ref",
      children: [],
    }),
  ).toBeUndefined();
});
