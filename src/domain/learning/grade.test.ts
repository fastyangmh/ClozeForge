import { expect, test } from "vitest";
import { grade, defaultGrading } from "./grade";

test.each([
  ["API42", "　ＡｐＩ４２ "],
  ["Kafka", "kAFKa"],
  ["port number", " port   \t number  "],
  ["port\nnumber", "port number"],
  ["資料庫。", "資料庫"],
  ["連線成功", "連線成功！"],
  ["Ready?", "ready"],
  ["Straße", "STRASSE"],
  ["Σ", "ς"],
])("normalized matching accepts %s as %s", (answer, submitted) => {
  expect(grade(answer, submitted)).toBe(true);
});

test.each([
  ["C++", "C"],
  ["C++", "Ｃ＋＋"],
  ["Node.js", "Nodejs"],
  ["JavaScript", "Java Script"],
  ["data base", "database"],
  ["C#", "C"],
  ["API", "AP1"],
  ["快取", "缓存"],
  ["資料", "资料"],
  ["API", "АPI"],
  ["I", "ı"],
  ["3.14", "314"],
  ["x", "ｘ％"],
  [".", ""],
  ["!", "?"],
  ["v1.2", "v1.2;"],
])(
  "normalized matching preserves spelling, scripts and symbols in %s versus %s",
  (answer, submitted) => {
    expect(grade(answer, submitted)).toBe(false);
  },
);

test.each([
  ["ignoreCase", "Kafka", "kafka"],
  ["trim", "Kafka", " Kafka "],
  ["collapseWhitespace", "port number", "port  number"],
  ["foldWidth", "API42", "ＡＰＩ４２"],
  ["terminalPunctuation", "成功。", "成功"],
] as const)(
  "disabling %s only removes that tolerance",
  (setting, answer, submitted) => {
    const grading = { ...defaultGrading, [setting]: false };
    expect(grade(answer, submitted, grading)).toBe(false);
    expect(grade(answer, answer, grading)).toBe(true);
    expect(
      grade("API", setting === "ignoreCase" ? "ＡＰＩ" : "api", grading),
    ).toBe(true);
  },
);

test("strict grading requires the exact original answer even with every tolerance enabled", () => {
  const settings = { ...defaultGrading, strict: true };
  const answer = "  ＡＰＩ   Kafka。";
  expect(grade(answer, answer, settings)).toBe(true);
  for (const submitted of [
    "API kafka",
    "  ＡＰＩ   kafka。",
    "  API   Kafka。",
    answer.trim(),
    answer.slice(0, -1),
    "  ＡＰＩ Kafka。",
  ]) {
    expect(grade(answer, submitted, settings)).toBe(false);
  }
});
