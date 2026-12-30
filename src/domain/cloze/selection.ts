import type { RegexRule } from "./rules";
export type ClozeType = "word" | "sentence" | "custom";
export type ClozeSelection = ClozeType | "mixed";
export const mixedChoices = ["word", "sentence", "both"] as const;
export type MixedTypes = (typeof mixedChoices)[number];
type SelectionSettings = {
  clozeType: ClozeSelection;
  mixedTypes: MixedTypes;
  parseMarks: boolean;
};
export function selectionSettings({
  clozeType = "word",
  mixedTypes = "word",
  parseMarks = true,
}: Partial<SelectionSettings>): SelectionSettings {
  return { clozeType, mixedTypes, parseMarks };
}
export function includesType(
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

export function acceptsType(
  settings: SelectionSettings & { rules: readonly RegexRule[] },
  type: ClozeType,
) {
  return (
    includesType(settings, type) ||
    (type === "custom" &&
      settings.rules.some((rule) => rule.enabled && rule.kind === "extract"))
  );
}
