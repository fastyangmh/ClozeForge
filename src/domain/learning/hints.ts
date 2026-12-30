const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

type Hint = { level: number; clue: string };
export function hintStages(answer: string): Hint[] {
  const parts = Array.from(graphemes.segment(answer), (part) => part.segment);
  const length = parts.length;
  const stages: Hint[] = [];
  const mask = parts.includes("_") && parts.at(-1) !== "•" ? "•" : "_";
  const targets = [0, 1, length / 3, length / 2, length * 0.75];
  let previous = -1;
  targets.forEach((target, index) => {
    const shown = Math.min(length - 1, Math.round(target));
    if (shown <= previous) return;
    const clue = parts.slice(0, shown).join("") + mask.repeat(length - shown);
    if (stages.at(-1)?.clue === clue) return;
    stages.push({ level: index + 1, clue });
    previous = shown;
  });
  return stages;
}

export type HintHistory = {
  events: readonly { at: number; level: number }[];
  clue: string;
  exhausted: boolean;
  length: number;
};

export function nextHint(
  answer: string,
  history: HintHistory,
  at: number,
): HintHistory {
  if (history.exhausted) return history;
  const stages = hintStages(answer);
  const stage = stages[history.events.length];
  if (!stage) return history;
  const events = [...history.events, { at, level: stage.level }];
  return {
    events,
    clue: stage.clue,
    length: stages[0]?.clue.length ?? 0,
    exhausted: events.length === stages.length,
  };
}

export function recallOutcome(hints: Pick<HintHistory, "events">) {
  return hints.events.length ? "assisted" : "recalled";
}
