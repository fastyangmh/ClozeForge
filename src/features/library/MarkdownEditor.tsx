import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { Download, Pencil } from "lucide-react";
import type { Workspace } from "../../app/workspace";
import type { Labels } from "../../app/preferences";
import { Button } from "../../app/ui/Button";
import { downloadMarkdown } from "../../infrastructure/files";
import type { Editor } from "./editor";

type Props = { id: string; name: string; workspace: Workspace; t: Labels };
export function MarkdownEditor({ workspace, id, name, t }: Props) {
  const [editor, setEditor] = useState<Editor | null>();
  useEffect(() => {
    let active = true;
    void workspace.editors.open(id).then(
      (result) => {
        if (active) setEditor(result);
      },
      () => {
        if (active) setEditor(null);
      },
    );
    return () => {
      active = false;
    };
  }, [workspace, id]);
  if (editor === undefined) return <p aria-busy />;
  if (!editor) return <p role="alert">{t.storageError}</p>;
  return <Source editor={editor} name={name} t={t} />;
}

function Source({
  editor,
  name,
  t,
}: {
  editor: Editor;
  name: string;
  t: Labels;
}) {
  const { status, source, base } = useStore(editor.state);
  const [editing, setEditing] = useState(status !== "saved");
  useEffect(() => {
    const flush = () => {
      void editor.flush();
    };
    const hide = () => {
      if (document.hidden) flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hide);
      flush();
    };
  }, [editor]);
  const failed = status === "failed" || status === "saveFailed";
  const saving = status === "saving";
  function download(text: string) {
    if (window.confirm(t.markdownWarning)) downloadMarkdown(text, name);
  }
  return (
    <section className="rounded-2xl border border-line bg-panel">
      <div className="flex items-center flex-wrap gap-2 px-4 py-3 border-b border-line">
        <span className="mr-auto text-sm font-semibold">
          {t.revision} {base.revision}
        </span>
        {!editing && (
          <Button onClick={() => setEditing(true)} variant="outline" size="sm">
            <Pencil aria-hidden />
            {t.editMarkdown}
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={() => download(base.source)}>
          <Download aria-hidden />
          {t.exportMarkdown}
        </Button>
      </div>
      {editing ? (
        <>
          <textarea
            autoFocus
            aria-label={t.documentSource}
            className="block min-h-72 resize-y w-full p-5 font-mono text-base leading-7 focus-visible:-outline-offset-3"
            readOnly={saving}
            value={source}
            onChange={(event) => {
              const input = event.target.value;
              // The browser exposes LF even for a CRLF file. Undo must recover the exact original.
              const original = base.source;
              editor.change(
                input === original.replace(/\r\n?/g, "\n")
                  ? original
                  : input.replaceAll(
                      "\n",
                      original.match(/\r\n?|\n/)?.[0] ?? "\n",
                    ),
              );
            }}
          />
          <div className="border-t border-line p-4 space-y-3">
            <p className="text-sm text-muted">{t.draftHelp}</p>
            {failed && <p role="alert">{t.editFailed}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <span role="status" className="mr-auto text-sm text-primary">
                {status === "draft"
                  ? t.draftSaved
                  : status === "pending" || saving
                    ? t.saving
                    : status === "saved"
                      ? t.savedNote
                      : null}
              </span>
              {failed && (
                <Button variant="outline" onClick={() => download(source)}>
                  {t.exportDraft}
                </Button>
              )}
              {status === "failed" && (
                <Button variant="outline" onClick={editor.flush}>
                  {t.retryStorage}
                </Button>
              )}
              <Button
                disabled={saving}
                onClick={async () => {
                  await editor.save();
                  if (editor.state.getState().status === "saved")
                    setEditing(false);
                }}
              >
                {t.saveChanges}
              </Button>
            </div>
          </div>
        </>
      ) : (
        <pre className="max-h-96 overflow-auto p-5 whitespace-pre-wrap wrap-anywhere">
          {base.source}
        </pre>
      )}
    </section>
  );
}
