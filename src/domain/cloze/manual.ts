import type { Root } from "mdast";
import {
  eligibleRuns,
  mapOccurrence,
  type Eligibility,
} from "../document/eligibility";

export function manualMarks(tree: Root, eligibility: Eligibility) {
  const marks = [];
  // Code is never mark syntax, even when it is eligible for automatic questions.
  for (const run of eligibleRuns(tree, {
    ...eligibility,
    code: false,
    inlineCode: false,
  })) {
    for (const match of run.text.matchAll(/(?<!\{)\{\{([^{}]+)\}\}(?!\})/gu)) {
      const inside = match[1]!;
      const answer = inside.trim();
      if (!answer) continue;
      const start = match.index + 2 + inside.length - inside.trimStart().length;
      const end = start + answer.length;
      marks.push({
        answer,
        occurrence: {
          ...mapOccurrence(run, start, end),
          delimiters: [
            ...mapOccurrence(run, match.index, start).spans,
            ...mapOccurrence(run, end, match.index + match[0].length).spans,
          ],
        },
      });
    }
  }
  return marks;
}
