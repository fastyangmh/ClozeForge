import { expect, test } from "vitest";
import { hintStages } from "./hints";

test("Consumer hints progress from length to three quarters without revealing the complete answer", () => {
  expect(hintStages("Consumer")).toEqual([
    { level: 1, clue: "________" },
    { level: 2, clue: "C_______" },
    { level: 3, clue: "Con_____" },
    { level: 4, clue: "Cons____" },
    { level: 5, clue: "Consum__" },
  ]);
});

test.each([
  ["快取", ["__", "快_"]],
  ["K", ["_"]],
  ["👩🏽‍💻", ["_"]],
  ["e\u0301甲乙", ["___", "e\u0301__", "e\u0301甲_"]],
  ["Node_", ["•••••", "N••••", "No•••", "Nod••", "Node•"]],
  ["", []],
] as const)(
  "short and multi-code-point hints for %s never repeat or completely disclose the answer",
  (answer, clues) => {
    const steps = hintStages(answer);
    expect(steps.map((step) => step.clue)).toEqual(clues);
    expect(steps.every((step) => step.clue !== answer)).toBe(true);
  },
);
