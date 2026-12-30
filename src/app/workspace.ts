import { practiceRecency } from "../domain/learning/history";
import { practiceSeed } from "../infrastructure/random";
import { mergeSettings, type DrawChange } from "../domain/cloze/preferences";
import { createDocument } from "../domain/document/document";
import type { DrawSettings } from "../domain/cloze/practice";
import { pastedName } from "../domain/document/library";
import {
  createPracticeWorkspace,
  type PracticeStorage,
} from "../features/practice/persistence";
import { createStore } from "zustand";
import type { Document } from "../domain/document/document";
import type {
  DocumentCopy,
  DocumentSummary,
  LibraryStorage,
} from "../domain/document/library";
import type { BackupPreview } from "../infrastructure/backup";
import { Database, LocalLibrary } from "../infrastructure/database";
import {
  drawValues,
  preferenceValues,
  usePreferences,
  type Labels,
} from "./preferences";

type Storage = LibraryStorage &
  PracticeStorage &
  Pick<
    LocalLibrary,
    | "watchIgnored"
    | "readDraw"
    | "exportBackup"
    | "previewBackup"
    | "clearRestoredDraft"
    | "readRestoredDraft"
  > & {
    loadPreferences: LocalLibrary["loadPreferences"];
    savePreferences: LocalLibrary["savePreferences"];
  };

type State = {
  note: string;
  drawRevision: number;
  current: Document | null;
  entries: DocumentSummary[];
  busy: boolean;
  loading: boolean;
  restoring: boolean;
  failed: boolean;
  preferences: "idle" | "saving" | "saved" | "failed";
};

export function createWorkspace(
  storage: Storage = new LocalLibrary(new Database()),
) {
  const practice = createPracticeWorkspace(storage);
  const state = createStore<State>(() => ({
    note: "",
    drawRevision: 0,
    current: null,
    entries: [],
    busy: false,
    loading: false,
    restoring: false,
    failed: false,
    preferences: "idle",
  }));

  let previous = preferenceValues(usePreferences.getState());
  let defaults = drawValues(previous);
  let active = defaults;
  let applying = false;
  function applyDraw(draw: DrawSettings) {
    applying = true;
    active = draw;
    try {
      usePreferences.setState(draw);
      state.setState((s) => ({ drawRevision: s.drawRevision + 1 }));
    } finally {
      applying = false;
    }
  }
  const pending = new Map<string, DrawChange>();
  let draftBase = defaults;
  let writes = Promise.resolve();
  function savePreferences() {
    const { current, restoring, note } = state.getState();
    if (restoring || applying) return writes;
    const live = preferenceValues(usePreferences.getState());
    const draw = drawValues(live);
    if (!current && !note.trim()) draftBase = defaults = draw;
    // Grading remains the preferred default for future notes. Existing
    // documents retain the matching settings used in their last draw.
    if (draw.grading !== active.grading)
      defaults = { ...defaults, grading: draw.grading };
    if (
      current &&
      (Object.keys(draw) as (keyof DrawSettings)[]).some(
        (key) => active[key] !== draw[key],
      )
    ) {
      const before = pending.get(current.id)?.before ?? active;
      pending.set(current.id, { before, next: draw });
    }
    active = draw;
    const next = { ...live, ...defaults };
    state.setState({ preferences: "saving" });
    const write = writes.then(async () => {
      // Capture pending edits only when the previous transaction has settled.
      const changes = new Map(pending);
      try {
        await storage.savePreferences(next, previous, changes);
        for (const [id, change] of changes) {
          const latest = pending.get(id);
          if (latest === change) pending.delete(id);
          else if (latest) latest.before = change.next;
        }
        previous = next;
        if (writes === write) state.setState({ preferences: "saved" });
      } catch {
        if (writes === write) state.setState({ preferences: "failed" });
      }
    });
    writes = write;
    return write;
  }

  let restoredDraft: string | undefined;
  async function clearRestoredDraft() {
    if (!restoredDraft) return;
    const previous = restoredDraft;
    await storage.clearRestoredDraft(previous);
    if (restoredDraft === previous) restoredDraft = undefined;
  }
  async function load() {
    if (!state.getState().restoring) state.setState({ loading: true });
    try {
      const [entries, savedDefaults, draft, draftSettings] = await Promise.all([
        storage.list(),
        storage.loadPreferences(),
        storage.readRestoredDraft(),
        storage.loadPreferences("draft"),
        practice.load(),
      ]);
      if (savedDefaults) usePreferences.setState(savedDefaults);
      previous = preferenceValues(usePreferences.getState());
      defaults = drawValues(previous);
      active = defaults;
      draftBase = defaults;
      restoredDraft = draft;
      if (draft && draftSettings) applyDraw(drawValues(draftSettings));
      if (draft && !state.getState().note) state.setState({ note: draft });
      state.setState({ entries, failed: false });
    } catch {
      state.setState({ failed: true });
    } finally {
      state.setState({ loading: false });
    }
  }

  type Action = () => Promise<Document | void | true | undefined>;
  let retryAction: Action | undefined;
  async function run<T extends Document | void | true>(
    action: () => Promise<T>,
    loadDraw = false,
  ) {
    if (state.getState().busy) return;
    retryAction = undefined;
    state.setState({ busy: true, failed: false });
    try {
      await writes;
      const current = await action();
      const entries = await storage.list();
      if (current && current !== true) {
        await clearRestoredDraft();
        if (loadDraw)
          applyDraw(
            pending.get(current.id)?.next ??
              entries.find((e) => e.id === current.id)?.draw ??
              defaults,
          );
        state.setState({ entries, current, note: current.version.source });
      } else state.setState({ entries });
      return current;
    } catch {
      retryAction = () => run(action, loadDraw);
      state.setState({ failed: true });
    } finally {
      state.setState({ busy: false });
    }
  }

  async function documentSettings(id: string) {
    await writes;
    return pending.get(id)?.next ?? (await storage.readDraw(id)) ?? defaults;
  }
  async function pasteSettings(id: string, signal?: AbortSignal) {
    const before = await documentSettings(id);
    signal?.throwIfAborted();
    const next = mergeSettings(before, draftBase, active);
    applyDraw(next);
    return { before, next };
  }

  // A new draw uses current exclusions even when the other settings
  // come from a previous session. Replay and resume keep the saved plan.
  async function prepareDraw(
    document: Document,
    settings: DrawSettings & { weakOnly?: boolean },
  ) {
    const ignoredKeys = await storage.readIgnored(document.id);
    const draw = drawValues(settings);
    return {
      document,
      settings: { ...draw, ignoredKeys, weakOnly: settings.weakOnly ?? false },
      ...(draw.mode === "weakness" && {
        records: practice.history
          .getState()
          .records.filter((r) => r.documentId === document.id)
          .map(
            ({
              id,
              documentId,
              versionId,
              durationMs,
              completedAt,
              results,
            }) => ({
              id,
              documentId,
              versionId,
              durationMs,
              completedAt,
              results,
              retries: [],
            }),
          ),
      }),
      ...(draw.mode === "random" && {
        recency: practiceRecency(
          practice.history.getState().records,
          document.id,
        ),
      }),
    };
  }

  async function previewDraw(signal: AbortSignal) {
    function newNote() {
      return {
        document: createDocument("preview", note),
        settings: drawValues(usePreferences.getState()),
      };
    }
    const { current, note, entries } = state.getState();
    if (current) return prepareDraw(current, usePreferences.getState());
    if (
      !entries.some(
        (entry) =>
          entry.sourceLength === note.length && entry.name === pastedName(note),
      )
    )
      return newNote();
    const match = await storage.match({ name: pastedName(note), source: note });
    signal.throwIfAborted();
    if (match.kind !== "exact") return newNote();
    const doc = await storage.readDocument(match.id);
    await pasteSettings(doc.id, signal);
    return prepareDraw(doc, usePreferences.getState());
  }
  function save(t: Labels, file?: DocumentCopy) {
    return run(async () => {
      const { current, note } = state.getState();
      if (!file && current) return storage.open(current.id);
      const copy = file ?? { name: pastedName(note), source: note };
      const match = await storage.match(copy);
      if (match.kind === "exact") {
        const doc = await storage.open(match.id);
        if (!file) {
          const change = await pasteSettings(doc.id);
          pending.set(doc.id, change);
          await savePreferences();
        }
        return doc;
      }
      if (match.kind === "both" && !window.confirm(t.bothMatches)) return;
      if (match.kind === "name" && !window.confirm(t.sameName)) return;
      if (match.kind === "source" && !window.confirm(t.sameSource)) return;
      return storage.create(copy, file ? defaults : active);
    }, !!file);
  }
  function edit(note: string) {
    if (retryAction) state.setState({ failed: false });
    retryAction = undefined;
    if (restoredDraft) {
      writes = writes.then(clearRestoredDraft).catch(() => {
        state.setState({ failed: true });
      });
    }
    if (!note.trim() && state.getState().note.trim()) {
      draftBase = defaults;
      applyDraw(defaults);
    }
    state.setState({ note, current: null });
  }
  async function readyForBackup() {
    practice.flushDraft();
    await Promise.all([writes, practice.saved()]);
    const current = state.getState();
    if (
      current.busy ||
      current.loading ||
      current.failed ||
      current.preferences === "failed" ||
      practice.failure.getState()
    )
      throw new Error("Local changes are not saved");
    return current.current ? "" : current.note;
  }
  async function replaceBackup(preview: BackupPreview) {
    if (state.getState().restoring) throw new Error("Already replacing");
    state.setState({ restoring: true });
    try {
      await readyForBackup();
      const draft = await preview.replace();
      practice.resetAfterReplace();
      retryAction = undefined;
      state.setState({
        note: draft,
        current: null,
        entries: [],
        preferences: "idle",
      });
      await load();
    } finally {
      state.setState({ restoring: false });
    }
  }
  return {
    state,
    exportBackup: async () =>
      storage.exportBackup(await readyForBackup(), active),
    previewBackup: async (text: string | ArrayBuffer, signal?: AbortSignal) => {
      await readyForBackup();
      return storage.previewBackup(text, signal);
    },
    replaceBackup,
    practice,
    load,
    retry: () => (retryAction ? retryAction() : load()),
    savePreferences,
    save,
    edit,
    readDocument: (id: string) => storage.readDocument(id),
    previewDraw,
    prepareDraw,
    documentSettings,
    practiceSeed,
    applyingDraw: () => applying,
    applyDefaults: () => {
      state.setState((s) => ({ drawRevision: s.drawRevision + 1 }));
      usePreferences.setState(defaults);
    },
    open: (id: string) => run(() => storage.open(id), true),
    rename: (id: string, name: string) =>
      run(async () => {
        await storage.rename(id, name);
        return true as const;
      }),
    watchIgnored: storage.watchIgnored.bind(storage),
    setIgnored: (id: string, key: string, ignored: boolean) =>
      run(() => storage.setIgnored(id, key, ignored)),
    favorite: (entry: DocumentSummary) =>
      run(() => storage.favorite(entry.id, !entry.favorite)),
  };
}
export type Workspace = ReturnType<typeof createWorkspace>;
