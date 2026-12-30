import { expect, test } from "vitest";
import { destinations, webDestination } from "./destinations";
import { createDocument } from "./document";
import { parseDocument } from "./parse";

test("only fully qualified web references without embedded credentials can be offered", () => {
  const target = webDestination;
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

test("one parsed reference definition serves repeated links and images across the worker boundary", () => {
  const tree = structuredClone(
    parseDocument(
      createDocument(
        "Fixture",
        "![Diagram][ref] [Guide][ref]\n\n[ref]: https://site.example.invalid/guide",
      ).version,
    ),
  );
  const resolve = destinations(tree);
  expect(Object.keys(tree.destinations ?? {})).toHaveLength(1);
  expect(JSON.parse(JSON.stringify(tree.destinations))).toEqual(
    tree.destinations,
  );
  const first = resolve({
    type: "imageReference",
    identifier: "ref",
    referenceType: "full",
  });
  expect(first?.href).toBe("https://site.example.invalid/guide");
  expect(
    resolve({
      type: "linkReference",
      identifier: "ref",
      referenceType: "full",
      children: [],
    }),
  ).toBe(first);
});

test("legacy trees without a usable reference index still support consent", () => {
  const original = parseDocument(
    createDocument("Old", "[Manual](https://example.invalid)").version,
  );
  const legacy = structuredClone(original);
  delete legacy.destinations;
  expect(
    destinations(legacy)({
      type: "link",
      url: "https://example.invalid",
      children: [],
    })?.host,
  ).toBe("example.invalid");
});
