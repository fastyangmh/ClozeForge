import type { RegexRule } from "./rules";
export const clozeEngineVersion = 2;
export type ClozeType = "word" | "sentence" | "custom";
export type ClozeSelection = ClozeType | "mixed";
export const mixedChoices = ["word", "sentence", "both"] as const;
export type MixedTypes = (typeof mixedChoices)[number];
export type PracticeMode = "random" | "custom" | "weakness";
type SelectionSettings = {
  mode: PracticeMode;
  clozeType: ClozeSelection;
  mixedTypes: MixedTypes;
  parseMarks: boolean;
};
export function selectionSettings({
  mode = "random",
  clozeType = "word",
  mixedTypes = "word",
  parseMarks = true,
}: Partial<SelectionSettings>): SelectionSettings {
  return { mode, clozeType, mixedTypes, parseMarks };
}
export function selectsTypeWithoutExtraction(
  { clozeType, mixedTypes, parseMarks }: SelectionSettings,
  type: ClozeType,
) {
  if (type === "custom")
    return parseMarks && (clozeType === "custom" || clozeType === "mixed");
  return (
    clozeType === type ||
    (clozeType === "mixed" && (mixedTypes === type || mixedTypes === "both"))
  );
}

export function canProduceType(
  settings: SelectionSettings & { rules: readonly RegexRule[] },
  type: ClozeType,
) {
  return (
    selectsTypeWithoutExtraction(settings, type) ||
    (type === "custom" && hasExtraction(settings.rules))
  );
}

export function hasExtraction(rules: readonly RegexRule[]) {
  return rules.some((rule) => rule.enabled && rule.kind === "extract");
}

export function validReview(
  mode: PracticeMode,
  review: { only: boolean; count: number } | undefined,
  items: number,
) {
  if (mode !== "weakness") return review === undefined;
  return (
    !!review &&
    Number.isSafeInteger(review.count) &&
    review.count > 0 &&
    (review.only ? review.count === items : review.count <= items)
  );
}
