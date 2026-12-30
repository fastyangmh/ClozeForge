import { expect, test } from "vitest";
import { itemKey } from "../cloze/practice";
import type { RecordedEvents } from "./history";
import type { ItemResult } from "./report";
import { rankWeakness } from "./weakness";

function item(answer = "Redis", documentId = "d") {
  return { key: itemKey(documentId, "word", answer), answer };
}
function event(
  outcome: ItemResult["outcome"],
  at: number,
  answer = "Redis",
  hinted = outcome === "assisted",
  documentId = "d",
): RecordedEvents {
  const revealed = outcome === "forgotten" || outcome === "selfAssessed";
  const result: ItemResult = {
    ...item(answer, documentId),
    outcome,
    revealedAt: revealed ? at : null,
    assessedAt: outcome === "selfAssessed" ? at : null,
    durationMs: 1,
    hints: hinted ? [{ at, level: 1 }] : [],
    attempts:
      outcome === "assisted" || outcome === "recalled"
        ? [{ at, correct: true, durationMs: 1 }]
        : [],
  };
  return {
    id: documentId + at,
    documentId,
    versionId: "v",
    completedAt: at,
    results: [result],
    durationMs: 1,
    retries: [],
  };
}

test("New needs no prior evidence and only answered first passes can change a Weakness Level", () => {
  expect(rankWeakness("d", [], 5, [item()])[0]).toMatchObject({
    level: "new",
    reason: "noEvidence",
    recent: [],
    lastPracticedAt: null,
    lifetimeRecall: null,
  });
  const other = event("forgotten", 1, "Redis", true, "other");
  const skipped = event("unanswered", 2, "Redis", true);
  expect(rankWeakness("d", [other, skipped], 5)[0]).toMatchObject({
    level: "new",
    recent: [],
    forgettingCount: 0,
  });
  const failure = event("forgotten", 3);
  const retry = event("recalled", 4);
  failure.retries = [retry];
  expect(rankWeakness("d", [other, skipped, failure], 5)[0]).toMatchObject({
    level: "high",
    reason: "latestForgotten",
    recent: ["forgotten"],
    lastPracticedAt: 3,
    forgettingCount: 1,
    lifetimeRecall: 0,
  });
});

test("three Forgotten outcomes stay High after two Recalled outcomes, roll down to Medium then Low, preserving lifetime counts", () => {
  const data: RecordedEvents[] = [];
  const assess = () => rankWeakness("d", data, 5)[0];
  const add = (outcome: ItemResult["outcome"]) =>
    data.push(event(outcome, data.length + 1));
  for (const value of [
    "forgotten",
    "forgotten",
    "forgotten",
    "recalled",
    "recalled",
  ] as const)
    add(value);
  for (let i = 0; i < 7; i++) add("unanswered");
  expect(assess()).toMatchObject({
    level: "high",
    reason: "frequentForgetting",
    recent: ["forgotten", "forgotten", "forgotten", "recalled", "recalled"],
    lastPracticedAt: 5,
    recentForgetting: 60,
    lifetimeRecall: 40,
  });
  add("recalled");
  expect(assess()).toMatchObject({
    level: "medium",
    reason: "recentForgetting",
    recentForgetting: 40,
    lifetimeRecall: 50,
  });
  add("recalled");
  add("recalled");
  expect(assess()).toMatchObject({
    level: "low",
    reason: "infrequentHelp",
    recentForgetting: 0,
    forgettingCount: 3,
    lifetimeRecall: 62.5,
  });
});

test("only Assisted counts toward two assisted answers, even if a later reveal used a hint", () => {
  const data = [event("assisted", 2), event("selfAssessed", 4, "Redis", true)];
  expect(rankWeakness("d", data, 1)[0]).toMatchObject({
    level: "low",
    recentHintUse: 100,
    forgettingCount: 0,
  });
  data.push(event("assisted", 5));
  expect(rankWeakness("d", data, 1)[0]).toMatchObject({
    level: "medium",
    reason: "frequentAssistance",
  });
  data.push(event("forgotten", 6));
  expect(rankWeakness("d", data, 1)[0]?.level).toBe("high");
  data.push(event("recalled", 7));
  expect(rankWeakness("d", data, 1)[0]).toMatchObject({
    level: "medium",
    recentHintUse: 60,
  });
});

test("ranking considers level, recent forgetting rate, hint use and longest gap in that order", () => {
  const data = [
    event("recalled", 1, "Low"),
    event("assisted", 2, "Medium"),
    event("assisted", 3, "Medium"),
    event("recalled", 4, "Old"),
    event("forgotten", 5, "Old", true),
    event("recalled", 6, "Plain"),
    event("forgotten", 7, "Plain"),
    event("assisted", 8, "Recent"),
    event("forgotten", 9, "Recent"),
    event("forgotten", 10, "Often"),
  ];
  expect(
    rankWeakness("d", data, 0, [item("New")]).map((r) => r.answer),
  ).toEqual(["Often", "Old", "Recent", "Plain", "Medium", "Low", "New"]);
});
test("equal priorities use a reproducible seeded order", () => {
  const data = ["One", "Two", "Three", "Four"].map((answer) =>
    event("recalled", 0, answer),
  );
  const order = (seed: number) =>
    rankWeakness("d", data, seed).map((r) => r.answer);
  expect(order(1)).toEqual(order(1));
  expect(order(0)).not.toEqual(order(1));
});

test("skipped items cannot reorder a seeded tie between practiced items", () => {
  const data = [event("recalled", 8, "A"), event("recalled", 8, "B")];
  const known = () =>
    rankWeakness("d", data, 3)
      .filter((item) => item.level !== "new")
      .map((item) => item.answer);
  const before = known();
  data.push(event("unanswered", 9, "C"));
  expect(known()).toEqual(before);
});

test("a pause across days uses each item's answer, reveal or assessment time for equal priorities", () => {
  const early = event("recalled", 20, "Early");
  const late = event("recalled", 55, "Late");
  const record = {
    ...late,
    completedAt: 10000,
    results: [
      ...late.results,
      ...early.results,
      ...event("selfAssessed", 80, "Assessed").results,
      ...event("forgotten", 18, "Lost").results,
    ],
  };
  expect(
    rankWeakness("d", [record], 0).map((r) => [r.answer, r.lastPracticedAt]),
  ).toEqual([
    ["Lost", 18],
    ["Early", 20],
    ["Late", 55],
    ["Assessed", 80],
  ]);
});
