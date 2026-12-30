import { createStore } from "zustand";
import type { PracticeSession } from "../../domain/cloze/practice";
import {
  beginPractice,
  beginRetry,
  createHistory,
  restorePractice,
  type ActivePractice,
  type PracticeHistory,
} from "./session";

import type { CompletedSession, SavedPractice } from "./session";

export type PracticeWrite =
  | ({ kind: "save" } & SavedPractice)
  | { kind: "discard"; id: string }
  | { kind: "complete"; report: CompletedSession };

export interface PracticeStorage {
  readHistory(previous?: PracticeHistory): Promise<PracticeHistory>;
  readPractice(id?: string): Promise<SavedPractice | null>;
  writePractice(change: PracticeWrite): Promise<void>;
}

export function sessionId(change: PracticeWrite) {
  switch (change.kind) {
    case "save":
      return change.progress.id;
    case "complete":
      return change.report.id;
    case "discard":
      return change.id;
  }
}

export function createPracticeWorkspace(storage: PracticeStorage) {
  const current = createStore<ActivePractice | null>(() => null);
  const history = createHistory();
  const settling = createStore(() => false);
  async function refreshHistory(previous?: PracticeHistory) {
    history.setState(await storage.readHistory(previous), true);
  }
  const failure = createStore<PracticeWrite | null>(() => null);
  const failed = new Map<string, PracticeWrite>();
  let writes = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let subscriptions: (() => void)[] = [];
  const pending = new Map<string, PracticeWrite>();
  function showFailure() {
    const activeId = current.getState()?.id;
    const selected = activeId && failed.get(activeId);
    failure.setState(selected || failed.values().next().value || null, true);
  }
  function persist(change: PracticeWrite) {
    const id = sessionId(change);
    pending.set(id, change);
    if (failed.delete(id)) showFailure();
    // Start now, even if another write has not acknowledged yet. IndexedDB serializes
    // transactions on the same store in creation order. Only the newest result matters.
    const completing = change.kind === "complete";
    if (completing) settling.setState(true);
    const write = storage
      .writePractice(change)
      .then(() => (completing ? refreshHistory(history.getState()) : undefined))
      .then(
        () => {
          if (pending.get(id) === change) pending.delete(id);
        },
        () => {
          if (pending.get(id) !== change) return;
          pending.delete(id);
          failed.set(id, change);
          showFailure();
        },
      );
    if (completing) void write.then(() => settling.setState(false));
    writes = Promise.all([writes, write]).then(() => undefined);
  }
  function disconnect() {
    clearTimeout(timer);
    for (const unsubscribe of subscriptions) unsubscribe();
    subscriptions = [];
  }
  function flush() {
    clearTimeout(timer);
    timer = undefined;
    const saved = current.getState()?.snapshot();
    if (saved) persist({ kind: "save", ...saved });
  }
  function attach(session: ActivePractice, initial: boolean) {
    disconnect();
    current.setState(session, true);
    subscriptions = session.items.map(({ progress }) =>
      progress.subscribe((next, previous) => {
        if (
          next.outcome !== previous.outcome ||
          next.attempts !== previous.attempts ||
          next.hints !== previous.hints ||
          (next.focusedAt !== null && previous.focusedAt === null)
        ) {
          flush();
        } else if (next.draft !== previous.draft) {
          clearTimeout(timer);
          timer = setTimeout(flush, 500);
        }
      }),
    );
    subscriptions.push(
      session.lifecycle.subscribe((state) => {
        if (state.status === "completed" || state.status === "discarded") {
          disconnect();
          persist(
            state.status === "completed"
              ? { kind: "complete", report: state.report }
              : { kind: "discard", id: session.id },
          );
        } else flush();
      }),
    );
    if (initial) flush();
    return session;
  }
  async function load() {
    if (current.getState()) return;
    const [saved] = await Promise.all([
      storage.readPractice(),
      refreshHistory(),
    ]);
    if (saved) attach(restorePractice(saved), false);
  }
  function recovery() {
    const change = failure.getState();
    const session = current.getState();
    if (change?.kind === "save" && session?.id === change.progress.id) {
      const snapshot = session.snapshot();
      if (snapshot) return { kind: "save" as const, ...snapshot };
    }
    return change;
  }
  return {
    current,
    history,
    settling,
    load,
    failure,
    flush,
    recovery,
    saved: () => writes,
    flushDraft: () => {
      if (timer !== undefined) flush();
    },
    async refreshDocuments(available: ReadonlySet<string>) {
      const active = current.getState();
      if (active && !available.has(active.plan.version.documentId)) {
        disconnect();
        timer = undefined;
        current.setState(null, true);
      }
      const session = current.getState();
      if (!session) return load();
      const status = session.lifecycle.getState().status;
      if (status === "completed" || status === "discarded") {
        const saved = await storage.readPractice();
        if (saved && current.getState() === session)
          attach(restorePractice(saved), false);
      }
      await refreshHistory();
    },
    resetAfterReplace: () => {
      disconnect();
      timer = undefined;
      failed.clear();
      failure.setState(null, true);
      current.setState(null, true);
      history.setState(history.getInitialState(), true);
    },
    start: (plan: PracticeSession) => attach(beginPractice(plan), true),
    startRetry: (saved?: SavedPractice | null) => {
      if (
        saved &&
        saved.progress.id === history.getState().latest?.id &&
        saved.progress.primary
      ) {
        const restored = attach(restorePractice(saved), false);
        restored.resume();
        return restored;
      }
      const staged = createHistory();
      staged.setState(history.getState(), true);
      const session = beginRetry(staged);
      return session && attach(session, true);
    },
    retry: () => {
      const change = recovery();
      if (change) {
        if (current.getState()?.id === sessionId(change)) clearTimeout(timer);
        persist(change);
      }
    },
  };
}
