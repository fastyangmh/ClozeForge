import { createStore, type StoreApi } from "zustand";
import type { PracticeSession } from "../../domain/cloze/practice";
import { grade } from "../../domain/learning/grade";

type Progress = { draft: string; result: "correct" | "retry" | null };
type SessionItem = {
  number: number;
  answer: string;
  progress: StoreApi<Progress>;
};
type Piece = { start: number; end: number; first: boolean; item: SessionItem };

export function beginPractice(plan: PracticeSession) {
  const pieces = new Map<number, Piece[]>();
  let positions = 0;
  const items = plan.items.map(({ answer, occurrences }, index) => {
    const progress = createStore<Progress>(() => ({ draft: "", result: null }));
    const item = { number: index + 1, answer, progress };
    positions += occurrences.length;
    for (const { spans } of occurrences) {
      spans.forEach(({ nodeOffset, start, end }, part) => {
        const list = pieces.get(nodeOffset) ?? [];
        list.push({ start, end, first: part === 0, item });
        pieces.set(nodeOffset, list);
      });
    }
    return item;
  });
  for (const list of pieces.values()) list.sort((a, b) => a.start - b.start);
  const first = items[0];
  if (!first) throw new Error("Practice requires at least one item");
  const active = createStore<SessionItem>(() => first);

  function submit() {
    const { answer, progress } = active.getState();
    const { draft, result } = progress.getState();
    if (result === "correct" || !draft.trim()) return;
    const correct = grade(answer, draft);
    progress.setState({
      result: correct ? "correct" : "retry",
      draft: correct ? "" : draft,
    });
  }
  return { plan, items, positions, pieces, active, submit };
}

export type ActivePractice = ReturnType<typeof beginPractice>;
export type { Piece };
