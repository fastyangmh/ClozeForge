import type { CompletedSession, SavedPractice } from "./session";

export type PracticeWrite =
  | ({ kind: "save" } & SavedPractice)
  | { kind: "discard"; id: string }
  | { kind: "complete"; report: CompletedSession };

export interface PracticeStorage {
  readPractice(): Promise<SavedPractice | null>;
  writePractice(change: PracticeWrite): Promise<void>;
}

import { createStore } from "zustand";
import type { PracticeSession } from "../../domain/cloze/practice";
import {
  beginPractice,
  beginRetry,
  createHistory,
  restorePractice,
  type ActivePractice,
} from "./session";

function sessionId(change: PracticeWrite) {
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
  const failure = createStore<PracticeWrite | null>(() => null);
  const failed = new Map<string, PracticeWrite>();
  let writes = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let subscriptions: (() => void)[] = [];
  function persist(change: PracticeWrite) {
    writes = writes.then(async () => {
      const id = sessionId(change);
      try {
        await storage.writePractice(change);
        failed.delete(id);
      } catch {
        failed.set(id, change);
      }
      failure.setState(failed.values().next().value ?? null, true);
    });
  }
  function disconnect() {
    clearTimeout(timer);
    for (const unsubscribe of subscriptions) unsubscribe();
    subscriptions = [];
  }
  function flush() {
    clearTimeout(timer);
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
          next.focusedAt !== previous.focusedAt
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
    const saved = await storage.readPractice();
    if (saved) attach(restorePractice(saved, Date.now, history), false);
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
    load,
    failure,
    flush,
    recovery,
    saved: () => writes,
    start: (plan: PracticeSession) =>
      attach(beginPractice(plan, Date.now, history), true),
    startRetry: () => {
      const session = beginRetry(history);
      return session && attach(session, true);
    },
    retry: () => {
      const change = recovery();
      if (change) {
        clearTimeout(timer);
        persist(change);
      }
    },
  };
}
