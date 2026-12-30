import { selectionSettings } from "../domain/cloze/selection";
import { practiceSeed } from "../infrastructure/random";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

import type {
  PracticeSession,
  PracticeSettings,
} from "../domain/cloze/practice";
import { analyzeDocument } from "../infrastructure/analysis";
import type { PracticeInput } from "../infrastructure/analysis-task";

// Send only generation settings to the worker, leaving UI actions and saved trees behind.
export function practiceSettings(settings: Required<PracticeSettings>) {
  const { eligibility, stopWords, grading } = settings;
  return { ...selectionSettings(settings), eligibility, stopWords, grading };
}

type Status = "idle" | "saving" | "analyzing" | "empty" | "failed";
export function useAnalysis(onStart: (plan: PracticeSession) => void) {
  const [status, setStatus] = useState<Status>("idle");
  const active = useRef<AbortController | null>(null);
  const cancel = useCallback(() => {
    active.current?.abort();
    active.current = null;
    setStatus("idle");
  }, []);
  useLayoutEffect(() => {
    window.addEventListener("hashchange", cancel);
    return () => {
      window.removeEventListener("hashchange", cancel);
      active.current?.abort();
    };
  }, [cancel]);
  type Selection = Omit<PracticeInput, "seed">;
  async function run(
    prepare: () => Promise<Selection | undefined> | Selection,
  ) {
    active.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    const route = location.hash;
    active.current = controller;
    setStatus("saving");
    let plan: PracticeSession | null;
    try {
      const input = await prepare();
      if (signal.aborted) return;
      if (!input) {
        setStatus("idle");
        return;
      }
      setStatus("analyzing");
      plan = await analyzeDocument({ ...input, seed: practiceSeed() }, signal);
    } catch {
      if (!signal.aborted) setStatus("failed");
      return;
    } finally {
      if (active.current === controller) active.current = null;
    }
    if (signal.aborted || location.hash !== route) return;
    setStatus(plan ? "idle" : "empty");
    if (plan) onStart(plan);
  }
  return { status, cancel, run };
}
