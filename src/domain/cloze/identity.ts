import type { ClozeType } from "./selection";
// Line endings encode the same soft break. Keep case, punctuation, width,
// and all other whitespace significant regardless of grading preferences.
export function canonicalContent(answer: string) {
  return answer.replace(/\r\n?/g, "\n");
}

export function itemKey(documentId: string, type: ClozeType, answer: string) {
  return JSON.stringify([documentId, type, canonicalContent(answer)]);
}

export function parseItemKey(key: string, documentId?: string) {
  const parts: unknown = JSON.parse(key);
  const type: unknown = Array.isArray(parts) ? parts[1] : null;
  if (
    Array.isArray(parts) &&
    (type === "word" || type === "sentence" || type === "custom")
  ) {
    const [id, , answer] = parts;
    if (
      typeof id === "string" &&
      (documentId === undefined || documentId === id) &&
      typeof answer === "string" &&
      answer &&
      JSON.stringify([id, type, answer]) === key
    )
      return { key, answer, type, documentId: id } as const;
  }
  throw new Error("Invalid Practice Item key");
}

// Older plans retain their original keys for exact replay. Use the same
// canonical identity for those keys when joining learning evidence.
export function canonicalKey(key: string) {
  if (!key.includes("\\r")) return key;
  const { documentId, type, answer } = parseItemKey(key);
  return itemKey(documentId, type, answer);
}
