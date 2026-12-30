import { Shuffle, RotateCcw } from "lucide-react";
import type { Labels } from "../../app/preferences";
import { Button } from "../../app/ui/Button";
import {
  redrawPractice,
  type PracticeSession,
} from "../../domain/cloze/practice";
import { forgettingCounts, summarize } from "../../domain/learning/report";
import { practiceSeed } from "../../infrastructure/random";
import type { CompletedSession } from "./session";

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
}: {
  t: Labels;
  history: readonly CompletedSession[];
  onStart: (plan: PracticeSession) => void;
}) {
  const report = history.at(-1);
  if (!report) return <p>{t.emptyReport}</p>;
  const { plan, results, durationMs } = report;
  const { counts, rates, selected, answered, weak } = summarize(results);
  const forgetting = forgettingCounts(history);
  const metrics = [
    "recalled",
    "assisted",
    "forgotten",
    "selfAssessed",
    "firstAttempt",
    "hintUse",
  ] as const;
  function redraw() {
    const next = redrawPractice(plan, practiceSeed());
    if (next) onStart(next);
  }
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
        <dl className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3">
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
                      : t.rates.assisted}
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
        <Button onClick={redraw}>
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
