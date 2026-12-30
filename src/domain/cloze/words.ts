export const defaultStopWords = { english: true, chinese: true };
export type StopWords = typeof defaultStopWords;

const englishStops = new Set(
  "a an the and or of to in is are was were at by for be been with on as from it that this these those can will has have".split(
    " ",
  ),
);
const chineseStops = new Set(
  "的 了 在 是 和 中 與 或 為 及 將 也 有 就 到 這 那 一個 以及 可以 我們 它 其 而 對 於 從 把 這是 那是 也是 它的 是在 這個 那個 這些 那些".split(
    " ",
  ),
);

const english = new Intl.Segmenter("en", { granularity: "word" });
const chinese = new Intl.Segmenter("zh-TW", { granularity: "word" });

// Match technical punctuation before the language segmenter sees it.
const technicalForms = [
  /(?:C\+\+|C#|\.NET)(?:\d+(?:\.\d+)*)?/,
  /[a-z]+\/\d+(?:\.\d+)*/,
  /v?\d+(?:\.\d+){2}(?:-[\da-z-]+(?:\.[\da-z-]+)*)?\+[\da-z-]+(?:\.[\da-z-]+)*/,
  /(?:[a-f\d]{0,4}:){2,7}(?:(?:\d{1,3}\.){3}\d{1,3}|[a-f\d]{1,4}|(?<=::))/,
  /\d{1,3}(?:,\d{3})+(?:\.\d+)?/,
  /[a-z\d]+(?:[-_.](?!C(?:\+\+|#)|HTTP\/\d)[a-z\d]+)+/,
];
const technical = new RegExp(
  "(?<!\\w)(?:" +
    technicalForms.map((form) => form.source).join("|") +
    ")(?!\\w)",
  "gi",
);

export function isStopWord(segment: string, filters: StopWords) {
  return (
    (filters.chinese && chineseStops.has(segment)) ||
    (filters.english && englishStops.has(segment.toLowerCase()))
  );
}

export function wordCandidates(text: string, filters = defaultStopWords) {
  const candidates: { index: number; segment: string }[] = [];
  let cursor = 0;
  function addProse(end: number) {
    if (end <= cursor) return;
    const prose = text.slice(cursor, end);
    const segmenter = /\p{Script=Han}/u.test(prose) ? chinese : english;
    for (const { isWordLike, index, segment } of segmenter.segment(prose)) {
      // Some Firefox builds segment Han words correctly but mark them non-word.
      if (!isWordLike && !/\p{Script=Han}/u.test(segment)) continue;
      if (!/[\p{L}\p{N}]/u.test(segment)) continue;
      if (isStopWord(segment, filters)) continue;
      candidates.push({ index: cursor + index, segment });
    }
  }
  for (const match of text.matchAll(technical)) {
    if (!/[a-z0-9]/i.test(match[0])) continue;
    addProse(match.index);
    candidates.push({ index: match.index, segment: match[0] });
    cursor = match.index + match[0].length;
  }
  addProse(text.length);
  return candidates;
}
