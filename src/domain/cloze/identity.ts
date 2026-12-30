import type { ClozeType } from "./selection";
export function itemKey(documentId: string, type: ClozeType, answer: string) {
  return JSON.stringify([documentId, type, answer]);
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
      itemKey(id, type, answer) === key
    )
      return { key, answer, type } as const;
  }
  throw new Error("Invalid Practice Item key");
}

export function itemType(key: string) {
  return parseItemKey(key).type;
}
