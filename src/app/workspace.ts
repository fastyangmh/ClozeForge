import { createStore } from "zustand";
import type { Document } from "../domain/document/document";
import type {
  DocumentSummary,
  LibraryStorage,
} from "../domain/document/library";
import { Database, LocalLibrary } from "../infrastructure/database";
import {
  preferenceValues,
  usePreferences,
  type SavedPreferences,
  type Labels,
} from "./preferences";

type Storage = LibraryStorage & {
  loadPreferences(): Promise<SavedPreferences | undefined>;
  savePreferences(values: SavedPreferences): Promise<void>;
};

type State = {
  note: string;
  current: Document | null;
  entries: DocumentSummary[];
  busy: boolean;
  loading: boolean;
  failed: boolean;
  preferences: "idle" | "saving" | "saved" | "failed";
};

function pastedName(source: string) {
  return source
    .trim()
    .split(/\r?\n/, 1)[0]!
    .replace(/^#{1,6}\s+/, "")
    .trim()
    .slice(0, 64);
}

export function createWorkspace(
  storage: Storage = new LocalLibrary(new Database()),
) {
  const state = createStore<State>(() => ({
    note: "",
    current: null,
    entries: [],
    busy: false,
    loading: false,
    failed: false,
    preferences: "idle",
  }));

  let saving = 0;
  async function savePreferences() {
    const request = ++saving;
    state.setState({ preferences: "saving" });
    try {
      await storage.savePreferences(
        preferenceValues(usePreferences.getState()),
      );
      if (saving === request) state.setState({ preferences: "saved" });
    } catch {
      if (saving === request) state.setState({ preferences: "failed" });
    }
  }

  async function load() {
    state.setState({ loading: true });
    try {
      const [entries, defaults] = await Promise.all([
        storage.list(),
        storage.loadPreferences(),
      ]);
      if (defaults) usePreferences.setState(defaults);
      state.setState({ entries, failed: false });
    } catch {
      state.setState({ failed: true });
    } finally {
      state.setState({ loading: false });
    }
  }

  type Action = () => Promise<Document | void>;
  let retryAction: Action | undefined;
  async function run(action: Action) {
    if (state.getState().busy) return;
    retryAction = undefined;
    state.setState({ busy: true, failed: false });
    try {
      const current = await action();
      const entries = await storage.list();
      if (current)
        state.setState({ entries, current, note: current.version.source });
      else state.setState({ entries });
      return current;
    } catch {
      retryAction = action;
      state.setState({ failed: true });
    } finally {
      state.setState({ busy: false });
    }
  }

  function save(t: Labels, file?: { name: string; source: string }) {
    return run(async () => {
      const { current, note } = state.getState();
      if (!file && current) return storage.open(current.id);
      const { name, source } = file ?? { name: pastedName(note), source: note };
      const match = await storage.match(name, source);
      if (match.kind === "exact") return storage.open(match.id);
      if (match.kind === "name" && !window.confirm(t.sameName)) return;
      if (match.kind === "source" && !window.confirm(t.sameSource)) return;
      return storage.create(name, source);
    });
  }
  function edit(note: string) {
    if (retryAction) state.setState({ failed: false });
    retryAction = undefined;
    state.setState({ note, current: null });
  }
  return {
    state,
    load,
    retry: () => (retryAction ? run(retryAction) : load()),
    savePreferences,
    save,
    edit,
    open: (id: string) => run(() => storage.open(id)),
    rename: (id: string, name: string) => run(() => storage.rename(id, name)),
    favorite: (entry: DocumentSummary) =>
      run(() => storage.favorite(entry.id, !entry.favorite)),
  };
}
export type Workspace = ReturnType<typeof createWorkspace>;
