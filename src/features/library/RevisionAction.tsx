import { useEffect, useRef, useState } from "react";
import type { Workspace } from "../../app/workspace";
import type { Labels } from "../../app/preferences";
import { Button } from "../../app/ui/Button";
import type { ProposedRevision } from "../../domain/document/document";
import { AnalysisProgress } from "../practice/Analysis";

type Props = {
  workspace: Workspace;
  id: string;
  source: string;
  versionId: string;
  t: Labels;
  disabled: boolean;
  label: string;
  confirm: (preview: ProposedRevision) => void;
};

export function RevisionAction({
  workspace,
  id,
  source,
  versionId,
  t,
  disabled,
  label,
  confirm,
}: Props) {
  const task = useRef<AbortController | null>(null);
  const [result, setResult] = useState<ProposedRevision>();
  const [status, setStatus] = useState<"busy" | "error" | "idle">("idle");
  useEffect(
    () => () => {
      task.current?.abort();
    },
    [id, source, versionId],
  );
  const current =
    result?.versionId === versionId &&
    result.documentId === id &&
    result.source === source
      ? result
      : undefined;
  async function preview() {
    task.current?.abort();
    const controller = new AbortController();
    task.current = controller;
    setStatus("busy");
    try {
      const changes = await workspace.previewRevision(
        id,
        source,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (changes.versionId !== versionId) throw new Error("Changed document");
      setResult(changes);
      setStatus("idle");
    } catch {
      if (task.current === controller)
        setStatus(controller.signal.aborted ? "idle" : "error");
    }
  }
  if (current)
    return (
      <section
        role="region"
        aria-label={t.revisionPreview}
        className="grid w-full gap-3 rounded-lg bg-background p-4 text-sm"
      >
        <h4 className="font-semibold">{t.revisionPreview}</h4>
        <div
          className="flex flex-wrap gap-x-5 gap-y-2 font-medium tabular-nums"
          aria-live="polite"
        >
          {(["retained", "added", "removed", "uncertain"] as const).map(
            (key) => (
              <span key={key}>
                {t.changes[key]} {current[key]}
              </span>
            ),
          )}
        </div>
        <p className="text-muted">{t.changeHelp}</p>
        <Button
          className="justify-self-start"
          disabled={disabled}
          onClick={() => confirm(current)}
        >
          {label}
        </Button>
      </section>
    );
  if (status === "busy")
    return <AnalysisProgress t={t} cancel={() => task.current?.abort()} />;
  return (
    <>
      {status === "error" && <p role="alert">{t.revisionError}</p>}
      <Button disabled={disabled} onClick={preview}>
        {t.previewChanges}
      </Button>
    </>
  );
}
