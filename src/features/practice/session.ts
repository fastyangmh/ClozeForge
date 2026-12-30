import type {
  HistoryEntry,
  DocumentStatistics,
} from "../../domain/learning/history";
import { newId } from "../../infrastructure/random";
import {
  itemResult,
  retrySummary,
  type PracticeRecord,
  updateForgettingCounts,
  primaryEvidence,
  settle,
} from "../../domain/learning/report";
import { nextHint } from "../../domain/learning/hints";
import {
  revealAnswer,
  selfAssess,
  endFocus,
  newResponse,
  recordAttempt,
  type ResponseState,
} from "../../domain/learning/response";
import { createStore, type StoreApi } from "zustand";
import type { PracticeSession } from "../../domain/cloze/practice";
import { grade } from "../../domain/learning/grade";

type Progress = ResponseState & {
  composing: boolean;
  revealedFrom: number;
  draft: string;
  incorrect: boolean;
};
type SessionItem = {
  type: PracticeSession["items"][number]["type"];
  key: string;
  number: number;
  answer: string;
  progress: StoreApi<Progress>;
};
export function isMultiline({ type }: Pick<SessionItem, "type">) {
  return type !== "word";
}
type Piece = {
  start: number;
  end: number;
  isFirstSpan: boolean;
  isLastSpan: boolean;
  occurrenceIndex: number;
  item: SessionItem;
};

export type CompletedSession = HistoryEntry & {
  plan: PracticeSession;
};
export type PracticeProgress = {
  id: string;
  updatedAt: number;
  status: "paused" | "inProgress";
  durationMs: number;
  focus: number;
  occurrence: number;
  items: { key: string; progress: Progress }[];
  primary: PracticeRecord | null;
};
export type SavedPractice = {
  plan: PracticeSession;
  progress: PracticeProgress;
};
type Lifecycle =
  | { status: "paused"; durationMs: number }
  | { status: "inProgress"; since: number | null; durationMs: number }
  | { status: "completed"; report: CompletedSession }
  | { status: "discarded" };
export type PracticeHistory = {
  records: readonly HistoryEntry[];
  latest: CompletedSession | null;
  statistics: ReadonlyMap<string, DocumentStatistics>;
  forgetting: ReadonlyMap<string, number>;
};
export function createHistory() {
  return createStore<PracticeHistory>(() => ({
    records: [],
    statistics: new Map(),
    latest: null,
    forgetting: new Map(),
  }));
}
function elapsed(
  current: Extract<Lifecycle, { status: "inProgress" }>,
  at: number,
) {
  return current.durationMs + Math.max(0, at - (current.since ?? at));
}

export function beginPractice(
  plan: PracticeSession,
  now: () => number = Date.now,
  history = createHistory(),
) {
  return beginRound(plan, now, history, null);
}

export function beginRetry(
  history: StoreApi<PracticeHistory>,
  now: () => number = Date.now,
) {
  const { latest } = history.getState();
  if (!latest) return null;
  const { remaining } = retrySummary(latest);
  if (!remaining.size) return null;
  const items = latest.plan.items.filter((item) => remaining.has(item.key));
  return beginRound({ ...latest.plan, items }, now, history, latest);
}

function beginRound(
  plan: PracticeSession,
  now: () => number,
  history: StoreApi<PracticeHistory>,
  original: CompletedSession | null,
  saved?: PracticeProgress,
) {
  const id = original?.id ?? saved?.id ?? newId();
  let occurrence = saved?.occurrence ?? 0;
  let focusPending = false;
  const lifecycle = createStore<Lifecycle>(() => ({
    status: "inProgress",
    since: now(),
    durationMs: 0,
  }));
  const running = () => lifecycle.getState().status === "inProgress";
  type Delimiter = { start: number; end: number; delimiter: true };
  const pieces = new Map<number, (Piece | Delimiter)[]>();
  function addPiece(nodeOffset: number, piece: Piece | Delimiter) {
    const list = pieces.get(nodeOffset) ?? [];
    list.push(piece);
    pieces.set(nodeOffset, list);
  }
  let positions = 0;
  const items = plan.items.map(({ key, type, answer, occurrences }, index) => {
    const progress = createStore<Progress>(() => ({
      draft: "",
      ...newResponse(),
      incorrect: false,
      composing: false,
      revealedFrom: 0,
    }));
    const item = { key, type, number: index + 1, answer, progress };
    positions += occurrences.length;
    for (const [
      occurrenceIndex,
      { spans, delimiters },
    ] of occurrences.entries()) {
      for (const { nodeOffset, start, end } of delimiters ?? [])
        addPiece(nodeOffset, { start, end, delimiter: true });
      spans.forEach(({ nodeOffset, start, end }, part) => {
        addPiece(nodeOffset, {
          start,
          end,
          isFirstSpan: part === 0,
          isLastSpan: part === spans.length - 1,
          occurrenceIndex,
          item,
        });
      });
    }
    return item;
  });
  for (const list of pieces.values()) list.sort((a, b) => a.start - b.start);
  const first = items[saved?.focus ?? 0];
  if (!first) throw new Error("Practice requires at least one item");
  const active = createStore<SessionItem>(() => first);

  const completed = createStore<number>(() => 0);
  if (saved) {
    items.forEach((item, index) => {
      const row = saved.items[index];
      if (row?.key !== item.key) throw new Error("Mismatched Session Item");
      item.progress.setState(row.progress, true);
    });
    completed.setState(
      items.filter((item) => item.progress.getState().outcome !== "unanswered")
        .length,
    );
    lifecycle.setState(
      { status: "paused", durationMs: saved.durationMs },
      true,
    );
  }
  function snapshot(): SavedPractice | null {
    const current = lifecycle.getState();
    if (current.status === "completed" || current.status === "discarded")
      return null;
    const at = now();
    return {
      plan: original?.plan ?? plan,
      progress: {
        id,
        updatedAt: at,
        status: current.status,
        durationMs:
          current.status === "paused"
            ? current.durationMs
            : elapsed(current, at),
        focus: active.getState().number - 1,
        occurrence,
        items: items.map(({ key, progress }) => {
          const state = progress.getState();
          return {
            key,
            progress: {
              ...state,
              ...endFocus(state, at),
              composing: false,
              draft: state.incorrect ? "" : state.draft,
            },
          };
        }),
        primary: original
          ? (history.getState().records.find((record) => record.id === id) ??
            null)
          : null,
      },
    };
  }
  function requestHint(item: SessionItem, at: number) {
    if (!running()) return;
    const { outcome, hints, composing } = item.progress.getState();
    if (outcome !== "unanswered" || composing || hints.exhausted) return;
    item.progress.setState({ hints: nextHint(item.answer, hints, at) });
  }
  function focus(item: SessionItem, index = 0) {
    if (!running()) return;
    occurrence = index;
    active.setState(item, true);
    const state = item.progress.getState();
    if (state.outcome === "unanswered" && state.focusedAt === null)
      item.progress.setState({ focusedAt: now() });
  }
  function blur(item: SessionItem) {
    const state = item.progress.getState();
    if (state.focusedAt !== null || state.composing)
      item.progress.setState({ ...endFocus(state, now()), composing: false });
  }
  function check(item: SessionItem, draft: string, explicit = false) {
    if (!running()) return false;
    const { progress, answer } = item;
    const state = progress.getState();
    if (state.outcome !== "unanswered" || state.composing) return false;
    // Textarea values always use LF, even when the Document Version uses CRLF.
    const expected = isMultiline(item)
      ? answer.replace(/\r\n?/g, "\n")
      : answer;
    const correct = grade(expected, draft, plan.grading, item.type);
    if (!correct && !(explicit && draft.trim())) {
      progress.setState({ draft, incorrect: false });
      return false;
    }
    progress.setState({
      ...recordAttempt(state, now(), correct),
      incorrect: !correct,
      draft: correct ? "" : draft,
    });
    if (correct) completed.setState((n) => n + 1);
    return correct;
  }
  function reveal(item: SessionItem, occurrenceIndex = 0) {
    if (!running()) return;
    const state = item.progress.getState();
    if (state.composing) return;
    const next = revealAnswer(state, now());
    if (!next) return;
    occurrence = occurrenceIndex;
    active.setState(item, true);
    item.progress.setState({
      ...next,
      draft: "",
      incorrect: false,
      revealedFrom: occurrenceIndex,
    });
    completed.setState((n) => n + 1);
  }
  function assessCorrect(item: SessionItem) {
    if (!running()) return;
    const next = selfAssess(item.progress.getState(), now());
    if (!next) return;
    occurrence = item.progress.getState().revealedFrom;
    active.setState(item, true);
    item.progress.setState(next);
  }
  function stopClock(reason: "paused" | "hidden") {
    const current = lifecycle.getState();
    if (
      current.status !== "inProgress" ||
      (reason === "hidden" && current.since === null)
    )
      return;
    const durationMs = elapsed(current, now());
    blur(active.getState());
    lifecycle.setState(
      reason === "paused"
        ? { status: "paused", durationMs }
        : { status: "inProgress", durationMs, since: null },
      true,
    );
  }
  function setVisible(visible: boolean) {
    if (!visible) return stopClock("hidden");
    const current = lifecycle.getState();
    if (current.status === "inProgress" && current.since === null)
      lifecycle.setState({ ...current, since: now() }, true);
  }
  function pause() {
    stopClock("paused");
  }
  function resume() {
    const current = lifecycle.getState();
    focusPending = true;
    if (current.status !== "paused") return;
    lifecycle.setState(
      { status: "inProgress", durationMs: current.durationMs, since: now() },
      true,
    );
  }
  function finish() {
    const current = lifecycle.getState();
    if (current.status !== "inProgress") return null;
    const { latest, records, forgetting } = history.getState();
    const previous = original && records.find((record) => record.id === id);
    if (original && (original !== latest || !previous)) return null;
    const at = now();
    const duration = elapsed(current, at);
    const snapshots = items.map((item) => {
      const state = item.progress.getState();
      return { item, state, timing: endFocus(state, at) };
    });
    const results = snapshots.map(({ item, state, timing }) =>
      itemResult(item, { ...state, ...timing }),
    );
    const record: HistoryEntry = previous
      ? {
          ...previous,
          retries: [
            ...previous.retries,
            { results, durationMs: duration, completedAt: at },
          ],
        }
      : {
          id,
          documentId: plan.version.documentId,
          versionId: plan.version.id,
          ...settle(results, duration, at),
          retries: [],
        };
    const report = { plan: original?.plan ?? plan, ...record };
    lifecycle.setState({ status: "completed", report }, true);
    for (const { item, state, timing } of snapshots) {
      if (state.draft || state.composing || state.focusedAt !== null)
        item.progress.setState({ ...timing, draft: "", composing: false });
    }
    history.setState({
      records: original
        ? records.map((row) => (row.id === id ? record : row))
        : [...records, record],
      latest: report,
      forgetting: original
        ? forgetting
        : updateForgettingCounts(forgetting, primaryEvidence(record.settled)),
    });
    return report;
  }
  function discard() {
    if (!running() && lifecycle.getState().status !== "paused") return;
    lifecycle.setState({ status: "discarded" }, true);
    for (const item of items)
      item.progress.setState(item.progress.getInitialState(), true);
    completed.setState(0);
  }
  function submit() {
    const item = active.getState();
    return check(item, item.progress.getState().draft, true);
  }
  return {
    id,
    plan,
    snapshot,
    setVisible,
    focusedOccurrence: () => occurrence,
    takeFocusRequest: () => {
      const requested = focusPending;
      focusPending = false;
      return requested;
    },
    retry: original ? { number: original.retries.length + 1 } : null,
    lifecycle,
    history,
    finish,
    discard,
    pause,
    resume,
    items,
    positions,
    pieces,
    active,
    completed,
    focus,
    blur,
    check,
    submit,
    requestHint,
    reveal,
    assessCorrect,
  };
}

export type ActivePractice = ReturnType<typeof beginPractice>;
export type { Piece };

export function restorePractice(
  { plan, progress }: SavedPractice,
  now: () => number = Date.now,
  history = createHistory(),
) {
  Object.freeze(plan.version);
  const { id } = progress;
  const primary = progress.primary
    ? {
        ...progress.primary,
        id,
        documentId: plan.version.documentId,
        versionId: plan.version.id,
      }
    : null;
  const original = primary ? { ...primary, id, plan } : null;
  if (primary && original)
    history.setState({
      records: [primary],
      latest: original,
      forgetting: updateForgettingCounts(
        new Map(),
        primaryEvidence(primary.settled),
      ),
    });
  const byKey = new Map(plan.items.map((item) => [item.key, item]));
  const items = progress.items.map(({ key }) => {
    const item = byKey.get(key);
    if (!item) throw new Error("Missing Session Item");
    return item;
  });
  return beginRound({ ...plan, items }, now, history, original, progress);
}
