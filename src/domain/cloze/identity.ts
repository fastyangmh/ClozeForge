import type { ClozeType } from "./selection";
export function itemKey(documentId: string, type: ClozeType, answer: string) {
  return JSON.stringify([documentId, type, answer]);
}

export function itemType(key: string): ClozeType {
  const parts: unknown = JSON.parse(key);
  const type: unknown = Array.isArray(parts) ? parts[1] : null;
  if (type === "word" || type === "sentence" || type === "custom") return type;
  throw new Error("Invalid Practice Item key");
}
