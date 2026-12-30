import { parseDocument, prose, type Document } from "../document/document";

const words = new Intl.Segmenter("zh-TW", { granularity: "word" });
const stopWords = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "of",
  "to",
  "in",
  "is",
  "的",
  "了",
  "在",
  "是",
  "和",
]);

export function startPractice(document: Document, seed: number) {
  const { version } = document;
  const tree = parseDocument(version);
  const candidates = [];
  for (const { nodeOffset, text } of prose(tree)) {
    for (const { index, segment, isWordLike } of words.segment(text)) {
      if (!isWordLike || stopWords.has(segment.toLowerCase())) continue;
      // Offsets inside a node refer to decoded visible text, never Markdown delimiters.
      candidates.push({
        type: "word" as const,
        answer: segment,
        occurrence: { nodeOffset, start: index, end: index + segment.length },
      });
    }
  }
  const item = candidates[(seed >>> 0) % candidates.length];
  return item ? { version, seed, tree, item } : null;
}

export type PracticeSession = NonNullable<ReturnType<typeof startPractice>>;
