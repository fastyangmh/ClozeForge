import { Shuffle } from "lucide-react";
import { practiceSeed } from "../../infrastructure/random";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { Labels } from "../../app/preferences";
import { Button } from "../../app/ui/Button";
import type { PracticeSession } from "../../domain/cloze/practice";
import { analyzeDocument } from "../../infrastructure/analysis";
import type { PracticeInput } from "../../infrastructure/analysis-task";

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
  async function run(
    prepare: () => Promise<PracticeInput | undefined> | PracticeInput,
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
      plan = await analyzeDocument(input, signal);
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

export function AnalysisStatus({
  analysis,
  t,
  retry,
}: {
  analysis: ReturnType<typeof useAnalysis>;
  t: Labels;
  retry: () => void;
}) {
  if (analysis.status === "empty")
    return (
      <p className="px-6 pb-4 font-medium" role="alert">
        {t.noWords}
      </p>
    );
  if (analysis.status === "failed")
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center gap-2 p-3 text-sm"
      >
        {t.analysisFailed}
        <Button size="sm" variant="outline" onClick={retry}>
          {t.retryAnalysis}
        </Button>
      </div>
    );
  if (analysis.status !== "analyzing") return null;
  return (
    <div className="flex flex-wrap items-center gap-2 p-3 text-sm">
      <span role="status">{t.analyzing}</span>
      <Button size="sm" variant="outline" onClick={analysis.cancel}>
        {t.cancelAnalysis}
      </Button>
    </div>
  );
}

export function FreshDraw({
  plan,
  t,
  compact = false,
  onStart,
}: {
  plan: PracticeSession;
  t: Labels;
  compact?: boolean;
  onStart: (plan: PracticeSession) => void;
}) {
  const analysis = useAnalysis(onStart);
  const { version, eligibility, stopWords, grading } = plan;
  function start() {
    void analysis.run(() => ({
      document: { id: version.documentId, version },
      seed: practiceSeed(),
      settings: { eligibility, stopWords, grading },
    }));
  }
  return (
    <>
      <Button
        variant={compact ? "ghost" : "outline"}
        size={compact ? "sm" : "default"}
        disabled={analysis.status === "analyzing"}
        onClick={start}
      >
        <Shuffle aria-hidden />
        {t.redraw}
      </Button>
      <AnalysisStatus analysis={analysis} t={t} retry={start} />
    </>
  );
}
