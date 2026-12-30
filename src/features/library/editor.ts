import { createStore } from "zustand";
import type { Document, DocumentVersion } from "../../domain/document/document";
import type { LocalLibrary } from "../../infrastructure/database";

type Storage = Pick<LocalLibrary, "readEditor" | "writeDraft" | "revise">;
type State = {
  base: DocumentVersion;
  source: string;
  status: "saved" | "pending" | "draft" | "failed" | "saving" | "saveFailed";
};

function editor(
  storage: Storage,
  { version: base, draft, token }: Awaited<ReturnType<Storage["readEditor"]>>,
  track: (pending: boolean) => void,
  saved: (doc: Document) => void,
) {
  const state = createStore<State>(() => ({
    base,
    source: draft ?? base.source,
    status: draft === undefined ? "saved" : "draft",
  }));
  let timer: ReturnType<typeof setTimeout> | undefined;
  let writing: Promise<void> | undefined;
  function change(source: string) {
    if (state.getState().status === "saving") return;
    clearTimeout(timer);
    state.setState({ source, status: "pending" });
    track(true);
    timer = setTimeout(flush, 1000);
  }
  function flush(): Promise<void> {
    clearTimeout(timer);
    const { base, source, status } = state.getState();
    if (writing) return writing.then(flush);
    if (status !== "pending" && status !== "failed") return Promise.resolve();
    writing = storage
      .writeDraft(base, token, source)
      .then(
        (next) => {
          token = next;
          const current = state.getState();
          if (current.source === source && current.status !== "saving") {
            state.setState({ status: token ? "draft" : "saved" });
            track(false);
          }
        },
        () => {
          if (
            state.getState().source === source &&
            state.getState().status !== "saving"
          )
            state.setState({ status: "failed" });
        },
      )
      .finally(() => {
        writing = undefined;
      });
    return writing;
  }
  async function save() {
    clearTimeout(timer);
    const { source, status, base } = state.getState();
    if (status === "saving") return;
    state.setState({ status: "saving" });
    track(true);
    await writing;
    try {
      const doc = await storage.revise(base, token, source);
      token = undefined;
      state.setState({ base: doc.version, status: "saved" });
      saved(doc);
      track(false);
    } catch {
      // A failed explicit Save should still leave a recoverable draft.
      state.setState({ status: "pending" });
      await flush();
      if (
        state.getState().status === "draft" ||
        state.getState().status === "saved"
      )
        state.setState({ status: "saveFailed" });
    }
  }
  return { state, change, flush, save };
}

export type Editor = ReturnType<typeof editor>;
export function createEditors(
  storage: Storage,
  saved: (doc: Document) => void,
) {
  const dirty = new Map<string, Editor>();
  return {
    async open(id: string) {
      const pending = dirty.get(id);
      if (pending) return pending;
      const snapshot = await storage.readEditor(id);
      const instance = editor(
        storage,
        snapshot,
        (pending) => {
          if (pending) dirty.set(id, instance);
          else dirty.delete(id);
        },
        saved,
      );
      return instance;
    },
    async ready() {
      for (const item of dirty.values())
        if (item.state.getState().status === "pending") await item.flush();
      if (dirty.size) throw new Error("Unsaved editor changes");
    },
  };
}
