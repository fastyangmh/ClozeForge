import { useState } from "react";
import type { Labels } from "../../app/preferences";
import { Button } from "../../app/ui/Button";
import type { PracticeSession } from "../../domain/cloze/practice";
import { grade } from "../../domain/learning/grade";
import { renderMarkdown } from "./Markdown";

export function Practice({
  session,
  t,
}: {
  session: PracticeSession;
  t: Labels;
}) {
  const { answer, occurrence } = session.item;
  const [draft, setDraft] = useState("");
  const [result, setResult] = useState<"correct" | "retry" | null>(null);
  const solved = result === "correct";

  return (
    <form
      className="mt-6 rounded-2xl border border-line bg-panel"
      onSubmit={(event) => {
        event.preventDefault();
        if (!solved && draft.trim())
          setResult(grade(answer, draft) ? "correct" : "retry");
      }}
    >
      <article className="space-y-5 p-6 leading-8 wrap-anywhere sm:p-10">
        {renderMarkdown(session.tree, (node) => {
          if (node.position?.start.offset !== occurrence.nodeOffset)
            return node.value;
          return (
            <>
              {node.value.slice(0, occurrence.start)}
              {solved ? (
                <mark className="rounded bg-accent px-2 font-medium text-primary">
                  {answer}
                </mark>
              ) : (
                <input
                  aria-label={t.answer}
                  aria-invalid={result === "retry"}
                  aria-describedby="feedback"
                  value={draft}
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="off"
                  className="mx-1 w-36 max-w-full rounded-md border border-primary bg-background px-2 py-1 font-normal aria-invalid:border-red-500"
                  onChange={(event) => {
                    setDraft(event.target.value);
                    setResult(null);
                  }}
                />
              )}
              {node.value.slice(occurrence.end)}
            </>
          );
        })}
      </article>
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line p-5">
        <span id="feedback" role="status" className="font-medium">
          {result && t[result]}
        </span>
        {!solved && (
          <Button type="submit" disabled={!draft.trim()}>
            {t.check}
          </Button>
        )}
      </div>
    </form>
  );
}
