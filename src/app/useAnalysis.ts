import type { ItemIdentity } from "../domain/learning/weakness";
import { practiceRecency, type HistoryEntry } from "../domain/learning/history";
import type { Document } from "../domain/document/document";
import { defaultAmount } from "../domain/cloze/amount";
import type { RuleResult, RuleStages } from "../domain/cloze/rules";
import { selectionSettings } from "../domain/cloze/selection";
import { practiceSeed } from "../infrastructure/random";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

import type {
  PracticeSession,
  PracticeSettings,
} from "../domain/cloze/practice";
import {
  analyzeDocument,
  analyzeCandidates,
  RuleFailure,
} from "../infrastructure/analysis";
import type { PracticeInput } from "../infrastructure/analysis-task";

// Send only generation settings to the worker, leaving UI actions and saved trees behind.
export function practiceSettings(
  settings: Required<Omit<PracticeSettings, "ignoredKeys">> &
    Pick<PracticeSettings, "ignoredKeys">,
) {
  const {
    amount = defaultAmount,
    ignoredKeys = [],
    rules = [],
    eligibility,
    stopWords,
    grading,
  } = settings;
  return {
    ...selectionSettings(settings),
    amount,
    ignoredKeys,
    rules,
    eligibility,
    stopWords,
    grading,
  };
}

export function analysisInput(
  document: Document,
  settings: ReturnType<typeof practiceSettings>,
  records: readonly HistoryEntry[],
) {
  return {
    document,
    settings,
    ...(settings.mode === "random" && {
      recency: practiceRecency(records, document.id),
    }),
  };
}

type RuleIssue = { kind: "syntax" | "timeout" | "execution"; index: number };
type Status = "idle" | "saving" | "analyzing" | "empty" | "failed";
export function useAnalysis(
  onStart:
    | ((plan: PracticeSession) => void)
    | { onCandidates: (items: ItemIdentity[]) => void },
) {
  const [status, setStatus] = useState<Status>("idle");
  const [stages, setStages] = useState<RuleStages | null>(null);
  const [issue, setIssue] = useState<RuleIssue | null>(null);
  const [results, setResults] = useState<RuleResult[]>([]);
  const [summary, setSummary] = useState<{
    seed: number;
    ignoredDocument: string | null;
    selected: number;
    positions: number;
    target: number;
    shortfall: PracticeSession["shortfall"];
  } | null>(null);
  const [preview, setPreview] = useState(false);
  const active = useRef<AbortController | null>(null);
  const cancel = useCallback(() => {
    active.current?.abort();
    active.current = null;
    setIssue(null);
    setSummary(null);
    setResults([]);
    setStages(null);
    setStatus("idle");
  }, []);
  useLayoutEffect(() => {
    // React may mount this screen before the browser delivers the hashchange
    // that brought us here. Only a subsequent navigation invalidates the job.
    let route = location.hash;
    function navigate() {
      if (route === location.hash) return;
      route = location.hash;
      cancel();
    }
    window.addEventListener("hashchange", navigate);
    return () => {
      window.removeEventListener("hashchange", navigate);
      active.current?.abort();
    };
  }, [cancel]);
  type Selection = Omit<PracticeInput, "seed">;
  async function run(
    prepare: (
      signal: AbortSignal,
    ) => Promise<Selection | undefined> | Selection,
    testOnly = false,
  ) {
    cancel();
    setPreview(testOnly);
    const controller = new AbortController();
    const { signal } = controller;
    const route = location.hash;
    active.current = controller;
    setStatus("saving");
    let plan: PracticeSession | null;
    let ignoredDocument: string | null = null;
    const seed = !testOnly && summary ? summary.seed : practiceSeed();
    try {
      const input = await prepare(signal);
      if (signal.aborted) return;
      if (!input) {
        setStatus("idle");
        return;
      }
      setStatus("analyzing");
      if (typeof onStart !== "function") {
        const { results, stages, items } = await analyzeCandidates(
          input,
          signal,
        );
        if (signal.aborted || location.hash !== route) return;
        setStages(stages);
        setResults(results);
        const invalid = results.findIndex((result) => result.error);
        if (invalid >= 0) setIssue({ kind: "syntax", index: invalid });
        else if (items.length) onStart.onCandidates(items);
        setStatus(invalid >= 0 || items.length ? "idle" : "empty");
        return;
      }
      if (input.settings.ignoredKeys?.length)
        ignoredDocument = input.document.id;
      let counts: RuleResult[] = [];
      plan = await analyzeDocument(
        { ...input, seed },
        signal,
        (values, summary) => {
          setStages(summary);
          counts = values;
        },
      );
      if (signal.aborted) return;
      setResults(counts);
      const invalid = counts.findIndex((result) => result.error);
      if (invalid >= 0) {
        setIssue({ kind: "syntax", index: invalid });
        setStatus("idle");
        return;
      }
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof RuleFailure) {
        setResults(error.results);
        setIssue({ kind: error.kind, index: error.index });
        setStatus("idle");
      } else setStatus("failed");
      return;
    } finally {
      if (active.current === controller) active.current = null;
    }
    if (signal.aborted || location.hash !== route) return;
    if (testOnly || !plan)
      setSummary({
        seed,
        ignoredDocument,
        selected: plan?.items.length ?? 0,
        positions:
          plan?.items.reduce(
            (count, item) => count + item.occurrences.length,
            0,
          ) ?? 0,
        target: plan?.target ?? 0,
        shortfall: plan?.shortfall ?? null,
      });
    setStatus(plan ? "idle" : "empty");
    if (plan && !testOnly) onStart(plan);
  }
  return { status, cancel, run, results, stages, issue, preview, summary };
}
