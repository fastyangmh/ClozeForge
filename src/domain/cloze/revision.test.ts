import { expect, test } from "vitest";
import { createDocument } from "../document/document";
import { itemKey } from "./identity";
import { compareRevision } from "./revision";
import { startPractice } from "./practice";

test("a moved Word survives a renamed heading, harmless markup and repeated occurrences with fresh positions", () => {
  const doc = createDocument(
    "one",
    "# Send\n\nProducer and Producer.\n\nConsumer.",
  );
  const source = "# Receive\n\nConsumer.\n\n**Pro**ducer Producer.";
  const change = compareRevision({ document: doc, source, settings: {} });
  expect(change).toMatchObject({
    retained: 2,
    added: 0,
    removed: 0,
    uncertain: 0,
    archivedKeys: [],
  });
  const draw = startPractice(createDocument(doc.id, source, "changed"), 1, {
    amount: { kind: "all" },
  })!;
  const next = draw.items.find((item) => item.answer === "Producer")!;
  expect(next.occurrences).toHaveLength(2);
  expect(next.occurrences[0]?.spans).toHaveLength(2);
  expect(next.occurrences[0]?.spans[0]?.nodeOffset).toBe(source.indexOf("Pro"));
});

test("case and width lookalikes start fresh, missing keys are archived, and an exact return keeps its history", () => {
  const before = createDocument("one", "Redis Kafka");
  const first = compareRevision({
    document: before,
    source: "Ｒｅｄｉｓ Queue",
    settings: {},
  });
  expect(first).toMatchObject({
    retained: 0,
    added: 1,
    removed: 2,
    uncertain: 1,
  });
  expect(first.archivedKeys).toEqual([
    itemKey("one", "word", "Redis"),
    itemKey("one", "word", "Kafka"),
  ]);
  const second = compareRevision({
    document: createDocument("one", "Ｒｅｄｉｓ Queue"),
    source: "Kafka Queue",
    archivedKeys: first.archivedKeys,
    settings: {},
  });
  expect(second).toMatchObject({
    retained: 2,
    removed: 1,
    added: 0,
    uncertain: 0,
  });
  expect(second.archivedKeys).not.toContain(itemKey("one", "word", "Kafka"));
});

test("a new sentence cannot inherit a matching word, another document or a rewritten sentence", () => {
  const document = createDocument("one", "Producer sends messages.");
  const knownKeys = [
    itemKey("one", "word", "Producer"),
    itemKey("two", "sentence", "Producer"),
  ];
  const change = compareRevision({
    document,
    source: "Producer.",
    settings: { clozeType: "sentence" },
    knownKeys,
  });
  expect(change).toMatchObject({
    retained: 1,
    added: 1,
    removed: 1,
    uncertain: 0,
    archivedKeys: [itemKey("one", "sentence", "Producer sends messages")],
  });
});

test("a disabled heading and a former regex extraction remain present when settings change", () => {
  const knownKeys = [
    itemKey("one", "word", "Queue"),
    itemKey("one", "custom", "6379"),
  ];
  const document = createDocument("one", "# Queue\n\nPort 6379");
  const changed = compareRevision({
    document,
    source: "Port **6379**\n\n# Queue",
    settings: {},
    knownKeys,
  });
  expect(changed).toMatchObject({ retained: 4, removed: 0, archivedKeys: [] });
});

test("the same Sentence has one identity across CRLF and LF copies while meaningful spaces stay distinct", () => {
  const document = createDocument("one", "Producer\r\nsends.");
  const settings = { clozeType: "sentence" } as const;
  const source = "Producer\nsends.";
  expect(compareRevision({ document, settings, source })).toMatchObject({
    retained: 1,
    removed: 0,
    uncertain: 0,
  });
  const plan = startPractice(
    createDocument("one", source + "\n\n" + document.version.source),
    1,
    settings,
  )!;
  expect(plan.items).toHaveLength(1);
  expect(plan.items[0]?.occurrences).toHaveLength(2);
  expect(
    compareRevision({ document, settings, source: "Producer  sends." }),
  ).toMatchObject({ retained: 0, removed: 1 });
});
