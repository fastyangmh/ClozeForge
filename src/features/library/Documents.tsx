import { FileText, Pencil, Search, Star, Trash2 } from "lucide-react";
import { memo, useState } from "react";
import { useStore } from "zustand";
import type { Workspace } from "../../app/workspace";
import type { Labels } from "../../app/preferences";
import { Button } from "../../app/ui/Button";
import {
  describeDocument,
  type DocumentSummary,
} from "../../domain/document/library";

type Props = {
  workspace: Workspace;
  t: Labels;
  onOpen: (id: string) => void;
  busy: boolean;
};

function Row({
  workspace,
  t,
  onOpen,
  entry,
  label,
  busy,
}: Props & { entry: DocumentSummary; label: string }) {
  const [renaming, setRenaming] = useState(false);
  const [value, setValue] = useState(entry.name);
  if (renaming)
    return (
      <form
        className="flex flex-wrap items-center gap-2 p-3"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!value.trim()) return;
          if (await workspace.rename(entry.id, value)) setRenaming(false);
        }}
      >
        <input
          autoComplete="off"
          spellCheck={false}
          autoCorrect="off"
          aria-label={t.documentName}
          autoFocus
          className="min-h-11 min-w-0 flex-1 basis-44 rounded-md border border-line bg-background px-3"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <Button type="submit" disabled={busy || !value.trim()}>
          {t.saveName}
        </Button>
        <Button variant="ghost" onClick={() => setRenaming(false)}>
          {t.cancel}
        </Button>
      </form>
    );
  return (
    <div className="flex items-center gap-1 px-2 py-1.5">
      <button
        type="button"
        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2 text-left hover:bg-accent"
        aria-label={t.openSaved + " " + label}
        disabled={busy}
        onClick={() => onOpen(entry.id)}
      >
        <FileText aria-hidden className="size-5 shrink-0 text-primary" />
        <span className="min-w-0 wrap-anywhere">
          <span className="block font-medium">{label}</span>
          <span className="block text-xs text-muted">
            {entry.sourceLength} {t.characters} ·{" "}
            {new Date(entry.openedAt).toLocaleString(
              document.documentElement.lang || undefined,
              { dateStyle: "short", timeStyle: "short" },
            )}
          </span>
        </span>
      </button>
      <Button
        size="icon"
        variant="ghost"
        aria-label={t.rename + " " + label}
        disabled={busy}
        onClick={() => {
          setValue(entry.name);
          setRenaming(true);
        }}
      >
        <Pencil aria-hidden />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        aria-pressed={entry.favorite}
        aria-label={(entry.favorite ? t.unfavorite : t.favorite) + " " + label}
        disabled={busy}
        onClick={() => workspace.favorite(entry)}
      >
        <Star
          aria-hidden
          className={entry.favorite ? "fill-primary text-primary" : ""}
        />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        aria-label={t.moveToTrash + " " + label}
        disabled={busy}
        onClick={() => workspace.remove({ kind: "trash", id: entry.id }, t)}
      >
        <Trash2 aria-hidden />
      </Button>
    </div>
  );
}

export const Documents = memo(function Documents(props: Props) {
  const { t, workspace } = props;
  const entries = useStore(workspace.state, (s) => s.entries);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("recents");
  const [favorites, setFavorites] = useState(false);
  const byName = new Map<string, number>();
  for (const { name } of entries) byName.set(name, (byName.get(name) ?? 0) + 1);
  const filtered = entries.filter(
    (entry) =>
      (!favorites || entry.favorite) &&
      entry.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  if (sort === "byName")
    filtered.sort((a, b) =>
      a.name.localeCompare(b.name, document.documentElement.lang),
    );
  return (
    <section className="mt-4 space-y-3" aria-labelledby="library-documents">
      <h3 id="library-documents" className="text-lg font-semibold">
        {favorites ? t.favorites : sort === "byName" ? t.library : t.recents}
      </h3>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-h-11 min-w-0 flex-1 basis-full items-center sm:basis-40 gap-2 rounded-lg border border-line bg-panel px-3">
          <Search aria-hidden className="size-4 text-muted" />
          <input
            autoComplete="off"
            spellCheck={false}
            autoCorrect="off"
            className="w-full min-w-0 py-2"
            type="search"
            aria-label={t.search}
            placeholder={t.search}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <select
          className="min-h-11 flex-1 sm:flex-none rounded-lg border border-line bg-panel px-2 text-sm"
          aria-label={t.sort}
          value={sort}
          onChange={(event) => setSort(event.target.value)}
        >
          <option value="recents">{t.recents}</option>
          <option value="byName">{t.byName}</option>
        </select>
        <Button
          variant={favorites ? "default" : "outline"}
          aria-pressed={favorites}
          onClick={() => setFavorites(!favorites)}
        >
          <Star aria-hidden />
          {t.favorites}
        </Button>
      </div>
      {filtered.length ? (
        <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-2xl border border-line bg-panel">
          {filtered.map((entry) => (
            <li key={entry.id}>
              <Row
                {...props}
                entry={entry}
                label={
                  byName.get(entry.name) === 1
                    ? entry.name
                    : describeDocument(entry)
                }
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">{t.noMatches}</p>
      )}
    </section>
  );
});
