import {
  nextHint,
  recallOutcome,
  type HintHistory,
} from "../../domain/learning/hints";
import { createStore, type StoreApi } from "zustand";
import type { PracticeSession } from "../../domain/cloze/practice";
import { grade } from "../../domain/learning/grade";

type Progress = {
  outcome: ReturnType<typeof recallOutcome> | null;
  hints: HintHistory;
  composing: boolean;
  errors: number;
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
  isFirstOccurrence: boolean;
  item: SessionItem;
};

export function beginPractice(plan: PracticeSession) {
  const pieces = new Map<number, Piece[]>();
  let positions = 0;
  const items = plan.items.map(({ answer, occurrences }, index) => {
    const progress = createStore<Progress>(() => ({
      draft: "",
      outcome: null,
      hints: { events: [], clue: "", length: 0, exhausted: false },
      result: null,
      errors: 0,
      composing: false,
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
          isFirstOccurrence: occurrenceIndex === 0,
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
    const { result, hints, composing } = item.progress.getState();
    if (result === "correct" || composing || hints.exhausted) return;
    item.progress.setState({ hints: nextHint(item.answer, hints, at) });
  }
  function check(item: SessionItem, draft: string, explicit = false) {
    const { progress, answer } = item;
    const { result, errors, hints } = progress.getState();
    if (result === "correct") return false;
    if (grade(answer, draft, plan.grading)) {
      progress.setState({
        result: "correct",
        outcome: recallOutcome(hints),
        draft: "",
      });
      completed.setState((n) => n + 1);
      return true;
    }
    if (explicit && draft.trim())
      progress.setState({ result: "retry", errors: errors + 1 });
    else progress.setState({ draft, result: null });
    return false;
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
    check,
    submit,
    requestHint,
  };
}

export type ActivePractice = ReturnType<typeof beginPractice>;
export type { Piece };
