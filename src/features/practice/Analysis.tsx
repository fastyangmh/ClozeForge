import { Shuffle } from "lucide-react";
import { useAnalysis } from "../../app/useAnalysis";
import type { Labels } from "../../app/preferences";
import { Button } from "../../app/ui/Button";
import type { PracticeSession } from "../../domain/cloze/practice";
export function AnalysisStatus({
  analysis,
  clozeType,
  t,
  retry,
}: {
  clozeType: PracticeSession["clozeType"];
  analysis: ReturnType<typeof useAnalysis>;
  t: Labels;
  retry: () => void;
}) {
  if (analysis.status === "empty")
    return (
      <p className="px-6 pb-4 font-medium" role="alert">
        {clozeType === "sentence" ? t.noSentences : t.noWords}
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
  return <AnalysisProgress t={t} cancel={analysis.cancel} />;
}
export function AnalysisProgress({
  t,
  cancel,
}: {
  t: Labels;
  cancel: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 p-3 text-sm">
      <span role="status">{t.analyzing}</span>
      <Button size="sm" variant="outline" onClick={cancel}>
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
  const { version, clozeType = "word", eligibility, stopWords, grading } = plan;
  function start() {
    void analysis.run(() => ({
      document: { id: version.documentId, version },

      settings: { clozeType, eligibility, stopWords, grading },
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
      <AnalysisStatus
        clozeType={clozeType}
        analysis={analysis}
        t={t}
        retry={start}
      />
    </>
  );
}
