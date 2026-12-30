import { Trash } from "./Trash";
import { decodeMarkdown } from "../../infrastructure/files";
import { ImportOptions } from "./ImportOptions";
import { DrawPreview } from "./DrawPreview";
import { AmountOptions } from "./AmountOptions";
import { RuleEditor, type RuleEditorHandle } from "../practice/RuleEditor";
import { ClozeOptions } from "./ClozeOptions";
import {
  hasExtraction,
  selectsTypeWithoutExtraction,
} from "../../domain/cloze/selection";
import { useAnalysis } from "../../app/useAnalysis";
import { FilterOptions } from "./FilterOptions";
import type { Workspace } from "../../app/workspace";
import { Documents } from "./Documents";
import type { PracticeSession } from "../../domain/cloze/practice";
import { AnalysisStatus } from "../practice/Analysis";
import { useStore } from "zustand";
import {
  useCallback,
  useEffect,
  useMemo,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { ArrowRight, FileText, LockKeyhole, Upload } from "lucide-react";
import { Button, buttonVariants } from "../../app/ui/Button";
import { MarkdownSelection } from "./MarkdownSelection";
import { usePreferences, type Labels } from "../../app/preferences";

// Chromium lays out every newline in a textarea as a separate break. For very
// long saved files, render the complete source as text until editing is requested.
function manyLines(source: string) {
  let offset = 0;
  for (let i = 0; i < 4000; i++) {
    const next = source.indexOf("\n", offset);
    if (next === -1) return false;
    offset = next + 1;
  }
  return true;
}

export function Library({
  workspace,
  t,
  onStart,
}: {
  workspace: Workspace;
  t: Labels;
  onStart: (session: PracticeSession) => void;
}) {
  const defaults = usePreferences();
  const {
    eligibility,
    setEligibility,
    clozeType,
    parseMarks,
    rules,
    setRules,
    stopWords,
    setStopWords,
    grading,
    setGrading,
  } = defaults;
  const {
    note,
    drawRevision,
    current,
    entries,
    proposal,
    busy: writing,
    preferences,
  } = useStore(workspace.state);
  const readingLongNote = useMemo(
    () => !!current && manyLines(note),
    [current, note],
  );
  const ruleEditor = useRef<RuleEditorHandle>(null);
  const fileName = useRef("");
  const editor = useRef<HTMLTextAreaElement>(null);
  const [reader] = useState(() => new FileReader());
  const fileInput = useRef<HTMLInputElement>(null);
  const [invalidRevision, setInvalidRevision] = useState<number | null>(null);
  const validAmount = invalidRevision !== drawRevision;
  const analysis = useAnalysis(onStart);
  const { cancel } = analysis;
  useEffect(
    () =>
      usePreferences.subscribe((next, previous) => {
        if (workspace.applyingDraw()) return;
        if (
          next.mode !== previous.mode ||
          next.clozeType !== previous.clozeType ||
          next.amount !== previous.amount ||
          next.rules !== previous.rules ||
          next.parseMarks !== previous.parseMarks ||
          next.mixedTypes !== previous.mixedTypes ||
          next.grading !== previous.grading ||
          next.eligibility !== previous.eligibility ||
          next.stopWords !== previous.stopWords
        )
          cancel();
      }),
    [cancel, workspace],
  );
  useEffect(
    () =>
      workspace.state.subscribe((next, previous) => {
        if (previous.current && !next.current) cancel();
      }),
    [workspace, cancel],
  );
  const [failed, setFailed] = useState(false);
  const [reading, setReading] = useState(false);
  const busy = reading || writing || !!proposal;

  const onLoad = useEffectEvent((signal: AbortSignal) => {
    try {
      const source = decodeMarkdown(reader.result as ArrayBuffer);
      void workspace.inspectImport({ name: fileName.current, source }, signal);
    } catch {
      setFailed(true);
    }
  });
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    reader.addEventListener("load", () => onLoad(controller.signal), options);
    reader.addEventListener("error", () => setFailed(true), options);
    reader.addEventListener("loadend", () => setReading(false), options);
    return () => {
      controller.abort();
      reader.abort();
      workspace.cancelImport();
    };
  }, [reader, workspace]);

  const replaceDraft = useCallback(() => {
    const { current, note } = workspace.state.getState();
    return !!current || !note || window.confirm(t.replace);
  }, [workspace, t]);

  const open = useCallback(
    async (id: string) => {
      if (!replaceDraft()) return;
      cancel();
      setFailed(false);
      if (await workspace.open(id))
        document.getElementById("markdown")?.focus();
    },
    [cancel, replaceDraft, workspace],
  );

  function editDraft(source: string) {
    cancel();
    workspace.edit(source);
    requestAnimationFrame(() => editor.current?.focus());
  }
  function preview() {
    void analysis.run(workspace.previewDraw, true);
  }
  const retry = analysis.preview ? preview : start;
  function start() {
    void analysis.run(async () => {
      const document = await workspace.save(t);
      if (document)
        return workspace.prepareDraw(document.id, usePreferences.getState());
    });
  }

  function importNote(file: File) {
    if (!/\.md$/i.test(file.name)) {
      setFailed(true);
      return;
    }
    if (!replaceDraft()) return;
    cancel();
    setFailed(false);
    fileName.current = file.name;
    setReading(true);
    reader.readAsArrayBuffer(file);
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
      <Trash t={t} workspace={workspace} busy={busy} />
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
        {proposal && (
          <ImportOptions
            workspace={workspace}
            t={t}
            proposal={proposal}
            entries={entries}
            busy={writing}
          />
        )}
        {failed && (
          <p className="mx-6 mt-3 font-medium" role="alert">
            {t.fileError}
          </p>
        )}
        {readingLongNote ? (
          <>
            <pre
              id="markdown"
              tabIndex={0}
              aria-label={t.markdown}
              className="h-72 overflow-auto p-4 font-mono text-base leading-7 whitespace-pre-wrap wrap-anywhere sm:p-6"
            >
              {note}
            </pre>
            <div className="flex flex-wrap gap-2 p-3">
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => editDraft(note)}
              >
                {t.editCopy}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => editDraft("")}
              >
                {t.newNote}
              </Button>
            </div>
          </>
        ) : (
          <textarea
            autoComplete="off"
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            className="block min-h-60 w-full resize-y p-4 font-mono text-base leading-7 placeholder:text-muted focus-visible:-outline-offset-3 sm:min-h-72 sm:p-6"
            ref={editor}
            id="markdown"
            readOnly={busy}
            placeholder={t.placeholder}
            value={note}
            onChange={(event) => {
              cancel();
              workspace.edit(event.target.value);
            }}
          />
        )}
        <div className="flex flex-wrap gap-2 justify-between items-center px-5 py-2 border-t border-line bg-background text-sm font-semibold">
          {note.trim() ? t.localDraw : t.globalDraw}
          {note.trim() && (
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => {
                cancel();
                workspace.applyDefaults();
              }}
            >
              {t.applyDefaults}
            </Button>
          )}
        </div>
        <div hidden={!!proposal}>
          <ClozeOptions t={t} />
          <AmountOptions
            key={"amount-" + drawRevision}
            t={t}
            onValidity={(valid) => {
              if (
                analysis.status !== "idle" ||
                analysis.issue ||
                analysis.summary ||
                analysis.results.length
              )
                cancel();
              setInvalidRevision(valid ? null : drawRevision);
            }}
          />
          <RuleEditor
            ref={ruleEditor}
            key={"rules-" + drawRevision}
            t={t}
            rules={rules}
            onChange={setRules}
            analysis={analysis}
            onTest={preview}
            disabled={busy || !note.trim() || !validAmount}
            retry={retry}
          />
          <MarkdownSelection
            value={eligibility}
            t={t}
            onChange={setEligibility}
          />
          {selectsTypeWithoutExtraction(defaults, "word") && (
            <details className="border-t border-line px-5 text-sm">
              <summary className="cursor-pointer py-3 font-medium text-primary">
                {t.filters}
              </summary>
              <div className="grid pb-5 sm:grid-cols-2">
                <FilterOptions
                  keys={["english", "chinese"]}
                  value={stopWords}
                  t={t}
                  onChange={setStopWords}
                />
              </div>
            </details>
          )}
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
        </div>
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
            <Button
              variant="outline"
              onClick={preview}
              disabled={
                busy ||
                !note.trim() ||
                !validAmount ||
                analysis.status === "analyzing"
              }
            >
              {t.previewCount}
            </Button>
            <Button
              disabled={
                !validAmount ||
                !note.trim() ||
                busy ||
                analysis.status === "analyzing" ||
                (clozeType === "custom" && !parseMarks && !hasExtraction(rules))
              }
              onClick={start}
            >
              {t.start}
              <ArrowRight aria-hidden />
            </Button>
          </div>
        </div>
        {!current && note.trim() && (
          <p className="px-6 pb-4 text-sm text-muted">{t.unsaved}</p>
        )}
        <DrawPreview
          focusRule={(kind) => ruleEditor.current?.focusRule(kind)}
          t={t}
          analysis={analysis}
        />
        <AnalysisStatus
          clozeType={clozeType}
          analysis={analysis}
          t={t}
          retry={retry}
        />
      </section>
      {/* Keep the action buttons still while a rule field commits on blur. */}
      <p className="mt-4 min-h-5 text-center text-sm text-primary">
        {preferences === "saved" && (current || !note.trim())
          ? t.savedPreferences
          : null}
      </p>
      <p className="mt-5 flex items-center justify-center gap-2 text-sm text-muted">
        <LockKeyhole size={15} aria-hidden />
        {t.privacy}
      </p>
    </>
  );
}
