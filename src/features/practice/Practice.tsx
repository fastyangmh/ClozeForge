import { createStore, useStore } from "zustand";
import type { Labels } from "../../app/preferences";
import { Button } from "../../app/ui/Button";
import type { PracticeSession } from "../../domain/cloze/practice";
import { grade } from "../../domain/learning/grade";
import { renderMarkdown } from "./Markdown";

type Progress = { draft: string; result: "correct" | "retry" | null };

export function beginPractice(plan: PracticeSession) {
  const progress = createStore<Progress>(() => ({ draft: "", result: null }));
  return { plan, progress };
}

type ActivePractice = ReturnType<typeof beginPractice>;

export function Practice({
  session,
  t,
}: {
  session: ActivePractice;
  t: Labels;
}) {
  const { plan, progress } = session;
  const { answer, occurrence } = plan.item;
  const result = useStore(progress, (state) => state.result);
  const empty = useStore(progress, (state) => !state.draft.trim());
  const solved = result === "correct";

  return (
    <form
      className="mt-6 rounded-2xl border border-line bg-panel"
      onSubmit={(event) => {
        event.preventDefault();
        const { draft } = progress.getState();
        if (!solved && draft.trim()) {
          const correct = grade(answer, draft);
          progress.setState({
            result: correct ? "correct" : "retry",
            draft: correct ? "" : draft,
          });
        }
      }}
    >
      <article className="space-y-5 p-6 leading-8 wrap-anywhere sm:p-10">
        {renderMarkdown(
          plan.tree,
          (node) => {
            const span = occurrence.spans.find(
              (piece) => piece.nodeOffset === node.position?.start.offset,
            );
            if (!span) return node.value;
            return (
              <>
                {node.value.slice(0, span.start)}
                {solved ? (
                  <mark className="rounded bg-accent px-2 font-medium text-primary">
                    {node.value.slice(span.start, span.end)}
                  </mark>
                ) : (
                  span === occurrence.spans[0] && (
                    <input
                      aria-label={t.answer}
                      aria-invalid={result === "retry"}
                      aria-describedby="feedback"
                      defaultValue={progress.getState().draft}
                      autoComplete="off"
                      spellCheck={false}
                      autoCapitalize="off"
                      className="mx-1 scroll-mb-36 w-36 max-w-full rounded-md border border-primary bg-background px-2 py-1 font-normal aria-invalid:border-red-500"
                      onChange={(event) => {
                        progress.setState({
                          draft: event.target.value,
                          result: null,
                        });
                      }}
                    />
                  )
                )}
                {node.value.slice(span.end)}
              </>
            );
          },
          t.task,
        )}
      </article>
      <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-4 rounded-b-2xl border-t border-line bg-panel p-5">
        <span id="feedback" role="status" className="font-medium">
          {result && t[result]}
        </span>
        {!solved && (
          <Button type="submit" disabled={empty}>
            {t.check}
          </Button>
        )}
      </div>
    </form>
  );
}
