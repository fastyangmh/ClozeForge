export type Amount =
  { kind: "percent" | "count"; value: number } | { kind: "all" };
export const defaultAmount: Amount = { kind: "percent", value: 20 };
export function targetCount(available: number, amount: Amount) {
  if (amount.kind === "all") return available;
  if (!Number.isSafeInteger(amount.value) || amount.value <= 0)
    throw new RangeError("Invalid amount");
  if (amount.kind === "count") return amount.value;
  if (amount.value > 100) throw new RangeError("Invalid percentage");
  return Math.max(1, Math.round((available * amount.value) / 100));
}

// Older Practice Sessions stored only the default percentage.
export function legacyPercentage(amount: Amount) {
  return amount.kind === "percent" ? amount.value : 20;
}
