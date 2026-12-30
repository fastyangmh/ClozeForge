import type { Workspace } from "../../app/workspace";
import { useState } from "react";
import { RuleEditor } from "./RuleEditor";
import type { RegexRule } from "../../domain/cloze/rules";
import { Shuffle } from "lucide-react";
import { useAnalysis, practiceSettings } from "../../app/useAnalysis";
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
        {analysis.results.some((r) => r.count !== null)
          ? t.noRuleMatches
          : {
              word: t.noWords,
              sentence: t.noSentences,
              custom: t.noMarks,
              mixed: t.noMixed,
            }[clozeType]}{" "}
        {analysis.summary?.ignoredDocument && (
          <a
            className="text-primary underline"
            href={"#/document/" + analysis.summary.ignoredDocument}
          >
            {t.ignoredItems}
          </a>
        )}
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
  prepareDraw,
  plan,
  t,
  compact = false,
  onStart,
}: {
  prepareDraw: Workspace["prepareDraw"];
  plan: PracticeSession;
  t: Labels;
  compact?: boolean;
  onStart: (plan: PracticeSession) => void;
}) {
  const analysis = useAnalysis(onStart);
  const { version } = plan;
  const settings = practiceSettings(plan);
  const [override, setOverride] = useState<readonly RegexRule[]>();
  const rules = override ?? settings.rules;
  function start() {
    void analysis.run(() =>
      prepareDraw({ id: version.documentId, version }, { ...settings, rules }),
    );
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
      {(analysis.issue || override) && (
        <RuleEditor
          t={t}
          rules={rules}
          onDraft={() => setOverride(rules)}
          onChange={(next) => {
            analysis.cancel();
            setOverride(next);
          }}
          analysis={analysis}
          retry={start}
        />
      )}
      <AnalysisStatus
        clozeType={settings.clozeType}
        analysis={analysis}
        t={t}
        retry={start}
      />
    </>
  );
}
