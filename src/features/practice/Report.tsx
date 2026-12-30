import { canonicalKey } from "../../domain/cloze/identity";
import { useRef } from "react";
import { Review } from "./Review";
import type { Workspace } from "../../app/workspace";
import { RotateCcw } from "lucide-react";
import type { Labels } from "../../app/preferences";
import { Button, buttonVariants } from "../../app/ui/Button";
import type { PracticeSession } from "../../domain/cloze/practice";
import { retrySummary, summarize } from "../../domain/learning/report";
import { FreshDraw } from "./Analysis";
import type { PracticeHistory } from "./session";

import { percent, duration, Rates } from "./Rates";

export function Report({
  t,
  history,
  onStart,
  workspace,
  onRetry,
  retryOpen,
}: {
  t: Labels;
  onRetry: () => void;
  retryOpen: boolean;
  history: PracticeHistory;
  workspace: Workspace;
  onStart: (plan: PracticeSession) => void;
}) {
  const pendingRef = useRef<(() => void) | null>(null);
  const report = history.latest;
  if (!report) return <p>{t.emptyReport}</p>;
  const { plan, results } = report;
  const { counts, rates, selected, answered, weak } = summarize(results);
  const { forgetting } = history;
  const retry = retrySummary(report);
  return (
    <div className="mt-6 space-y-6 tabular-nums">
      <section className="space-y-4 rounded-2xl border border-line bg-panel p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold">{t.completion}</h3>
            <div className="mt-1 flex items-baseline gap-3">
              <strong className="text-3xl font-semibold text-primary">
                {percent(rates.completion)}
              </strong>
              <span className="text-muted">
                {answered} / {selected}
              </span>
            </div>
          </div>
          <div className="text-sm text-muted">
            <p>
              {t.duration} {duration(retry.totalDurationMs)}
            </p>
            <p>
              {t.unanswered} {counts.unanswered}
            </p>
          </div>
        </div>
        <Rates t={t} rates={rates} />
      </section>
      <section className="space-y-3 rounded-2xl border border-line bg-panel p-5 sm:p-7">
        <h3 className="font-semibold">
          {t.firstForgotten} {retry.firstForgotten}
        </h3>
        <div className="grid grid-cols-2 gap-3 text-sm xl:grid-cols-4">
          <span>
            {t.retryRounds} {retry.rounds}
          </span>
          <span>
            {t.retryForgotten} {retry.retryForgotten}
          </span>
          <span>
            {t.recovered} {retry.recovered}
          </span>
          <span>
            {t.remaining} {retry.remaining.size}
          </span>
        </div>
        {retry.firstForgotten > 0 && (
          <p className="text-sm text-muted">{t.retryRule}</p>
        )}
        <div className="flex flex-wrap gap-2">
          {retry.remaining.size > 0 && (
            <Button onClick={onRetry}>
              {retryOpen
                ? t.continueRetry
                : retry.rounds
                  ? t.retryAgain
                  : t.retryFirst}
            </Button>
          )}
          <a
            className={buttonVariants({ variant: "outline" })}
            href="#/library"
          >
            {t.done}
          </a>
          <a
            className={buttonVariants({ variant: "ghost" })}
            href={"#/document/" + report.documentId}
          >
            {t.documentHistory}
          </a>
        </div>
      </section>
      <Review
        pendingRef={pendingRef}
        key={report.id}
        id={report.documentId}
        onStart={onStart}
        t={t}
        workspace={workspace}
      />
      <section>
        <h3 className="mb-3 text-xl font-semibold">{t.weakAnswers}</h3>
        {weak.length === 0 ? (
          <p className="text-muted">{t.noWeak}</p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-panel">
            {weak.map((item) => (
              <li
                key={item.key}
                className="flex flex-wrap items-center justify-between gap-2 px-5 py-3"
              >
                <span className="font-medium whitespace-pre-wrap wrap-anywhere">
                  {item.answer}
                </span>
                <span className="flex flex-wrap gap-x-4 text-sm text-muted">
                  <span>
                    {item.outcome === "forgotten"
                      ? t.forgotten
                      : t.assistedLabel}
                  </span>
                  <span>
                    {t.forgettingCount}{" "}
                    {forgetting.get(canonicalKey(item.key)) ?? 0}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="flex flex-wrap gap-2">
        <FreshDraw
          pendingRef={pendingRef}
          prepareDraw={workspace.prepareDraw}
          key={report.id}
          plan={plan}
          onStart={onStart}
          t={t}
        />
        <Button variant="outline" onClick={() => onStart(plan)}>
          <RotateCcw aria-hidden />
          {t.replay}
        </Button>
      </div>
    </div>
  );
}
