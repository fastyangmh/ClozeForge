import { RuleEditor } from "./RuleEditor";
import type { DrawSettings } from "../../domain/cloze/practice";
import { useState } from "react";
import type { Workspace } from "../../app/workspace";
import type { Labels } from "../../app/preferences";
import { Button } from "../../app/ui/Button";
import { useAnalysis } from "../../app/useAnalysis";
import type { PracticeSession } from "../../domain/cloze/practice";
import { AnalysisStatus } from "./Analysis";

export function Review({
  id,
  workspace,
  onStart,
  t,
}: {
  id: string;
  workspace: Workspace;
  onStart: (plan: PracticeSession) => void;
  t: Labels;
}) {
  const [only, setOnly] = useState(false);
  const analysis = useAnalysis(onStart);
  const [settings, setSettings] = useState<DrawSettings>();
  const [editing, setEditing] = useState(false);
  const [randomDraw, setRandomDraw] = useState(false);
  function start(random = false) {
    setRandomDraw(random);
    void analysis.run(async (signal) => {
      const current =
        editing && settings ? settings : await workspace.documentSettings(id);
      signal.throwIfAborted();
      setSettings(current);
      return workspace.prepareDraw(await workspace.readDocument(id), {
        ...current,
        mode: random ? "random" : "weakness",
        weakOnly: !random && only,
      });
    });
  }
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
          analysis.status === "analyzing" || analysis.status === "saving"
        }
        onClick={() => start()}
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
          retry={() => start(randomDraw)}
        />
      )}
      <AnalysisStatus
        t={t}
        clozeType={settings?.clozeType ?? "word"}
        analysis={analysis}
        retry={() => start(randomDraw)}
        onRandom={() => start(true)}
      />
    </section>
  );
}
