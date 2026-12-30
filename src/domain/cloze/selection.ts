import type { PracticeSettings } from "./practice";
export type ClozeType = "word" | "sentence" | "custom";
export type ClozeSelection = ClozeType | "mixed";
export type MixedTypes = "word" | "sentence" | "both";
export function includesType(
  {
    clozeType = "word",
    mixedTypes = "word",
    parseMarks = true,
  }: PracticeSettings,
  type: ClozeType,
) {
  if (type === "custom")
    return parseMarks && (clozeType === "custom" || clozeType === "mixed");
  return (
    clozeType === type ||
    (clozeType === "mixed" && (mixedTypes === type || mixedTypes === "both"))
  );
}
