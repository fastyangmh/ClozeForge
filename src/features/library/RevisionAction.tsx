import { RuleFailure } from "../../infrastructure/analysis";
import { useEffect, useRef, useState } from "react";
import type { Workspace } from "../../app/workspace";
import type { Labels } from "../../app/preferences";
import { Button } from "../../app/ui/Button";
import {
  matchesRevision,
  type ProposedRevision,
} from "../../domain/document/document";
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
  const [issue, setIssue] = useState<RuleFailure>();
  const [omitted, setOmitted] = useState<number[]>([]);
  const [result, setResult] = useState<ProposedRevision>();
  const [status, setStatus] = useState<"busy" | "error" | "idle">("idle");
  useEffect(
    () => () => {
      task.current?.abort();
    },
    [id, source, versionId],
  );
  const current = matchesRevision(
    result,
    { id: versionId, documentId: id },
    source,
  )
    ? result
    : undefined;
  async function preview(skip: number[] = []) {
    setIssue(undefined);
    setOmitted(skip);
    task.current?.abort();
    const controller = new AbortController();
    task.current = controller;
    setStatus("busy");
    try {
      const changes = await workspace.previewRevision(
        id,
        source,
        controller.signal,
        skip,
      );
      if (controller.signal.aborted) return;
      if (changes.versionId !== versionId) throw new Error("Changed document");
      setResult(changes);
      setStatus("idle");
    } catch (error) {
      if (!controller.signal.aborted && error instanceof RuleFailure)
        setIssue(error);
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
        {omitted.length > 0 && (
          <p>
            {t.omittedRules} {omitted.map((index) => index + 1).join(", ")}
          </p>
        )}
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
      {status === "error" &&
        (issue ? (
          <div role="alert" className="grid gap-2">
            {issue.kind === "timeout"
              ? t.ruleTimeout(issue.index + 1)
              : issue.kind === "syntax"
                ? t.badRule(issue.index + 1)
                : t.ruleFailed(issue.index + 1)}
            <p>{t.previewOnly}</p>
            <Button
              variant="outline"
              onClick={() => preview([...omitted, issue.index])}
            >
              {t.disableRule} {issue.index + 1}
            </Button>
          </div>
        ) : (
          <p role="alert">{t.revisionError}</p>
        ))}
      <Button disabled={disabled} onClick={() => preview()}>
        {t.previewChanges}
      </Button>
    </>
  );
}
