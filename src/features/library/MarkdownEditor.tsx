import { privateInput } from "../../app/ui/privateInput";
import { RevisionAction } from "./RevisionAction";
import type { ProposedRevision } from "../../domain/document/document";
import { useEffect, useState, useMemo } from "react";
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
  return <Source workspace={workspace} editor={editor} name={name} t={t} />;
}

function Source({
  workspace,
  editor,
  name,
  t,
}: {
  workspace: Workspace;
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
  const fromInput = useMemo(() => lineEndings(base.source), [base.source]);
  useEffect(
    () =>
      workspace.watchRevision(base.documentId, editor.checkRevision, () =>
        workspace.state.setState({ failed: true }),
      ),
    [workspace, editor, base],
  );
  const saving = status === "saving";
  const stale = status === "stale";
  async function save(preview?: ProposedRevision) {
    await editor.save(preview);
    if (editor.state.getState().status === "saved") setEditing(false);
  }
  function download(text: string) {
    if (window.confirm(t.markdownWarning)) downloadMarkdown(text, name);
  }
  return (
    <section className="rounded-2xl border border-line bg-panel">
      <div className="flex items-center flex-wrap gap-2 px-4 py-3 border-b border-line">
        <span className="mr-auto text-sm font-semibold">
          {t.revision} {base.revision}
        </span>
        {!editing && !stale && (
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
            {...privateInput}
            autoCapitalize="off"
            autoFocus
            aria-label={t.documentSource}
            className="block min-h-72 resize-y w-full p-5 font-mono text-base leading-7 focus-visible:-outline-offset-3"
            readOnly={saving || stale}
            value={source}
            onChange={(event) => editor.change(fromInput(event.target.value))}
          />
          {!stale && (
            <div className="border-t border-line p-4 space-y-3">
              <p className="text-sm text-muted">{t.draftHelp}</p>
              {source !== base.source &&
                status !== "failed" &&
                status !== "saveFailed" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => download(source)}
                  >
                    {t.exportDraft}
                  </Button>
                )}
              <div className="flex flex-wrap items-center gap-2">
                <span role="status" className="mr-auto text-sm text-primary">
                  {status === "draft"
                    ? t.draftSaved
                    : status === "pending"
                      ? t.pendingDraft
                      : saving
                        ? t.savingDocument
                        : status === "saved"
                          ? t.savedNote
                          : null}
                </span>
                {base.source === source ? (
                  <Button disabled={saving} onClick={() => save()}>
                    {t.saveChanges}
                  </Button>
                ) : (
                  <RevisionAction
                    workspace={workspace}
                    id={base.documentId}
                    source={source}
                    versionId={base.id}
                    t={t}
                    label={t.saveChanges}
                    disabled={saving}
                    confirm={save}
                  />
                )}
              </div>
            </div>
          )}
        </>
      ) : (
        <DocumentSource text={base.source} t={t} />
      )}
    </section>
  );
}

// A textarea exposes LF for every line ending. Preserve untouched lines on each
// side of a change and the original separators for edits within existing lines.
function lineEndings(source: string) {
  if (!source.includes("\r")) return (input: string) => input;
  const endings = source.match(/\r\n?|\n/g)!;
  const normalized = source.replace(/\r\n?/g, "\n");
  const original = normalized.split("\n");
  return (input: string) => {
    if (input === normalized) return source;
    const lines = input.split("\n");
    const shift = lines.length - original.length;
    let tail = lines.length;
    if (shift)
      while (tail > 0 && lines[tail - 1] === original[tail - 1 - shift]) tail--;
    return lines
      .map((line, i) => {
        if (i === lines.length - 1) return line;
        const index = i >= tail ? i - shift : i;
        const separator =
          shift > 0 && i >= tail - shift && i < tail
            ? endings[0]
            : endings[index];
        return line + (separator ?? endings[0]);
      })
      .join("");
  };
}

export function DocumentSource({ text, t }: { text: string; t: Labels }) {
  return (
    <pre
      tabIndex={0}
      role="region"
      aria-label={t.documentSource}
      className="max-h-96 overflow-auto p-5 whitespace-pre-wrap wrap-anywhere"
    >
      {text}
    </pre>
  );
}
