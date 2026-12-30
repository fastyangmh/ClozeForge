import { withoutTerminator } from "../cloze/sentences";
import type { ClozeType } from "../cloze/practice";
export const defaultGrading = {
  strict: false,
  ignoreCase: true,
  trim: true,
  collapseWhitespace: true,
  foldWidth: true,
  terminalPunctuation: true,
};

export type Grading = typeof defaultGrading;

function normalizeForGrading(text: string, settings: Grading, type: ClozeType) {
  let value = text;
  if (settings.foldWidth) {
    // Only full-width Latin letters and digits. Compatibility normalization also changes symbols.
    value = value.replace(/[Ａ-Ｚａ-ｚ０-９]/gu, (char) =>
      String.fromCharCode(char.charCodeAt(0) - 0xfee0),
    );
  }
  if (settings.trim) value = value.trim();
  if (settings.collapseWhitespace) value = value.replace(/\s+/gu, " ");
  if (settings.terminalPunctuation && /[\p{L}\p{N}]/u.test(value))
    value =
      type === "sentence"
        ? withoutTerminator(value)
        : value.replace(/(?<=\S)[.?!。！？]$/u, "");
  // Fold case variants including ß/SS and final sigma while retaining dotless i.
  if (settings.ignoreCase)
    value = value
      .toLowerCase()
      .replace(/[^ı]+/gu, (part) => part.toUpperCase());
  return value;
}

export function grade(
  answer: string,
  submitted: string,
  settings = defaultGrading,
  type: ClozeType = "word",
) {
  if (settings.strict) return answer === submitted;
  return (
    normalizeForGrading(answer, settings, type) ===
    normalizeForGrading(submitted, settings, type)
  );
}
