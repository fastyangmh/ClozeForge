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
  const draw = { seed, context, all, extracting, manual };
  const { items, limited } =
    priorities && !all
      ? drawReview(draw, remaining, target, priorities, recency)
      : drawBatch(draw, remaining, target, "automatic", recency);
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

type Draw = {
  seed: number;
  context: ReturnType<typeof wordContext>;
  all: boolean;
  extracting: boolean;
  manual: PracticeItem[];
};
type Rank = ReadonlyMap<string, number>;

function ordered(pool: PracticeItem[], seed: number, rank?: Rank) {
  const shuffled = seededOrder(pool, seed);
  if (rank?.size) {
    const rankOf = (item: PracticeItem) => rank.get(item.key) ?? -1;
    shuffled.sort((a, b) => rankOf(a) - rankOf(b));
  }
  return shuffled;
}

function drawReview(
  draw: Draw,
  remaining: PracticeItem[],
  target: number,
  priorities: Rank,
  recency?: Rank,
) {
  const isWeak = (item: PracticeItem) => priorities.has(item.key);
  const weak = ordered(remaining.filter(isWeak), draw.seed, priorities);
  const others = ordered(
    remaining.filter((item) => !isWeak(item)),
    draw.seed,
    recency,
  );
  const requiredOthers = draw.manual.filter((item) => !isWeak(item)).length;
  const quota = others.length
    ? Math.min(target, Math.round(target * 0.7) + requiredOthers)
    : target;
  let result = drawBatch(draw, [], 0, "review");
  let accepted: PracticeItem[] = [];
  let limited = false;
  // Resolve each proposal against the original occurrences of the entire
  // selection. An added Sentence can move a Word to a different occurrence.
  function fill(queue: PracticeItem[], goal: number) {
    let cursor = 0;
    let limit = queue.length;
    const wordsOnly = queue.every((i) => i.type === "word");
    while (cursor < queue.length && result.items.length < goal) {
      const end = Math.min(
        queue.length,
        cursor + limit,
        wordsOnly ? queue.length : cursor + goal - result.items.length,
      );
      const proposal = accepted.concat(queue.slice(cursor, end));
      const rank = new Map(proposal.map((item, i) => [item.key, i]));
      draw.context.reset();
      const next = drawBatch(draw, proposal, goal, "review", rank);
      limited ||= next.limited;
      const included = new Set(next.items.map((i) => i.key));
      if (accepted.some((i) => !included.has(i.key))) {
        // Isolate conflicting additions so unrelated candidates can still fit.
        if (end - cursor > 1) limit = Math.ceil((end - cursor) / 2);
        else cursor = end;
        continue;
      }
      cursor = end;
      limit = queue.length;
      accepted = proposal.filter((i) => included.has(i.key));
      result = next;
    }
  }
  fill(weak, quota);
  if (!result.items.length && weak.length) {
    // As in Random mode, retain one item on tiny, context-free notes.
    return { items: [weak[0]!], limited: true };
  }
  fill(others, target);
  if (result.items.length < target) {
    const chosen = new Set(accepted.map((i) => i.key));
    fill(
      weak.filter((i) => !chosen.has(i.key)),
      target,
    );
  }
  return { items: result.items, limited };
}

function drawBatch(
  { manual, seed, extracting, context, all }: Draw,
  remaining: PracticeItem[],
  target: number,
  allocation: "automatic" | "review",
  rank?: Rank,
) {
  const order = (pool: PracticeItem[]) => ordered(pool, seed, rank);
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
    allocation === "automatic" && custom.length === 0,
    allocation === "review",
  );
  const items = [...custom, ...drawn];
  return { items, limited };
}

type Shortfall = "context" | "available" | "overlap" | null;
function drawAutomatic(
  candidates: PracticeItem[],
  count: number,
  order: (pool: PracticeItem[]) => PracticeItem[],
  acceptWord?: (item: PracticeItem) => boolean,
  ensureOne = false,
  allocated = false,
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
  const quota = allocated
    ? sentences.length
    : Math.max(Math.ceil(count / 2), count - words.length);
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
