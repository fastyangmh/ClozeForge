import { expect, test } from "vitest";
import { wordCandidates } from "./words";

test("programming names, IPs and versions are whole Words with exact visible offsets", () => {
  const expected = [
    "C++",
    "C#",
    ".NET",
    "Node.js",
    "UTF-8",
    "key-value",
    "HTTP/2",
    "snake_case",
    "camelCase",
    "127.0.0.1",
    "2001:db8::1",
    "v1.2.3-beta.1",
    "6379",
    "3.14",
  ];
  const note = "📚 " + expected.join("，") + "。";
  const candidates = wordCandidates(note);
  expect(candidates.map((word) => word.segment)).toEqual(expected);
  expect(candidates.map((word) => word.index)).toEqual(
    expected.map((name) => note.indexOf(name)),
  );
});

test("bilingual stop words are optional and meaningful single characters survive", () => {
  const note = "The Redis 的 port is 6379。在 C 中，鍵、值、x。";
  const words = (filters?: Parameters<typeof wordCandidates>[1]) =>
    wordCandidates(note, filters).map((word) => word.segment);
  expect(words()).toEqual(["Redis", "port", "6379", "C", "鍵", "值", "x"]);
  expect(words({ english: false, chinese: true })).toEqual([
    "The",
    "Redis",
    "port",
    "is",
    "6379",
    "C",
    "鍵",
    "值",
    "x",
  ]);
  expect(words({ english: true, chinese: false })).toEqual([
    "Redis",
    "的",
    "port",
    "6379",
    "在",
    "C",
    "中",
    "鍵",
    "值",
    "x",
  ]);
});

test("punctuation, whitespace and emoji alone do not become automatic Words", () => {
  expect(wordCandidates(" ... !!! :: ::: ---- ___ #+ ？ 📚\n\t")).toEqual([]);
});
