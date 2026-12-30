import { mapOccurrence, type eligibleRuns } from "../document/eligibility";
import type { Occurrence } from "./spans";

export type RegexRule = {
  kind: "include" | "exclude" | "extract";
  pattern: string;
  flags: string;
  enabled: boolean;
};
export type RuleResult = { count: number | null; error?: "syntax" };
export type RuleStages = {
  overlapping?: number;
  before: number;
  included: number;
  retained: number;
};
export type RuleProgress = (index: number | null, result?: RuleResult) => void;

type Target = { answer: string };
export function compileRule({ pattern, flags }: RegexRule) {
  if (!pattern) throw new SyntaxError();
  return new RegExp(pattern, flags.includes("g") ? flags : flags + "g");
}

export function applyRules<T extends Target>(
  rules: readonly RegexRule[],
  runs: ReturnType<typeof eligibleRuns>,
  groups: Map<string, T>,
  extract: (answer: string, occurrence: Occurrence) => void,
  progress?: RuleProgress,
) {
  const results: RuleResult[] = rules.map(() => ({ count: null }));
  const allowed = new Set<T>(),
    excluded = new Set<T>();
  let requireInclude = false;
  function evaluate(index: number, run: (expression: RegExp) => number) {
    const rule = rules[index]!;
    progress?.(index);
    try {
      const expression = compileRule(rule);
      results[index] = { count: run(expression) };
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      results[index] = { count: null, error: "syntax" };
    }
    progress?.(null, results[index]);
  }

  rules.forEach((rule, index) => {
    if (!rule.enabled || rule.kind !== "extract") return;
    evaluate(index, (expression) => {
      let count = 0;
      for (const run of runs) {
        // matchAll advances after zero-width matches, including in Unicode mode.
        for (const match of run.text.matchAll(expression)) {
          const answer = match[0];
          if (!answer.trim()) continue;
          extract(
            answer,
            mapOccurrence(run, match.index, match.index + answer.length),
          );
          count++;
        }
      }
      return count;
    });
  });
  rules.forEach((rule, index) => {
    if (!rule.enabled || rule.kind === "extract") return;
    const matches = rule.kind === "include" ? allowed : excluded;
    if (rule.kind === "include") requireInclude = true;
    evaluate(index, (expression) => {
      let count = 0;
      for (const item of groups.values()) {
        expression.lastIndex = 0;
        if (!expression.test(item.answer)) continue;
        matches.add(item);
        count++;
      }
      return count;
    });
  });
  const candidates = [...groups.values()].filter(
    (item) => (!requireInclude || allowed.has(item)) && !excluded.has(item),
  );
  const stages: RuleStages = {
    before: groups.size,
    included: requireInclude ? allowed.size : groups.size,
    retained: candidates.length,
  };
  return { results, stages, candidates };
}
