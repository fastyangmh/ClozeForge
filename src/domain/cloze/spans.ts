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
