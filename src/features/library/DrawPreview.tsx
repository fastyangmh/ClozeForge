import { Button } from "../../app/ui/Button";
import { drawValues, usePreferences } from "../../app/preferences";
import type { Labels } from "../../app/preferences";
import type { useAnalysis } from "../../app/useAnalysis";

export function DrawPreview({
  analysis,
  t,
}: {
  analysis: ReturnType<typeof useAnalysis>;
  t: Labels;
}) {
  const { summary, stages, results } = analysis;
  if (!summary || !stages) return null;
  const { selected, positions, shortfall, target } = summary;
  return (
    <section
      aria-label={t.drawPreview}
      aria-live="polite"
      className="mx-4 mb-4 space-y-2 rounded-lg bg-accent px-4 py-3 text-sm sm:mx-6"
    >
      <div className="flex flex-wrap gap-x-5 gap-y-1 font-semibold tabular-nums text-primary">
        <span>{t.candidates(stages.retained)}</span>
        <span>{t.selectedCount(selected)}</span>
        <span>{t.positionCount(positions)}</span>
      </div>
      {results.some((r) => r.count !== null) && (
        <p>{t.ruleStages(stages.before, stages.included, stages.retained)}</p>
      )}
      {selected === 0 && (
        <>
          <p className="font-semibold">
            {!stages.before
              ? t.zeroBase
              : !stages.included
                ? t.zeroInclude
                : t.zeroExclude}
          </p>
          <p>{t.resetHelp}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const kind = stages.included ? "exclude" : "include";
                const index = usePreferences
                  .getState()
                  .rules.findIndex(
                    (rule) => rule.enabled && rule.kind === kind,
                  );
                const field =
                  stages.before && index >= 0
                    ? document.querySelector<HTMLInputElement>(
                        '[data-pattern="' + index + '"]',
                      )
                    : null;
                const details = field?.closest("details");
                if (details) details.open = true;
                (field ?? document.getElementById("practice-mode"))?.focus();
              }}
            >
              {t.editSettings}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const { rules, grading } = usePreferences.getState();
                usePreferences.setState({
                  ...drawValues(usePreferences.getInitialState()),
                  grading,
                  rules: rules.map((rule) => ({ ...rule, enabled: false })),
                });
                document.getElementById("practice-mode")?.focus();
              }}
            >
              {t.resetDraw}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                analysis.cancel();
                document.getElementById("markdown")?.focus();
              }}
            >
              {t.returnNote}
            </Button>
          </div>
        </>
      )}
      {shortfall ? (
        <p>
          {t.shortfall(selected, target)} {t[shortfall]}
        </p>
      ) : selected > target ? (
        <p>{t.aboveTarget}</p>
      ) : (
        selected < stages.retained && <p>{t.withinBudget(target)}</p>
      )}
    </section>
  );
}
