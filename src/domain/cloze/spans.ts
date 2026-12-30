import type { TextSpan } from "../document/eligibility";

export type Occurrence = {
  spans: TextSpan[];
  delimiters?: TextSpan[] | undefined;
};

// Index non-overlapping reserved ranges independently in each visible Markdown leaf.
export function reservedBy(items: readonly { occurrences: Occurrence[] }[]) {
  const leaves = new Map<number, TextSpan[]>();
  for (const item of items)
    for (const occurrence of item.occurrences) {
      for (const span of [
        ...occurrence.spans,
        ...(occurrence.delimiters ?? []),
      ]) {
        const row = leaves.get(span.nodeOffset) ?? [];
        row.push(span);
        leaves.set(span.nodeOffset, row);
      }
    }
  for (const row of leaves.values()) row.sort((a, b) => a.start - b.start);
  function overlaps(span: TextSpan) {
    const row = leaves.get(span.nodeOffset);
    if (!row) return false;
    let lo = 0,
      hi = row.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (row[mid]!.end <= span.start) lo = mid + 1;
      else hi = mid;
    }
    return lo < row.length && row[lo]!.start < span.end;
  }
  return (occurrence: Occurrence) => occurrence.spans.some(overlaps);
}

// Resolve overlapping extractions at visible text offsets. Leaves can be split
// by emphasis, so each match must claim all of its spans or none of them.
export function resolveExtractions<
  T extends { answer: string; occurrences: Occurrence[] },
>(items: T[]) {
  const lengths = new Map<number, number>();
  const matches = items.flatMap((item) =>
    item.occurrences.map((occurrence) => {
      for (const span of occurrence.spans)
        lengths.set(
          span.nodeOffset,
          Math.max(lengths.get(span.nodeOffset) ?? 0, span.end),
        );
      return { item, occurrence };
    }),
  );
  const used = new Map<number, Uint8Array>();
  for (const [offset, size] of lengths) used.set(offset, new Uint8Array(size));
  const reserved = reservedBy(
    items.map((item) => ({
      occurrences: item.occurrences.filter((o) => o.delimiters),
    })),
  );
  matches.sort((a, b) => {
    const first = a.occurrence.spans[0]!,
      second = b.occurrence.spans[0]!;
    return (
      b.item.answer.length - a.item.answer.length ||
      first.nodeOffset - second.nodeOffset ||
      first.start - second.start
    );
  });
  const chosen = new Map<T, Occurrence[]>();
  for (const { item, occurrence } of matches) {
    if (!occurrence.delimiters && reserved(occurrence)) continue;
    const ranges = occurrence.spans.map((span) =>
      used.get(span.nodeOffset)!.subarray(span.start, span.end),
    );
    if (ranges.some((range) => range.includes(1))) continue;
    for (const range of ranges) range.fill(1);
    const list = chosen.get(item) ?? [];
    list.push(occurrence);
    chosen.set(item, list);
  }
  return items.flatMap((item) => {
    const occurrences = chosen.get(item);
    return occurrences ? [{ ...item, occurrences }] : [];
  });
}
