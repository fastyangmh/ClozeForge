import { useStore } from "zustand";
import { RuleEditor } from "./RuleEditor";
import type { DrawSettings } from "../../domain/cloze/practice";
import { useEffect, useState } from "react";
import type { Workspace } from "../../app/workspace";
import type { Labels } from "../../app/preferences";
import { Button } from "../../app/ui/Button";
import type { PracticeSession } from "../../domain/cloze/practice";
import { AnalysisStatus, useDrawAction, type PendingDraw } from "./Analysis";

export function Review({
  id,
  workspace,
  pendingRef,
  onStart,
  t,
}: {
  id: string;
  workspace: Workspace;
  pendingRef?: PendingDraw;
  onStart: (plan: PracticeSession) => void;
  t: Labels;
}) {
  const [only, setOnly] = useState(false);
  const [settings, setSettings] = useState<DrawSettings>();
  const [editing, setEditing] = useState(false);
  const { analysis, start, retry, onRandom } = useDrawAction(
    onStart,
    workspace.prepareDraw,
    async (signal) => {
      const current =
        editing && settings ? settings : await workspace.documentSettings(id);
      signal.throwIfAborted();
      setSettings(current);
      return {
        document: await workspace.readDocument(id),
        settings: { ...current, mode: "weakness", weakOnly: only },
      };
    },
    pendingRef,
  );
  const busy = useStore(workspace.state, (state) => state.busy);
  const { cancel } = analysis;
  useEffect(
    () =>
      workspace.state.subscribe((state, previous) => {
        if (state.busy && !previous.busy) cancel();
      }),
    [workspace, cancel],
  );
  return (
    <section
      aria-label={t.reviewTitle}
      className="space-y-3 rounded-2xl border border-line bg-panel p-5 sm:p-7"
    >
      <h3 className="text-lg font-semibold">{t.reviewTitle}</h3>
      <p className="text-sm text-muted">{only ? t.onlyHelp : t.reviewHelp}</p>
      <label className="flex min-h-9 items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={only}
          onChange={(e) => {
            analysis.cancel();
            setOnly(e.target.checked);
          }}
        />
        {t.weakOnly}
      </label>
      <Button
        disabled={
          busy ||
          analysis.status === "analyzing" ||
          analysis.status === "saving"
        }
        onClick={start}
      >
        {t.startReview}
      </Button>
      {(analysis.issue || editing) && settings && (
        <RuleEditor
          t={t}
          rules={settings.rules}
          analysis={analysis}
          onDraft={() => setEditing(true)}
          onChange={(rules) => {
            analysis.cancel();
            setEditing(true);
            setSettings({ ...settings, rules });
          }}
          retry={retry}
        />
      )}
      <AnalysisStatus
        t={t}
        clozeType={settings?.clozeType ?? "word"}
        analysis={analysis}
        retry={retry}
        onRandom={onRandom}
      />
    </section>
  );
}
