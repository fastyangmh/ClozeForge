import { useMemo, useState, useEffect, useEffectEvent } from "react";
import { useAnalysis } from "../../app/useAnalysis";
import type { Labels } from "../../app/preferences";
import { Button } from "../../app/ui/Button";
import type { Workspace } from "../../app/workspace";
import { useStore } from "zustand";
import { parseItemKey } from "../../domain/cloze/identity";
import type { DrawSettings } from "../../domain/cloze/practice";
import type { HistoryEntry } from "../../domain/learning/history";
import {
  rankWeakness,
  type ItemIdentity,
  type Weakness,
} from "../../domain/learning/weakness";

import { AnalysisStatus } from "../practice/Analysis";
import { RuleEditor } from "../practice/RuleEditor";
import { percent } from "../practice/Rates";

function Evidence({
  item,
  t,
  archived,
  ignored,
  busy,
  toggle,
}: {
  item: Weakness;
  t: Labels;
  archived: boolean;
  ignored: boolean | null;
  busy: boolean;
  toggle: () => void;
}) {
  const action = ignored ? t.undoIgnore : t.ignoreItem;
  const { type } = parseItemKey(item.key);
  const typeLabel = type === "custom" ? t.customType : t[type];
  const outcomes = {
    recalled: t.recalledLabel,
    assisted: t.assistedLabel,
    forgotten: t.forgotten,
    selfAssessed: t.selfAssessed,
    unanswered: t.unanswered,
  };
  return (
    <li className="space-y-2 py-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-2">
          <strong className="text-base whitespace-pre-wrap wrap-anywhere">
            {item.answer}
          </strong>
          <span className="text-muted">{typeLabel}</span>
        </div>
        <span className="rounded-md bg-accent px-2 py-1 font-semibold text-primary">
          {t.levels[item.level]}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{t.reasons[item.reason]}</p>
        <div className="flex flex-wrap items-center gap-2">
          {archived && <span className="font-semibold">{t.archived}</span>}
          {ignored && <span className="font-semibold">{t.ignoredItem}</span>}
          {ignored !== null && (
            <Button
              size="sm"
              variant="outline"
              aria-label={action + " " + item.answer + " (" + typeLabel + ")"}
              aria-disabled={busy}
              onClick={toggle}
            >
              {action}
            </Button>
          )}
        </div>
      </div>
      {item.recent.length > 0 && (
        <p className="text-primary">
          {item.recent.map((outcome) => outcomes[outcome]).join(" → ")}
        </p>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1 tabular-nums text-muted">
        <span>
          {t.forgettingCount} {item.forgettingCount}
        </span>
        <span>
          {t.lifetimeRecall} {percent(item.lifetimeRecall)}
        </span>
        {item.lastPracticedAt !== null && (
          <>
            <span>
              {t.recentRecall} {percent(item.recentRecall)}
            </span>
            <span>
              {t.recentForgotten} {percent(item.recentForgetting)}
            </span>
            <span>
              {t.recentHints} {percent(item.recentHintUse)}
            </span>
            <span>
              {t.lastPractice}{" "}
              {new Date(item.lastPracticedAt).toLocaleDateString(
                document.documentElement.lang || undefined,
              )}
            </span>
          </>
        )}
      </div>
    </li>
  );
}

type Props = {
  id: string;
  workspace: Workspace;
  records: readonly HistoryEntry[];
  t: Labels;
};
export function WeaknessList({ id, workspace, records, t }: Props) {
  const archivedKeys = useStore(
    workspace.state,
    (s) => s.entries.find((entry) => entry.id === id)?.archivedKeys,
  );
  const archived = useMemo(() => new Set(archivedKeys), [archivedKeys]);
  const [keys, setKeys] = useState<string[] | null>();
  const [subscription, retrySubscription] = useState(0);
  useEffect(
    () => workspace.watchIgnored(id, setKeys, () => setKeys(null)),
    [workspace, id, subscription],
  );
  const busy = useStore(workspace.state, (s) => s.busy);
  const ignored = useMemo(() => new Set(keys), [keys]);
  const [ignoredOnly, setIgnoredOnly] = useState(false);
  const [seed] = useState(workspace.practiceSeed);
  const [limit, setLimit] = useState(10);
  const [candidates, setCandidates] = useState<ItemIdentity[]>();
  const [editing, setEditing] = useState(false);
  const [settings, setSettings] = useState<DrawSettings>();
  const analysis = useAnalysis({
    onCandidates: (items) => {
      setEditing(false);
      setCandidates(items);
    },
  });
  const ranked = useMemo(() => {
    if (!ignoredOnly) return rankWeakness(id, records, seed, candidates);
    const saved = Array.from(ignored, (key) => parseItemKey(key, id));
    return rankWeakness(id, records, seed, saved).filter((item) =>
      ignored.has(item.key),
    );
  }, [id, records, seed, candidates, ignored, ignoredOnly]);
  function includeNew() {
    void analysis.run(async () => {
      const current = settings ?? (await workspace.documentSettings(id));
      setSettings(current);
      return workspace.prepareDraw(await workspace.readDocument(id), current);
    });
  }
  const refreshMixed = useEffectEvent(() => {
    if (!ignoredOnly && candidates && settings?.clozeType === "mixed")
      includeNew();
  });
  useEffect(() => {
    refreshMixed();
  }, [keys, ignoredOnly]);
  return (
    <section
      aria-labelledby="weakness-levels"
      className="space-y-3 rounded-2xl border border-line bg-panel p-5 sm:p-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="weakness-levels" className="text-lg font-semibold">
          {t.weaknessLevels}
        </h3>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={ignoredOnly ? "default" : "outline"}
            aria-pressed={ignoredOnly}
            onClick={() => {
              analysis.cancel();
              setLimit(10);
              setIgnoredOnly(!ignoredOnly);
            }}
          >
            {t.ignoredItems} ({keys ? ignored.size : "…"})
          </Button>
          {!ignoredOnly && (
            <Button
              size="sm"
              variant="outline"
              disabled={
                analysis.status === "analyzing" || analysis.status === "saving"
              }
              onClick={
                candidates
                  ? () => {
                      setCandidates(undefined);
                      setLimit(10);
                    }
                  : includeNew
              }
            >
              {candidates ? t.removeNew : t.includeNew}
            </Button>
          )}
        </div>
      </div>
      {keys === null && (
        <div role="alert">
          {t.storageError}{" "}
          <Button size="sm" onClick={() => retrySubscription((n) => n + 1)}>
            {t.retryStorage}
          </Button>
        </div>
      )}
      <p className="text-sm text-muted">{t.ignoreEffect}</p>
      <p className="text-sm text-muted">
        {t.weaknessBasis} {t.weaknessRank}
      </p>
      {!ignoredOnly && (analysis.issue || editing) && settings && (
        <RuleEditor
          rules={settings.rules}
          t={t}
          analysis={analysis}
          retry={includeNew}
          onDraft={() => setEditing(true)}
          onChange={(rules) => {
            setEditing(true);
            analysis.cancel();
            setSettings({ ...settings, rules });
          }}
        />
      )}
      <AnalysisStatus
        t={t}
        analysis={analysis}
        clozeType={settings?.clozeType ?? "word"}
        retry={includeNew}
      />
      {ignoredOnly && !keys ? (
        <p aria-busy />
      ) : ranked.length === 0 ? (
        <p className="text-muted">{ignoredOnly ? t.noIgnored : t.noHistory}</p>
      ) : (
        <ol className="divide-y divide-line border-t border-line">
          {ranked.slice(0, limit).map((item) => (
            <Evidence
              key={item.key}
              archived={archived.has(item.key)}
              item={item}
              t={t}
              ignored={keys ? ignored.has(item.key) : null}
              busy={busy || !keys}
              toggle={() => {
                if (!busy && keys)
                  void workspace.setIgnored(
                    id,
                    item.key,
                    !ignored.has(item.key),
                  );
              }}
            />
          ))}
        </ol>
      )}
      {ranked.length > limit && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setLimit(limit + 10)}
        >
          {t.moreItems}
        </Button>
      )}
    </section>
  );
}
