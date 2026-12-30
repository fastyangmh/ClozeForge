import type { Labels } from "../../app/preferences";
import type { DocumentStatistics } from "../../domain/learning/history";

export function percent(value: number | null) {
  return value === null ? "—" : value + "%";
}

export function duration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

export function Rates({
  t,
  rates,
}: {
  t: Labels;
  rates: DocumentStatistics["rates"];
}) {
  const metrics = [
    "recalled",
    "assisted",
    "forgotten",
    "selfAssessed",
    "firstAttempt",
    "hintUse",
  ] as const;
  return (
    <>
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
    </>
  );
}
