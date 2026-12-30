import { RevisionAction } from "./RevisionAction";
import { useState } from "react";
import type { Labels } from "../../app/preferences";
import { Button } from "../../app/ui/Button";
import type { ImportProposal, Workspace } from "../../app/workspace";
import {
  describeDocument,
  type DocumentSummary,
} from "../../domain/document/library";

export function ImportOptions({
  workspace,
  t,
  proposal,
  entries,
  busy,
}: {
  workspace: Workspace;
  t: Labels;
  proposal: ImportProposal;
  entries: DocumentSummary[];
  busy: boolean;
}) {
  const { kind, file, sameContent } = proposal;
  const matches = entries.filter((entry) => entry.name === file.name.trim());
  const [id, select] = useState(matches.length === 1 ? matches[0]!.id : "");
  const target = entries.find((entry) => entry.id === id);
  const identical = new Set(sameContent);
  return (
    <section
      aria-label={t.importFile}
      className="space-y-3 p-5 border-b border-line bg-accent text-sm wrap-anywhere"
    >
      <h3 className="font-semibold text-base">
        {file.name} · {file.source.length} {t.characters}
      </h3>
      {(kind === "name" || kind === "both") && <p>{t.updateSuggestion}</p>}
      {(kind === "source" || kind === "both") && <p>{t.duplicateWarning}</p>}
      <label className="grid gap-2 font-medium">
        {t.importAs}
        <select
          aria-label={t.importAs}
          autoFocus
          className="w-full min-w-0 rounded-lg border border-line bg-panel p-2 min-h-11"
          disabled={busy}
          value={id}
          onChange={(event) => select(event.target.value)}
        >
          <option value="">{t.newCopy}</option>
          {entries.map((entry) => (
            <option value={entry.id} key={entry.id}>
              {identical.has(entry.id) ? t.sameContent + " · " : ""}
              {describeDocument(entry)}
            </option>
          ))}
        </select>
      </label>
      {target && (
        <div className="space-y-1">
          <p className="font-semibold">{describeDocument(target)}</p>
          <p>{t.updateWarning}</p>
        </div>
      )}
      <div className="flex gap-2 flex-wrap">
        {target ? (
          <RevisionAction
            workspace={workspace}
            id={target.id}
            source={file.source}
            versionId={target.versionId}
            t={t}
            disabled={busy}
            label={t.updateDocument}
            confirm={(preview) => workspace.confirmImport(target, preview)}
          />
        ) : (
          <Button disabled={busy} onClick={() => workspace.confirmImport()}>
            {t.createCopy}
          </Button>
        )}
        <Button
          disabled={busy}
          variant="outline"
          onClick={workspace.cancelImport}
        >
          {t.cancel}
        </Button>
      </div>
    </section>
  );
}
