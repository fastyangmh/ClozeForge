import { memo } from "react";
import { Trash2 } from "lucide-react";
import { useStore } from "zustand";
import { Button } from "../../app/ui/Button";
import type { Workspace } from "../../app/workspace";
import type { Labels } from "../../app/preferences";
import { describeDocument } from "../../domain/document/library";

export const Trash = memo(function Trash({
  workspace,
  t,
  busy,
}: {
  workspace: Workspace;
  t: Labels;
  busy: boolean;
}) {
  const trash = useStore(workspace.state, (state) => state.trash);
  if (!trash.length) return null;
  const names = new Set(trash.map((entry) => entry.name));
  return (
    <details className="mt-5 rounded-xl border border-line bg-panel px-4 text-sm">
      <summary className="cursor-pointer py-3 font-semibold text-primary">
        <Trash2 className="mr-2 inline size-4" aria-hidden />
        {t.trash} ({trash.length})
      </summary>
      <p className="mt-2 mb-3 text-muted">{t.trashHelp}</p>
      <ul className="divide-y divide-line">
        {trash.map((entry) => {
          const label =
            names.size === trash.length ? entry.name : describeDocument(entry);
          return (
            <li
              className="flex flex-wrap gap-2 items-center py-3"
              key={entry.id}
            >
              <strong className="mr-auto wrap-anywhere">{label}</strong>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  aria-label={t.restoreDocument + " " + label}
                  onClick={() => workspace.restoreDocument(entry.id)}
                >
                  {t.restoreDocument}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  aria-label={t.deleteForever + " " + label}
                  onClick={() =>
                    workspace.remove({ kind: "purge", id: entry.id }, t)
                  }
                >
                  {t.deleteForever}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="border-t border-line py-3">
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => workspace.remove({ kind: "empty" }, t)}
        >
          {t.emptyTrash}
        </Button>
      </div>
    </details>
  );
});
