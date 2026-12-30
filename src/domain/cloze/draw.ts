import { targetCount, type Amount } from "./amount";
import type { wordContext } from "./context";
import type { ClozeType } from "./selection";
import { resolveExtractions, reservedBy, type Occurrence } from "./spans";

export type PracticeItem = {
  key: string;
  type: ClozeType;
  answer: string;
  occurrences: Occurrence[];
};

export function selectItems(
  candidates: PracticeItem[],
  amount: Amount,
  seed: number,
  extracting: boolean,
  context: ReturnType<typeof wordContext>,
  recency?: ReadonlyMap<string, number>,
) {
  const order = (pool: PracticeItem[]) => {
    const shuffled = Array.from(
      drawIndices(pool.length, pool.length, seed),
      (index) => pool[index]!,
    );
    if (recency?.size) {
      const last = (item: PracticeItem) => recency.get(item.key) ?? -1;
      shuffled.sort((a, b) => last(a) - last(b));
    }
    return shuffled;
  };
  const manual = candidates.filter((item) =>
    item.occurrences.some((o) => o.delimiters),
  );
  const required = new Set(manual);
  // Only mandatory marks own positions before the draw. A competing rule
  // might not be selected, so it cannot remove any Occurrence at this stage.
  const marked = reservedBy(
    manual.map((item) => ({
      occurrences: item.occurrences.filter((o) => o.delimiters),
    })),
  );
  const remaining = candidates
    .filter((item) => !required.has(item))
    .map((item) =>
      manual.length
        ? { ...item, occurrences: item.occurrences.filter((o) => !marked(o)) }
        : item,
    )
    .filter((item) => item.occurrences.length);
  if (manual.length || extracting) remaining.sort(documentOrder);
  const size = manual.length + remaining.length;
  const target = targetCount(size, amount);
  const available = Math.max(0, target - manual.length);
  const extracted = remaining.filter((item) => item.type === "custom");
  const chosen = drawAutomatic(
    extracted,
    Math.min(available, extracted.length),
    order,
  );
  const custom = extracting
    ? resolveExtractions([...manual, ...chosen])
    : manual;
  if (
    custom.length < manual.length + chosen.length &&
    chosen.length < extracted.length
  ) {
    // Refill only the vacated slots. Unselected extractions cannot displace
    // winners, and the final draw gets all its surviving occurrences.
    const claimed = reservedBy(custom);
    const selected = new Set(chosen);
    const alternatives = extracted
      .filter((item) => !selected.has(item))
      .map((item) => ({
        ...item,
        occurrences: item.occurrences.filter((o) => !claimed(o)),
      }))
      .filter((item) => item.occurrences.length);
    const eligible = new Set(
      resolveExtractions(alternatives).map((item) => item.key),
    );
    const extra = drawAutomatic(
      alternatives.filter((item) => eligible.has(item.key)),
      target - custom.length,
      order,
    );
    custom.push(...resolveExtractions(extra));
  }
  const reserved = reservedBy(custom);
  if (custom.length && amount.kind !== "all") context.reserve(reserved);
  const pool = remaining
    .filter((item) => item.type !== "custom")
    .map((item) =>
      extracting
        ? { ...item, occurrences: item.occurrences.filter((o) => !reserved(o)) }
        : item,
    )
    .filter((item) => item.occurrences.length);
  let limited = false;
  const drawn = drawAutomatic(
    pool,
    Math.max(0, target - custom.length),
    order,
    amount.kind === "all"
      ? undefined
      : (item) => {
          if (context.accept(item.occurrences)) return true;
          limited = true;
          return false;
        },
    custom.length === 0,
  );
  const items = [...custom, ...drawn].sort(documentOrder);
  const shortfall: Shortfall =
    items.length >= target
      ? null
      : limited && items.length < Math.min(target, size)
        ? "context"
        : size < target
          ? "available"
          : "overlap";
  return { target, shortfall, items, size };
}

type Shortfall = "context" | "available" | "overlap" | null;
function drawAutomatic(
  candidates: PracticeItem[],
  count: number,
  order: (pool: PracticeItem[]) => PracticeItem[],
  acceptWord?: (item: PracticeItem) => boolean,
  ensureOne = false,
) {
  function draw(pool: PracticeItem[], requested: number) {
    return requested >= pool.length ? pool : order(pool).slice(0, requested);
  }
  function spaced(pool: PracticeItem[], requested: number, minimum: boolean) {
    if (!acceptWord || !requested) return draw(pool, requested);
    const ranked = order(pool);
    const selected: PracticeItem[] = [];
    for (const item of ranked) {
      if (acceptWord(item)) selected.push(item);
      if (selected.length === requested) break;
    }
    // Positive draws remain usable in single-term notes without relaxing exclusions.
    return minimum && !selected.length ? ranked.slice(0, 1) : selected;
  }
  if (!count) return [];
  const sentences = candidates.filter((i) => i.type === "sentence");
  const words = candidates.filter((i) => i.type === "word");
  if (!words.length) return draw(candidates, count);
  if (!sentences.length) return spaced(words, count, ensureOne);
  // Split the automatic budget first. A selected Sentence wins any shared span.
  const quota = Math.max(Math.ceil(count / 2), count - words.length);
  const chosen = draw(sentences, quota);
  const reserved = reservedBy(chosen);
  const available = words
    .map((item) => ({
      ...item,
      occurrences: item.occurrences.filter((o) => !reserved(o)),
    }))
    .filter((item) => item.occurrences.length);
  const drawnWords = spaced(available, count - chosen.length, false);
  const missing = count - chosen.length - drawnWords.length;
  if (!missing) return [...chosen, ...drawnWords];
  const selected = new Set(chosen);
  const covered = reservedBy(drawnWords);
  const extra = sentences.filter(
    (item) => !selected.has(item) && !item.occurrences.some(covered),
  );
  return [...chosen, ...drawnWords, ...draw(extra, missing)];
}

function documentOrder(a: PracticeItem, b: PracticeItem) {
  const first = a.occurrences[0]!.spans[0]!,
    second = b.occurrences[0]!.spans[0]!;
  return first.nodeOffset - second.nodeOffset || first.start - second.start;
}

// Partial shuffle. Preserve first-appearance order when applying the selection.
function drawIndices(size: number, count: number, seed: number) {
  const swaps = new Map<number, number>();
  const selected = new Set<number>();
  let state = seed >>> 0;
  for (let remaining = size; selected.size < count; remaining--) {
    // Keep the initial seed mapping. Use the full state for later draws to avoid correlated low bits.
    const index =
      remaining === size
        ? state % remaining
        : Math.floor((state / 2 ** 32) * remaining);
    selected.add(swaps.get(index) ?? index);
    swaps.set(index, swaps.get(remaining - 1) ?? remaining - 1);
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  }
  return selected;
}
