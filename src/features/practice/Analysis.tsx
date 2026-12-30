import type { Workspace } from "../../app/workspace";
import { useState, type RefObject } from "react";
import { RuleEditor } from "./RuleEditor";
import type { RegexRule } from "../../domain/cloze/rules";
import { Shuffle } from "lucide-react";
import { useAnalysis } from "../../app/useAnalysis";
import type { Labels } from "../../app/preferences";
import { Button } from "../../app/ui/Button";
import type { Document } from "../../domain/document/document";
import type {
  PracticeSession,
  DrawSettings,
} from "../../domain/cloze/practice";
export function AnalysisStatus({
  analysis,
  clozeType,
  t,
  retry,
  onRandom,
}: {
  clozeType: PracticeSession["clozeType"];
  analysis: ReturnType<typeof useAnalysis>;
  t: Labels;
  retry: () => void;
  onRandom?: () => void;
}) {
  if (analysis.status === "empty")
    return (
      <p className="px-6 pb-4 font-medium" role="alert">
        {analysis.summary?.reviewing
          ? t.noWeakItems
          : analysis.results.some((r) => r.count !== null)
            ? t.noRuleMatches
            : {
                word: t.noWords,
                sentence: t.noSentences,
                custom: t.noMarks,
                mixed: t.noMixed,
              }[clozeType]}{" "}
        {analysis.summary?.documentIdWithIgnoredItems && (
          <a
            className="text-primary underline"
            href={"#/document/" + analysis.summary.documentIdWithIgnoredItems}
          >
            {t.ignoredItems}
          </a>
        )}
        {analysis.summary?.reviewing && onRandom && (
          <Button
            size="sm"
            variant="outline"
            className="mt-2 block"
            onClick={onRandom}
          >
            {t.startRandom}
          </Button>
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

export type PendingDraw = RefObject<(() => void) | null>;

// Both actions on a report share a single pending draw. Rule edits and
// retries stay local to the action that started the analysis.
export function useDrawAction(
  onStart: (plan: PracticeSession) => void,
  prepareDraw: Workspace["prepareDraw"],
  source: (
    signal: AbortSignal,
  ) => Promise<{
    document: Document;
    settings: DrawSettings & { weakOnly?: boolean };
  }>,
  pendingRef?: PendingDraw,
) {
  const analysis = useAnalysis(onStart);
  const [randomDraw, setRandomDraw] = useState(false);
  function run(random: boolean) {
    if (pendingRef) {
      pendingRef.current?.();
      pendingRef.current = analysis.cancel;
    }
    setRandomDraw(random);
    void analysis.run(async (signal) => {
      const { document, settings } = await source(signal);
      signal.throwIfAborted();
      return prepareDraw(
        document,
        random ? { ...settings, mode: "random", weakOnly: false } : settings,
      );
    });
  }
  return {
    analysis,
    start: () => run(false),
    retry: () => run(randomDraw),
    onRandom: () => run(true),
  };
}

export function FreshDraw({
  pendingRef,
  prepareDraw,
  plan,
  t,
  compact = false,
  onStart,
}: {
  pendingRef?: PendingDraw;
  prepareDraw: Workspace["prepareDraw"];
  plan: PracticeSession;
  t: Labels;
  compact?: boolean;
  onStart: (plan: PracticeSession) => void;
}) {
  const { version } = plan;
  const [override, setOverride] = useState<readonly RegexRule[]>();
  const rules = override ?? plan.rules ?? [];
  const { analysis, start, retry, onRandom } = useDrawAction(
    onStart,
    prepareDraw,
    async () => ({
      document: { id: version.documentId, version },
      settings: { ...plan, rules, weakOnly: plan.review?.only ?? false },
    }),
    pendingRef,
  );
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
          retry={retry}
        />
      )}
      <AnalysisStatus
        clozeType={plan.clozeType ?? "word"}
        analysis={analysis}
        t={t}
        retry={retry}
        onRandom={onRandom}
      />
    </>
  );
}
