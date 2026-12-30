import { expect, test } from "vitest";
import { createDocument } from "../../domain/document/document";
import { startPractice } from "../../domain/cloze/practice";
import { beginPractice } from "./session";

test("Hint Events are recorded once per distinct stage and the complete answer earns Assisted", () => {
  const plan = startPractice(createDocument("note", "API API"), 0)!;
  const session = beginPractice(plan);
  const item = session.items[0]!;
  session.check(item, "A");
  for (const at of [10, 20, 30, 40, 50]) session.requestHint(item, at);
  const progress = item.progress.getState();
  expect(progress.draft).toBe("A");
  expect(progress.errors).toBe(0);
  expect(progress.hints.events).toEqual([
    { at: 10, level: 1 },
    { at: 20, level: 2 },
    { at: 30, level: 4 },
  ]);
  expect(progress.hints.clue).toBe("AP_");
  expect(progress.hints.exhausted).toBe(true);
  expect(session.completed.getState()).toBe(0);
  expect(session.check(item, "I", true)).toBe(false);
  expect(session.check(item, "API")).toBe(true);
  expect(item.progress.getState().outcome).toBe("assisted");
  expect(item.progress.getState().errors).toBe(1);
  expect(session.completed.getState()).toBe(1);
});

test("mistakes without Hint Events still earn Recalled and a resolved item refuses hints", () => {
  const session = beginPractice(
    startPractice(createDocument("note", "Consumer"), 1)!,
  );
  const item = session.items[0]!;
  session.check(item, "Co", true);
  session.check(item, "Consumer");
  session.requestHint(item, 20);
  expect(item.progress.getState().outcome).toBe("recalled");
  expect(item.progress.getState().hints.events).toHaveLength(0);
});
