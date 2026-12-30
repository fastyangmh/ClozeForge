import {
  itemResult,
  retrySummary,
  type RetryRound,
  updateForgettingCounts,
  settle,
  type Settlement,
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
  key: string;
  number: number;
  answer: string;
  progress: StoreApi<Progress>;
};
type Piece = {
  start: number;
  end: number;
  isFirstSpan: boolean;
  isLastSpan: boolean;
  occurrenceIndex: number;
  item: SessionItem;
};

type PracticeRecord = Settlement & { retries: readonly RetryRound[] };
export type CompletedSession = PracticeRecord & { plan: PracticeSession };
type Lifecycle =
  | { status: "paused"; durationMs: number }
  | { status: "inProgress"; since: number; durationMs: number }
  | { status: "completed"; report: CompletedSession }
  | { status: "discarded" };
export type PracticeHistory = {
  records: readonly PracticeRecord[];
  latest: CompletedSession | null;
  forgetting: ReadonlyMap<string, number>;
};
export function createHistory() {
  return createStore<PracticeHistory>(() => ({
    records: [],
    latest: null,
    forgetting: new Map(),
  }));
}
function elapsed(
  current: Extract<Lifecycle, { status: "inProgress" }>,
  at: number,
) {
  return current.durationMs + Math.max(0, at - current.since);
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
  const { remaining } = retrySummary(latest, latest.retries);
  if (!remaining.size) return null;
  const items = latest.plan.items.filter((item) => remaining.has(item.key));
  return beginRound({ ...latest.plan, items }, now, history, latest);
}

function beginRound(
  plan: PracticeSession,
  now: () => number,
  history: StoreApi<PracticeHistory>,
  original: CompletedSession | null,
) {
  const lifecycle = createStore<Lifecycle>(() => ({
    status: "inProgress",
    since: now(),
    durationMs: 0,
  }));
  const running = () => lifecycle.getState().status === "inProgress";
  const pieces = new Map<number, Piece[]>();
  let positions = 0;
  const items = plan.items.map(({ key, answer, occurrences }, index) => {
    const progress = createStore<Progress>(() => ({
      draft: "",
      ...newResponse(),
      incorrect: false,
      composing: false,
      revealedFrom: 0,
    }));
    const item = { key, number: index + 1, answer, progress };
    positions += occurrences.length;
    for (const [occurrenceIndex, { spans }] of occurrences.entries()) {
      spans.forEach(({ nodeOffset, start, end }, part) => {
        const list = pieces.get(nodeOffset) ?? [];
        list.push({
          start,
          end,
          isFirstSpan: part === 0,
          isLastSpan: part === spans.length - 1,
          occurrenceIndex,
          item,
        });
        pieces.set(nodeOffset, list);
      });
    }
    return item;
  });
  for (const list of pieces.values()) list.sort((a, b) => a.start - b.start);
  const first = items[0];
  if (!first) throw new Error("Practice requires at least one item");
  const active = createStore<SessionItem>(() => first);

  const completed = createStore<number>(() => 0);
  function requestHint(item: SessionItem, at: number) {
    if (!running()) return;
    const { outcome, hints, composing } = item.progress.getState();
    if (outcome !== "unanswered" || composing || hints.exhausted) return;
    item.progress.setState({ hints: nextHint(item.answer, hints, at) });
  }
  function focus(item: SessionItem) {
    if (!running()) return;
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
    const correct = grade(answer, draft, plan.grading);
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
    active.setState(item, true);
    item.progress.setState(next);
  }
  function pause() {
    const current = lifecycle.getState();
    if (current.status !== "inProgress") return;
    const at = now();
    blur(active.getState());
    lifecycle.setState(
      {
        status: "paused",
        durationMs: elapsed(current, at),
      },
      true,
    );
  }
  function resume() {
    const current = lifecycle.getState();
    if (current.status === "paused")
      lifecycle.setState(
        { status: "inProgress", durationMs: current.durationMs, since: now() },
        true,
      );
  }
  function finish() {
    const current = lifecycle.getState();
    if (current.status !== "inProgress") return null;
    const { latest, records, forgetting } = history.getState();
    const previous = original && records.at(-1);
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
    const record: PracticeRecord = previous
      ? {
          ...previous,
          retries: [
            ...previous.retries,
            { results, durationMs: duration, completedAt: at },
          ],
        }
      : { ...settle(results, duration, at), retries: [] };
    const report = { plan: original?.plan ?? plan, ...record };
    lifecycle.setState({ status: "completed", report }, true);
    for (const { item, state, timing } of snapshots) {
      if (state.draft || state.composing || state.focusedAt !== null)
        item.progress.setState({ ...timing, draft: "", composing: false });
    }
    history.setState({
      records: original
        ? [...records.slice(0, -1), record]
        : [...records, record],
      latest: report,
      forgetting: original
        ? forgetting
        : updateForgettingCounts(forgetting, record),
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
    plan,
    retryNumber: original ? original.retries.length + 1 : 0,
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
