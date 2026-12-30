import {
  matchesRevision,
  type ProposedRevision,
} from "../../domain/document/document";
import { createStore } from "zustand";
import type { Document, DocumentVersion } from "../../domain/document/document";
import type { LocalLibrary } from "../../infrastructure/database";
import { newId } from "../../infrastructure/random";

type Storage = Pick<LocalLibrary, "readEditor" | "writeDraft" | "revise">;
type State = {
  base: DocumentVersion;
  source: string;
  status:
    | "stale"
    | "saved"
    | "pending"
    | "draft"
    | "failed"
    | "saving"
    | "saveFailed";
};

function readOnly(status: State["status"]) {
  return status === "saving" || status === "stale";
}

function editor(
  storage: Storage,
  { version: base, draft, token }: Awaited<ReturnType<Storage["readEditor"]>>,
  saved: (doc: Document) => void,
) {
  const state = createStore<State>(() => ({
    base,
    source: draft ?? base.source,
    status: draft === undefined ? "saved" : "draft",
  }));
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queued:
    | { source: string; token: string | undefined; done: Promise<void> }
    | undefined;
  function change(source: string) {
    if (readOnly(state.getState().status)) return;
    clearTimeout(timer);
    state.setState({ source, status: "pending" });
    timer = setTimeout(flush, 1000);
  }

  function flush(): Promise<void> {
    clearTimeout(timer);
    const { base, source, status } = state.getState();
    if (queued?.source === source) return queued.done;
    if (status !== "pending" && status !== "failed") return Promise.resolve();
    // IndexedDB orders transactions on the draft store. Queue the next one now
    // even if pagehide arrives before the preceding completion callback.
    const previous = queued ? queued.token : token;
    const next = source === base.source ? undefined : newId();
    const done = storage.writeDraft(base, previous, source, next).then(
      () => {
        token = next;
        settle(next === undefined ? "saved" : "draft");
      },
      () => settle("failed"),
    );
    queued = { source, token: next, done };
    function settle(status: State["status"]) {
      if (queued?.done !== done) return;
      queued = undefined;
      const current = state.getState();
      if (current.source === source && !readOnly(current.status))
        state.setState({ status });
    }
    return done;
  }

  let confirmed: ProposedRevision | undefined;
  async function save(preview?: ProposedRevision) {
    const { source, status, base } = state.getState();
    if (readOnly(status)) return;
    if (source !== base.source && !matchesRevision(preview, base, source))
      throw new Error("Preview the latest changes before saving");
    confirmed = preview;
    const pending = flush();
    state.setState({ status: "saving" });
    await pending;
    try {
      const doc = await storage.revise(base, token, source, {
        archivedKeys: preview?.archivedKeys,
      });
      confirmed = undefined;
      token = undefined;
      state.setState({ base: doc.version, status: "saved" });
      saved(doc);
    } catch {
      state.setState({ status: "saveFailed" });
    }
  }
  async function checkRevision(version: string | undefined) {
    const { base, status } = state.getState();
    if (!version || version === base.id || readOnly(status)) return;
    if (status === "saved") {
      const next = await storage.readEditor(base.documentId).catch(() => null);
      const current = state.getState();
      if (current.base !== base || readOnly(current.status)) return;
      if (next && current.status === "saved") {
        token = next.token;
        state.setState({
          base: next.version,
          source: next.draft ?? next.version.source,
          status: next.draft === undefined ? "saved" : "draft",
        });
        saved({ id: base.documentId, version: next.version });
        return;
      }
    }
    clearTimeout(timer);
    state.setState({ status: "stale" });
  }
  return {
    state,
    change,
    flush,
    save,
    checkRevision,
    retry: () => save(confirmed),
  };
}

export type Editor = ReturnType<typeof editor>;
export function createEditors(
  storage: Storage,
  saved: (doc: Document) => void,
) {
  const dirty = new Map<string, Editor>();
  const failures = createStore<Map<string, Editor>>(() => new Map());
  return {
    failures,
    async open(id: string) {
      const pending = dirty.get(id);
      if (pending) return pending;
      const instance = editor(storage, await storage.readEditor(id), saved);
      instance.state.subscribe(({ status }) => {
        if (status === "saved" || status === "draft") dirty.delete(id);
        else dirty.set(id, instance);
        const failed =
          status === "stale" || status === "failed" || status === "saveFailed";
        if (!failed && !failures.getState().has(id)) return;
        const next = new Map(failures.getState());
        if (failed) next.set(id, instance);
        else next.delete(id);
        failures.setState(next, true);
      });
      return instance;
    },
    async ready(target?: string) {
      for (const [id, item] of dirty) {
        if (target !== undefined && id !== target) continue;
        if (item.state.getState().status === "pending") await item.flush();
        if (dirty.has(id)) throw new Error("Unsaved editor changes");
      }
    },
  };
}
