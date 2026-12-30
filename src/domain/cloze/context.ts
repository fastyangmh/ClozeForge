import { mapOccurrence, type eligibleRuns } from "../document/eligibility";
import type { Occurrence } from "./spans";
import type { sentenceCandidates } from "./sentences";
import { wordCandidates, type StopWords, isStopWord } from "./words";

type Sentence = {
  standalone: boolean;
  total: number;
  reserved: number;
  hidden: Set<number>;
};
type Place = { sentence: Sentence; index: number };

export function wordContext() {
  const places = new Map<Occurrence, Place>();
  function indexRun(
    run: ReturnType<typeof eligibleRuns>[number],
    stops: StopWords,
    sentences: ReturnType<typeof sentenceCandidates>,
  ) {
    const standalone =
      sentences.length === 1 && sentences[0]!.segment === run.text.trim();
    let current = 0;
    let sentence: Sentence = {
      standalone,
      total: 0,
      reserved: 0,
      hidden: new Set(),
    };
    const result = [];
    for (const { segment, index } of wordCandidates(run.text, {
      chinese: false,
      english: false,
    })) {
      while (
        current + 1 < sentences.length &&
        index >= sentences[current + 1]!.index
      ) {
        current++;
        sentence = { standalone, total: 0, reserved: 0, hidden: new Set() };
      }
      // Visible stop words still provide context even if they cannot be hidden.
      const place = { sentence, index: sentence.total++ };
      const occurrence = mapOccurrence(run, index, index + segment.length);
      places.set(occurrence, place);
      if (isStopWord(segment, stops)) continue;
      result.push({ segment, occurrence });
    }
    return result;
  }

  function reserve(isReserved: (occurrence: Occurrence) => boolean) {
    for (const [occurrence, { sentence }] of places)
      if (isReserved(occurrence)) sentence.reserved++;
  }

  function accept(occurrences: Occurrence[]) {
    const additions = new Map<Sentence, number[]>();
    for (const occurrence of occurrences) {
      const { sentence, index } = places.get(occurrence)!;
      const list = additions.get(sentence) ?? [];
      list.push(index);
      additions.set(sentence, list);
    }
    let contextual = false;
    for (const [
      { standalone, total, reserved, hidden },
      indices,
    ] of additions) {
      // An isolated vocabulary label can repeat elsewhere in the note. Judge
      // the group against every sentence that contains surrounding words.
      if (total === indices.length) {
        if (!standalone) return false;
        continue;
      }
      contextual = true;
      const limit = Math.max(1, Math.floor(total * 0.4));
      // A synchronized pair cannot be split. Allow rounding up for this first
      // group only, as long as another word remains visible.
      const budget =
        !hidden.size && indices.length === 2 ? Math.ceil(total * 0.4) : limit;
      if (reserved + hidden.size + indices.length > budget) return false;
      // Dense runs of a repeated answer leave little nearby context even
      // when the group would just fit the sentence budget.
      if (
        indices.length * 3 >= total &&
        indices.some((n, i) => indices[i + 1] === n + 1)
      )
        return false;
      for (const index of indices) {
        if (hidden.has(index - 1) || hidden.has(index + 1)) return false;
      }
    }
    if (!contextual) return false;
    for (const [sentence, indices] of additions)
      for (const index of indices) sentence.hidden.add(index);
    return true;
  }
  function reset() {
    for (const { sentence } of places.values()) {
      sentence.reserved = 0;
      sentence.hidden.clear();
    }
  }
  return { indexRun, reserve, accept, reset };
}
