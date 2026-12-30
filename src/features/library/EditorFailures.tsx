import { useStore } from "zustand";
import type { Labels } from "../../app/preferences";
import type { Workspace } from "../../app/workspace";
import { Button } from "../../app/ui/Button";
import { downloadMarkdown } from "../../infrastructure/files";

export function EditorFailures({
  workspace,
  t,
}: {
  workspace: Workspace;
  t: Labels;
}) {
  const failures = useStore(workspace.editors.failures);
  const entries = useStore(workspace.state, (s) => s.entries);
  return Array.from(failures, ([id, editor]) => {
    const name = entries.find((entry) => entry.id === id)?.name ?? "note";
    return (
      <div
        role="alert"
        key={id}
        className="my-4 space-y-2 rounded-lg border border-line bg-panel p-4 wrap-anywhere"
      >
        <a
          className="font-semibold text-primary underline"
          href={"#/document/" + id}
        >
          {name}
        </a>
        <p>{t.editFailed}</p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() =>
              editor.state.getState().status === "failed"
                ? editor.flush()
                : editor.retry()
            }
          >
            {t.retryStorage}
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              if (window.confirm(t.markdownWarning))
                downloadMarkdown(editor.state.getState().source, name);
            }}
          >
            {t.exportDraft}
          </Button>
        </div>
      </div>
    );
  });
}
