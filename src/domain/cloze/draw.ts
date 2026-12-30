import { seededOrder } from "../seededOrder";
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

export function reserveMarks(candidates: PracticeItem[]) {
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
  return { manual, remaining };
}

export function selectItems(
  candidates: PracticeItem[],
  amount: Amount,
  seed: number,
  extracting: boolean,
  context: ReturnType<typeof wordContext>,
  recency?: ReadonlyMap<string, number>,
  priorities?: ReadonlyMap<string, number>,
) {
  const { manual, remaining } = reserveMarks(candidates);
  if (manual.length || extracting) remaining.sort(documentOrder);
  const size = manual.length + remaining.length;
  const target = targetCount(size, amount);
  const all = amount.kind === "all";
  const items: PracticeItem[] = [];
  let limited = false;
  function take(
    required: PracticeItem[],
    pool: PracticeItem[],
    requested: number,
    rank?: ReadonlyMap<string, number>,
  ) {
    if (requested <= 0 && !required.length) return;
    const batch = drawBatch(
      required,
      pool,
      requested,
      seed,
      extracting,
      context,
      all,
      items.length === 0 && (!priorities || pool.length === remaining.length),
      rank,
    );
    items.push(...batch.items);
    limited ||= batch.limited;
  }
  if (!priorities || all) take(manual, remaining, target, recency);
  else {
    // A rejected, crowded Word does not use up a weakness slot.
    const weak = (item: PracticeItem) => priorities.has(item.key);
    const strongMarks = manual.filter((item) => !weak(item)).length;
    const weakPool = remaining
      .filter(weak)
      .sort((a, b) => priorities.get(a.key)! - priorities.get(b.key)!);
    const quota = Math.min(target, Math.round(target * 0.7) + strongMarks);
    const first = Math.max(0, quota - manual.length);
    take(manual, weakPool.slice(0, first), quota, priorities);
    if (items.length < quota)
      take(
        [],
        unclaimed(weakPool.slice(first), items),
        quota - items.length,
        priorities,
      );
    if (items.length < target)
      take(
        [],
        unclaimed(
          remaining.filter((item) => !weak(item)),
          items,
        ),
        target - items.length,
        recency,
      );
    if (items.length < target)
      take([], unclaimed(weakPool, items), target - items.length, priorities);
  }
  items.sort(documentOrder);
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

function unclaimed(pool: PracticeItem[], selected: PracticeItem[]) {
  const seen = new Set(selected.map((item) => item.key));
  const taken = reservedBy(selected);
  return pool
    .filter((item) => !seen.has(item.key))
    .map((item) => ({
      ...item,
      occurrences: item.occurrences.filter((o) => !taken(o)),
    }))
    .filter((item) => item.occurrences.length);
}

function drawBatch(
  manual: PracticeItem[],
  remaining: PracticeItem[],
  target: number,
  seed: number,
  extracting: boolean,
  context: ReturnType<typeof wordContext>,
  all: boolean,
  minimum: boolean,
  rank?: ReadonlyMap<string, number>,
) {
  const order = (pool: PracticeItem[]) => {
    const shuffled = seededOrder(pool, seed);
    if (rank?.size) {
      const last = (item: PracticeItem) => rank.get(item.key) ?? -1;
      shuffled.sort((a, b) => last(a) - last(b));
    }
    return shuffled;
  };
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
  if (custom.length && !all) context.reserve(reserved);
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
    all
      ? undefined
      : (item) => {
          if (context.accept(item.occurrences)) return true;
          limited = true;
          return false;
        },
    minimum && custom.length === 0,
  );
  const items = [...custom, ...drawn].sort(documentOrder);
  return { items, limited };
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
