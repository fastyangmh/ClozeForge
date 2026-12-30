import { expect, test } from "vitest";
import { sentenceCandidates } from "./sentences";

function answers(source: string) {
  const result = sentenceCandidates(source);
  for (const { segment, index } of result)
    expect(source.slice(index, index + segment.length)).toBe(segment);
  return result.map(({ segment }) => segment);
}

test("Sentence offsets preserve soft wraps, abbreviations, technical periods and mixed punctuation", () => {
  expect(
    answers(
      "  Dr. Lin uses Node.js\r\nand .NET v2.1.3. Try e.g. C++! 這是快取。沒錯嗎？！",
    ),
  ).toEqual([
    "Dr. Lin uses Node.js\r\nand .NET v2.1.3",
    "Try e.g. C++",
    "這是快取",
    "沒錯嗎",
  ]);
  expect(
    answers("Use TCP, i.e. HTTP/2. IPv4 127.0.0.1 routes locally."),
  ).toEqual(["Use TCP, i.e. HTTP/2", "IPv4 127.0.0.1 routes locally"]);
  expect(answers("第一行\n第二行。第三句！")).toEqual([
    "第一行\n第二行",
    "第三句",
  ]);
  expect(answers("   ...？！")).toEqual([]);
});

test("technical initials and quoted Chinese sentences separate from neighbors", () => {
  expect(answers("Dr. T. Lin tests Node.js. Try .NET.")).toEqual([
    "Dr. T. Lin tests Node.js",
    "Try .NET",
  ]);
  expect(answers("「安裝好了嗎？」下一步。")).toEqual([
    "「安裝好了嗎",
    "下一步",
  ]);
});

test("honorifics and references stay attached while units and complete statements can end sentences", () => {
  expect(
    answers(
      "Ms. Lin sets a timeout of 10 ms. Retry once. See Ch. 2. Say no. Try again.",
    ),
  ).toEqual([
    "Ms. Lin sets a timeout of 10 ms",
    "Retry once",
    "See Ch. 2",
    "Say no",
    "Try again",
  ]);
});
