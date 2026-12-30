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

test("versions stay attached to programming names and keep build metadata", () => {
  expect(
    wordCandidates("C++17、C#8.0、.NET8、v1.2.3-beta+build.4.").map(
      (w) => w.segment,
    ),
  ).toEqual(["C++17", "C#8.0", ".NET8", "v1.2.3-beta+build.4"]);
});

test("mixed address notation retains the IP but separates a Redis port and adjacent punctuation", () => {
  expect(
    wordCandidates(
      "Redis 127.0.0.1:6379, ::ffff:192.0.2.128, [2001:db8::1]:6379, dead::beef:",
    ).map((w) => w.segment),
  ).toEqual([
    "Redis",
    "127.0.0.1",
    "6379",
    "::ffff:192.0.2.128",
    "2001:db8::1",
    "6379",
    "dead::beef",
  ]);
});

test("grouped decimals and punctuation in adjacent technical names remain intact", () => {
  const text = "1,234.56 C#-to-C++ pre-HTTP/2";
  expect(wordCandidates(text).map((word) => word.segment)).toEqual([
    "1,234.56",
    "C#",
    "C++",
    "pre",
    "HTTP/2",
  ]);
});

test("common Chinese function words grouped by the segmenter are also filtered", () => {
  expect(
    wordCandidates("這是 Redis，它的 port 是 6379。").map(
      (word) => word.segment,
    ),
  ).toEqual(["Redis", "port", "6379"]);
});

test("a numeric suffix after a slash does not split an IP or encoding", () => {
  expect(
    wordCandidates("192.168.0.0/24 UTF-8/16").map((word) => word.segment),
  ).toEqual(["192.168.0.0", "24", "UTF-8", "16"]);
});
