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
  preferenceValues,
  usePreferences,
  type SavedPreferences,
  type Labels,
} from "./preferences";

type Storage = LibraryStorage &
  PracticeStorage &
  Pick<
    LocalLibrary,
    | "exportBackup"
    | "previewBackup"
    | "clearRestoredDraft"
    | "readRestoredDraft"
  > & {
    loadPreferences(): Promise<SavedPreferences | undefined>;
    savePreferences(
      values: SavedPreferences,
      previous: SavedPreferences,
    ): Promise<void>;
  };

type State = {
  note: string;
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
    current: null,
    entries: [],
    busy: false,
    loading: false,
    restoring: false,
    failed: false,
    preferences: "idle",
  }));

  let previous = preferenceValues(usePreferences.getState());
  let writes = Promise.resolve();
  function savePreferences() {
    if (state.getState().restoring) return writes;
    const next = preferenceValues(usePreferences.getState());
    state.setState({ preferences: "saving" });
    const write = writes.then(async () => {
      try {
        await storage.savePreferences(next, previous);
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
      const [entries, defaults, draft] = await Promise.all([
        storage.list(),
        storage.loadPreferences(),
        storage.readRestoredDraft(),
        practice.load(),
      ]);
      if (defaults) usePreferences.setState(defaults);
      previous = preferenceValues(usePreferences.getState());
      restoredDraft = draft;
      if (draft && !state.getState().note) state.setState({ note: draft });
      state.setState({ entries, failed: false });
    } catch {
      state.setState({ failed: true });
    } finally {
      state.setState({ loading: false });
    }
  }

  type Action = () => Promise<Document | void | true>;
  let retryAction: Action | undefined;
  async function run<T extends Document | void | true>(
    action: () => Promise<T>,
  ) {
    if (state.getState().busy) return;
    retryAction = undefined;
    state.setState({ busy: true, failed: false });
    try {
      const current = await action();
      const entries = await storage.list();
      if (current && current !== true) {
        await clearRestoredDraft();
        state.setState({ entries, current, note: current.version.source });
      } else state.setState({ entries });
      return current;
    } catch {
      retryAction = action;
      state.setState({ failed: true });
    } finally {
      state.setState({ busy: false });
    }
  }

  function save(t: Labels, file?: DocumentCopy) {
    return run(async () => {
      const { current, note } = state.getState();
      if (!file && current) return storage.open(current.id);
      const copy = file ?? { name: pastedName(note), source: note };
      const match = await storage.match(copy);
      if (match.kind === "exact") return storage.open(match.id);
      if (match.kind === "both" && !window.confirm(t.bothMatches)) return;
      if (match.kind === "name" && !window.confirm(t.sameName)) return;
      if (match.kind === "source" && !window.confirm(t.sameSource)) return;
      return storage.create(copy);
    });
  }
  function edit(note: string) {
    if (retryAction) state.setState({ failed: false });
    retryAction = undefined;
    if (restoredDraft) {
      writes = writes.then(clearRestoredDraft).catch(() => {
        state.setState({ failed: true });
      });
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
    exportBackup: async () => storage.exportBackup(await readyForBackup()),
    previewBackup: async (text: string | ArrayBuffer, signal?: AbortSignal) => {
      await readyForBackup();
      return storage.previewBackup(text, signal);
    },
    replaceBackup,
    practice,
    load,
    retry: () => (retryAction ? run(retryAction) : load()),
    savePreferences,
    save,
    edit,
    readDocument: (id: string) => storage.readDocument(id),
    open: (id: string) => run(() => storage.open(id)),
    rename: (id: string, name: string) =>
      run(async () => {
        await storage.rename(id, name);
        return true as const;
      }),
    favorite: (entry: DocumentSummary) =>
      run(() => storage.favorite(entry.id, !entry.favorite)),
  };
}
export type Workspace = ReturnType<typeof createWorkspace>;
