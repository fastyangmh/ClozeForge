import { Shuffle, RotateCcw } from "lucide-react";
import type { Labels } from "../../app/preferences";
import { Button, buttonVariants } from "../../app/ui/Button";
import type { PracticeSession } from "../../domain/cloze/practice";
import { retrySummary, summarize } from "../../domain/learning/report";
import { startFresh } from "./draw";
import type { PracticeHistory } from "./session";

function percent(value: number | null) {
  return value === null ? "—" : value + "%";
}

function duration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

export function Report({
  t,
  history,
  onStart,
  onRetry,
  retryOpen,
}: {
  t: Labels;
  onRetry: () => void;
  retryOpen: boolean;
  history: PracticeHistory;
  onStart: (plan: PracticeSession) => void;
}) {
  const report = history.latest;
  if (!report) return <p>{t.emptyReport}</p>;
  const { plan, results, durationMs } = report;
  const { counts, rates, selected, answered, weak } = summarize(results);
  const { forgetting } = history;
  const retry = retrySummary(report, report.retries);
  const metrics = [
    "recalled",
    "assisted",
    "forgotten",
    "selfAssessed",
    "firstAttempt",
    "hintUse",
  ] as const;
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
              {t.duration} {duration(durationMs)}
            </p>
            <p>
              {t.unanswered} {counts.unanswered}
            </p>
          </div>
        </div>
        <p className="border-t border-line pt-4 text-sm text-muted">
          {t.rateBase}
        </p>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3">
          {metrics.map((metric) => (
            <div key={metric}>
              <dt className="text-sm font-medium text-muted">
                {t.rates[metric]}
              </dt>
              <dd className="mt-1 text-xl font-semibold">
                {percent(rates[metric])}
              </dd>
            </div>
          ))}
        </dl>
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
        </div>
      </section>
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
                    {t.forgettingCount} {forgetting.get(item.key) ?? 0}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => startFresh(plan, onStart)}>
          <Shuffle aria-hidden />
          {t.redraw}
        </Button>
        <Button variant="outline" onClick={() => onStart(plan)}>
          <RotateCcw aria-hidden />
          {t.replay}
        </Button>
      </div>
    </div>
  );
}
