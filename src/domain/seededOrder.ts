// Draw without replacement. Stable sorting this order preserves seeded ties.
export function seededOrder<T>(pool: readonly T[], seed: number) {
  const remaining = pool.slice(),
    result: T[] = [];
  let state = seed >>> 0;
  while (remaining.length) {
    const size = remaining.length;
    const index =
      size === pool.length
        ? state % size
        : Math.floor((state / 2 ** 32) * size);
    result.push(remaining[index]!);
    remaining[index] = remaining[size - 1]!;
    remaining.pop();
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  }
  return result;
}
