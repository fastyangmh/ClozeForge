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
  result: "correct" | "retry" | null;
};
type SessionItem = {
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

export function beginPractice(
  plan: PracticeSession,
  now: () => number = Date.now,
) {
  const pieces = new Map<number, Piece[]>();
  let positions = 0;
  const items = plan.items.map(({ answer, occurrences }, index) => {
    const progress = createStore<Progress>(() => ({
      draft: "",
      ...newResponse(),
      result: null,
      composing: false,
      revealedFrom: 0,
    }));
    const item = { number: index + 1, answer, progress };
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
    const { outcome, hints, composing } = item.progress.getState();
    if (outcome !== "unanswered" || composing || hints.exhausted) return;
    item.progress.setState({ hints: nextHint(item.answer, hints, at) });
  }
  function focus(item: SessionItem) {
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
    const { progress, answer } = item;
    const state = progress.getState();
    if (state.outcome !== "unanswered" || state.composing) return false;
    const correct = grade(answer, draft, plan.grading);
    if (!correct && !(explicit && draft.trim())) {
      progress.setState({ draft, result: null });
      return false;
    }
    progress.setState({
      ...recordAttempt(state, now(), correct),
      result: correct ? "correct" : "retry",
      draft: correct ? "" : draft,
    });
    if (correct) completed.setState((n) => n + 1);
    return correct;
  }
  function reveal(item: SessionItem, occurrenceIndex = 0) {
    const state = item.progress.getState();
    if (state.composing) return;
    const next = revealAnswer(state, now());
    if (!next) return;
    active.setState(item, true);
    item.progress.setState({
      ...next,
      draft: "",
      result: null,
      revealedFrom: occurrenceIndex,
    });
    completed.setState((n) => n + 1);
  }
  function assessCorrect(item: SessionItem) {
    const next = selfAssess(item.progress.getState(), now());
    if (!next) return;
    active.setState(item, true);
    item.progress.setState(next);
  }
  function submit() {
    const item = active.getState();
    return check(item, item.progress.getState().draft, true);
  }
  return {
    plan,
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
