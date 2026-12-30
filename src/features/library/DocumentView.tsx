import { Review } from "../practice/Review";
import type { PracticeSession } from "../../domain/cloze/practice";
import { WeaknessList } from "./WeaknessList";
import { useEffect, useMemo, useState } from "react";
import { useStore } from "zustand";
import type { Labels } from "../../app/preferences";
import type { Workspace } from "../../app/workspace";
import type { PracticeHistory } from "../practice/session";
import { retrySummary, summarize } from "../../domain/learning/report";
import { duration, percent, Rates } from "../practice/Rates";

type Props = {
  onStart: (plan: PracticeSession) => void;
  t: Labels;
  workspace: Workspace;
  documentId: string | undefined;
  history: PracticeHistory;
};

export function DocumentView({
  onStart,
  t,
  workspace,
  documentId,
  history,
}: Props) {
  const { current, note, entries } = useStore(workspace.state);
  const [source, setSource] = useState<string | null>();
  const id = documentId ?? current?.id;
  const lookup = id && id !== current?.id;
  useEffect(() => {
    if (!id || !lookup) return;
    let active = true;
    void workspace.readDocument(id).then(
      (doc) => {
        if (active) setSource(doc.version.source);
      },
      () => {
        if (active) setSource(null);
      },
    );
    return () => {
      active = false;
    };
  }, [workspace, id, lookup]);
  const records = useMemo(
    () => history.records.filter((r) => r.documentId === id),
    [history.records, id],
  );
  const text = lookup ? source : note;
  if (text === undefined) return <p aria-busy />;
  if (text === null) return <p role="alert">{t.storageError}</p>;
  if (!text.trim() && !id) return <p>{t.empty}</p>;
  const stats = id ? history.statistics.get(id) : undefined;

  const name = entries.find((d) => d.id === id)?.name;
  return (
    <div className="mt-6 space-y-6">
      {name && <h3 className="text-xl font-semibold wrap-anywhere">{name}</h3>}
      <pre className="max-h-96 overflow-auto rounded-2xl border border-line bg-panel p-5 whitespace-pre-wrap wrap-anywhere">
        {text}
      </pre>
      {id && <Review id={id} workspace={workspace} onStart={onStart} t={t} />}
      {stats && (
        <section className="space-y-4 rounded-2xl border border-line bg-panel p-5 tabular-nums sm:p-7">
          <h3 className="text-lg font-semibold">{t.statistics}</h3>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <span>
              {t.completion} {percent(stats.rates.completion)}
            </span>
            <span>
              {t.answered} {stats.answered} / {stats.selected}
            </span>
          </div>
          <Rates t={t} rates={stats.rates} />
        </section>
      )}
      {id && (
        <WeaknessList
          key={id}
          id={id}
          workspace={workspace}
          records={records}
          t={t}
        />
      )}
      {id && (
        <section aria-labelledby="practice-history">
          <h3 id="practice-history" className="mb-3 text-xl font-semibold">
            {t.history}
          </h3>
          {records.length === 0 ? (
            <p className="text-muted">{t.noHistory}</p>
          ) : (
            <ol className="divide-y divide-line rounded-2xl border border-line bg-panel">
              {records.toReversed().map((record) => {
                const { rates, answered, selected } = summarize(record.results);
                const retry = retrySummary(record);
                const date = new Date(record.completedAt);
                return (
                  <li key={record.id} className="space-y-2 p-5 tabular-nums">
                    <time className="font-medium" dateTime={date.toISOString()}>
                      {date.toLocaleString(document.documentElement.lang)}
                    </time>
                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
                      <span>
                        {t.answered} {answered} / {selected}
                      </span>
                      <span>
                        {t.rates.recalled} {percent(rates.recalled)}
                      </span>
                      <span>
                        {t.firstForgotten} {retry.firstForgotten}
                      </span>
                      <span>
                        {t.retryRounds} {retry.rounds}
                      </span>
                      <span>
                        {t.recovered} {retry.recovered}
                      </span>
                      <span>
                        {t.duration} {duration(retry.totalDurationMs)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}
