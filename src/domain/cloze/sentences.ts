const en = new Intl.Segmenter("en", { granularity: "sentence" });
const zh = new Intl.Segmenter("zh-TW", { granularity: "sentence" });
const abbreviation =
  /\b(?:(?:[a-z]\.){2,6}|(?:mr|mrs|dr|prof|sr|jr|vs|dept|approx)\.)(?=\s+\S)/gi;

export function withoutTerminator(text: string) {
  let end = text.length;
  while (end && /[»”’"')\]〉》」』】）]/u.test(text.charAt(end - 1))) end--;
  const punctuationEnd = end;
  while (end && /[.．。！？!?…]/u.test(text.charAt(end - 1))) end--;
  return end === punctuationEnd ? text : text.slice(0, end);
}

export function sentenceCandidates(text: string) {
  // Substitute only same-width characters for segmentation. Answers and offsets
  // always come from the original run, including soft line breaks and CRLF.
  const probe = text
    .replace(/[\r\n]/g, " ")
    .replace(/\b(Mr|Mrs|Ms|Prof|Dr)\. +[A-Z]\.(?= +[A-Z])/g, (match) =>
      match.replaceAll(".", "·"),
    )
    .replace(/\bMs\.(?= +[A-Z])/g, "Ms·")
    .replace(/\b(no|ch|fig|sec|vol)\.(?= +\d)/gi, "$1·")
    .replace(abbreviation, (match) => match.replaceAll(".", "·"))
    .replace(/\.(?=[a-z\d])/gi, "·")
    .replace(/[.．](?=\s)/g, "!");
  const segmenter = /\p{Script=Han}/u.test(text) ? zh : en;
  const result: { segment: string; index: number }[] = [];
  for (const part of segmenter.segment(probe)) {
    const raw = text.slice(part.index, part.index + part.segment.length);
    const trimmed = raw.trimStart();
    const segment = withoutTerminator(trimmed.trimEnd()).trimEnd();
    if (/[\p{L}\p{N}]/u.test(segment))
      result.push({ segment, index: part.index + raw.length - trimmed.length });
  }
  return result;
}
