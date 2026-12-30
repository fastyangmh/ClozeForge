import { practiceSeed } from "../../infrastructure/random";
import { FilterOptions } from "./FilterOptions";
import type { Workspace } from "../../app/workspace";
import { Documents } from "./Documents";
import {
  startPractice,
  type PracticeSession,
} from "../../domain/cloze/practice";
import { useStore } from "zustand";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { ArrowRight, FileText, LockKeyhole, Upload } from "lucide-react";
import { Button, buttonVariants } from "../../app/ui/Button";
import { MarkdownSelection } from "./MarkdownSelection";
import { usePreferences, type Labels } from "../../app/preferences";

export function Library({
  workspace,
  t,
  onStart,
}: {
  workspace: Workspace;
  t: Labels;
  onStart: (session: PracticeSession) => void;
}) {
  const {
    eligibility,
    setEligibility,
    stopWords,
    setStopWords,
    grading,
    setGrading,
  } = usePreferences();
  const {
    note,
    current,
    entries,
    busy: writing,
    preferences,
  } = useStore(workspace.state);
  const fileName = useRef("");
  const editor = useRef<HTMLTextAreaElement>(null);
  const [reader] = useState(() => new FileReader());
  const fileInput = useRef<HTMLInputElement>(null);
  const [noWords, setNoWords] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reading, setReading] = useState(false);
  const busy = reading || writing;

  const onLoad = useEffectEvent(() => {
    void workspace.save(t, {
      name: fileName.current,
      source: String(reader.result),
    });
  });
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    reader.addEventListener("load", () => onLoad(), options);
    reader.addEventListener("error", () => setFailed(true), options);
    reader.addEventListener("loadend", () => setReading(false), options);
    return () => {
      controller.abort();
      reader.abort();
    };
  }, [reader]);

  const replaceDraft = useCallback(() => {
    const { current, note } = workspace.state.getState();
    return !!current || !note || window.confirm(t.replace);
  }, [workspace, t]);

  const open = useCallback(
    async (id: string) => {
      if (!replaceDraft()) return;
      setNoWords(false);
      setFailed(false);
      if (await workspace.open(id)) editor.current?.focus();
    },
    [replaceDraft, workspace],
  );

  async function start() {
    const seed = practiceSeed();
    const document = await workspace.save(t);
    if (!document || !editor.current) return;
    const session = startPractice(document, seed, {
      eligibility,
      stopWords,
      grading,
    });
    if (!session) {
      setNoWords(true);
      return;
    }
    onStart(session);
  }

  function importNote(file: File) {
    if (!/\.md$/i.test(file.name)) {
      setFailed(true);
      return;
    }
    if (!replaceDraft()) return;
    setNoWords(false);
    setFailed(false);
    fileName.current = file.name;
    setReading(true);
    reader.readAsText(file);
  }

  return (
    <>
      {entries.length ? (
        <Documents workspace={workspace} onOpen={open} t={t} busy={busy} />
      ) : (
        <div className="relative">
          <p className="text-muted lg:pr-52">{t.intro}</p>
          <img
            className="absolute right-0 bottom-[-12px] hidden w-48 lg:block"
            src="./books.svg"
            alt=""
          />
        </div>
      )}
      <section className="mt-8 rounded-2xl border border-line bg-panel shadow-[0_4px_18px_-8px_#1a47341a]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-6">
          <label
            className="flex items-center gap-2 text-sm font-semibold"
            htmlFor="markdown"
          >
            <FileText size={18} className="text-primary" aria-hidden />
            {t.markdown}
          </label>
          <input
            hidden
            type="file"
            aria-label={t.file}
            ref={fileInput}
            accept=".md"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) importNote(file);
            }}
          />
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => fileInput.current?.click()}
          >
            <Upload aria-hidden />
            {t.importFile}
          </Button>
        </div>
        {failed && (
          <p className="mx-6 mt-3 font-medium" role="alert">
            {t.fileError}
          </p>
        )}
        <textarea
          className="block min-h-60 w-full resize-y p-4 font-mono text-base leading-7 placeholder:text-muted focus-visible:-outline-offset-3 sm:min-h-72 sm:p-6"
          ref={editor}
          id="markdown"
          readOnly={busy}
          placeholder={t.placeholder}
          value={note}
          onChange={(event) => {
            setNoWords(false);
            workspace.edit(event.target.value);
          }}
        />
        <MarkdownSelection
          value={eligibility}
          t={t}
          onChange={(next) => {
            setEligibility(next);
            setNoWords(false);
          }}
        />
        <details className="border-t border-line px-5 text-sm">
          <summary className="cursor-pointer py-3 font-medium text-primary">
            {t.filters}
          </summary>
          <div className="grid pb-5 sm:grid-cols-2">
            <FilterOptions
              keys={["english", "chinese"]}
              value={stopWords}
              t={t}
              onChange={(next) => {
                setStopWords(next);
                setNoWords(false);
              }}
            />
          </div>
        </details>
        <details className="border-t border-line px-5 text-sm">
          <summary className="cursor-pointer py-3 font-medium text-primary">
            {t.matching}
          </summary>
          <FilterOptions
            keys={["strict"]}
            value={grading}
            onChange={setGrading}
            t={t}
          />
          {grading.strict && <p className="text-muted">{t.exact}</p>}
          <fieldset
            disabled={grading.strict}
            className="mt-4 grid pb-5 disabled:text-muted sm:grid-cols-2"
          >
            <legend className="mb-1 font-medium">{t.normalized}</legend>
            <FilterOptions
              keys={[
                "ignoreCase",
                "trim",
                "collapseWhitespace",
                "foldWidth",
                "terminalPunctuation",
              ]}
              value={grading}
              onChange={setGrading}
              t={t}
            />
          </fieldset>
        </details>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-4 sm:px-6">
          <span className="text-xs text-muted">
            {note.length} {t.characters}
          </span>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {current && (
              <span className="text-sm text-primary">{t.savedNote}</span>
            )}
            {!current && note.trim() && (
              <Button
                disabled={busy}
                variant="outline"
                onClick={() => workspace.save(t)}
              >
                {t.saveNote}
              </Button>
            )}
            {note.trim() && !busy && (
              <a
                className={buttonVariants({ variant: "ghost" })}
                href={current ? "#/document/" + current.id : "#/document"}
              >
                {t.open}
              </a>
            )}
            <Button disabled={!note.trim() || busy} onClick={start}>
              {t.start}
              <ArrowRight aria-hidden />
            </Button>
          </div>
        </div>
        {!current && note.trim() && (
          <p className="px-6 pb-4 text-sm text-muted">{t.unsaved}</p>
        )}
        {noWords && (
          <p className="px-6 pb-4 text-sm" role="alert">
            {t.noWords}
          </p>
        )}
      </section>
      {preferences === "saved" && (
        <p className="mt-4 text-center text-sm text-primary">
          {t.savedPreferences}
        </p>
      )}
      <p className="mt-5 flex items-center justify-center gap-2 text-sm text-muted">
        <LockKeyhole size={15} aria-hidden />
        {t.privacy}
      </p>
    </>
  );
}
