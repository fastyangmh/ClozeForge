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

export type Claim =
  { kind: "open" } | { kind: "takeover" } | { kind: "recover"; owner: string };
type Access = { saved: SavedPractice; writable: boolean };
export interface PracticeStorage {
  openPractice(id?: string, claim?: Claim): Promise<Access | null>;
  openRetry(fresh: SavedPractice): Promise<Access>;
  readHistory(previous?: PracticeHistory): Promise<PracticeHistory>;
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
  const locked = createStore<{
    id: string;
    documentId: string;
    completed: number;
    total: number;
  } | null>(() => null);
  const history = createHistory();
  const settling = createStore(() => false);
  async function refreshHistory(
    previous?: PracticeHistory,
    completed?: CompletedSession,
  ) {
    const snapshot = await storage.readHistory(previous);
    // A concurrent tab may have settled another exercise more recently.
    // Keep settlement order for review but show this tab's persisted report.
    if (completed && snapshot.latest?.id !== completed.id) {
      const record = snapshot.records.find((row) => row.id === completed.id);
      if (record) snapshot.latest = { ...record, plan: completed.plan };
    }
    history.setState(snapshot, true);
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
    // A retry is not durable until IndexedDB confirms it. Never expose the
    // superseded save for recovery after a confirmed discard.
    if (failed.has(id)) {
      if (change.kind === "discard") failed.delete(id);
      else failed.set(id, change);
      showFailure();
    }
    // Start now, even if another write has not acknowledged yet. IndexedDB serializes
    // transactions on the same store in creation order. Only the newest result matters.
    const completing = change.kind === "complete";
    if (completing) settling.setState(true);
    const write = storage
      .writePractice(change)
      .then(() =>
        completing
          ? refreshHistory(history.getState(), change.report)
          : undefined,
      )
      .then(
        () => {
          if (pending.get(id) !== change) return;
          pending.delete(id);
          if (failed.delete(id)) showFailure();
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
    timer = undefined;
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
    locked.setState(null, true);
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
  function restore(access: Access) {
    const { saved, writable } = access;
    if (writable) return attach(restorePractice(saved), false);
    disconnect();
    const { progress, plan } = saved;
    current.setState(null, true);
    locked.setState(
      {
        id: progress.id,
        documentId: plan.version.documentId,
        total: progress.items.length,
        completed: progress.items.filter(
          (item) => item.progress.outcome !== "unanswered",
        ).length,
      },
      true,
    );
    return null;
  }
  async function load() {
    if (current.getState()) return;
    const [access] = await Promise.all([
      storage.openPractice(),
      refreshHistory(),
    ]);
    if (!current.getState() && access) restore(access);
  }
  function selectedId() {
    return locked.getState()?.id ?? current.getState()?.id;
  }
  async function synchronize(id: string, claim: Claim = { kind: "open" }) {
    if (selectedId() !== id) return;
    const session = current.getState();
    const status = session?.lifecycle.getState().status;
    if (status === "completed" || status === "discarded") return;
    const access = await storage.openPractice(id, claim);
    if (selectedId() !== id || current.getState() !== session) return;
    if (access) {
      if (!access.writable || !session) return restore(access);
    } else {
      disconnect();
      current.setState(null, true);
      locked.setState(null, true);
      await refreshHistory();
    }
  }
  function newRetry() {
    const staged = createHistory();
    staged.setState(history.getState(), true);
    return beginRetry(staged);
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
    inProgress: () =>
      current.getState()?.lifecycle.getState().status === "inProgress",
    locked,
    synchronize,
    takeOver: async () => {
      const id = locked.getState()?.id;
      if (id) return synchronize(id, { kind: "takeover" });
    },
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
      const held = locked.getState();
      if (held && !available.has(held.documentId)) locked.setState(null, true);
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
        const access = await storage.openPractice();
        if (access && current.getState() === session) restore(access);
      }
      await refreshHistory();
    },
    suspend: () => {
      const session = current.getState();
      if (session && (timer !== undefined || pending.has(session.id))) {
        const saved = session.snapshot();
        if (saved) failure.setState({ kind: "save", ...saved }, true);
      }
      disconnect();
      locked.setState(null, true);
      current.setState(null, true);
    },
    resetAfterReplace: () => {
      disconnect();
      timer = undefined;
      failed.clear();
      locked.setState(null, true);
      failure.setState(null, true);
      current.setState(null, true);
      history.setState(history.getInitialState(), true);
    },
    start: (plan: PracticeSession) => attach(beginPractice(plan), true),
    prepareRetry: () => newRetry()?.snapshot(),
    startRetry: (access?: Access) => {
      if (access && !access.writable) return restore(access);
      const saved = access?.saved;
      if (
        saved &&
        saved.progress.id === history.getState().latest?.id &&
        saved.progress.primary
      ) {
        const restored = attach(restorePractice(saved), false);
        restored.resume();
        return restored;
      }
      const session = newRetry();
      return session && attach(session, true);
    },
    retry: () => {
      const change = recovery();
      if (change && !pending.has(sessionId(change))) {
        if (current.getState()?.id === sessionId(change)) clearTimeout(timer);
        persist(change);
      }
    },
  };
}
