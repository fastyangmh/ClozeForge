import { practiceSeed } from "../../infrastructure/random";
import {
  redrawPractice,
  type PracticeSession,
} from "../../domain/cloze/practice";
import { RotateCcw, Shuffle } from "lucide-react";
import { Fragment } from "react";
import { useStore } from "zustand";
import type { Labels } from "../../app/preferences";
import { Button } from "../../app/ui/Button";
import { renderMarkdown } from "./Markdown";
import type { ActivePractice, Piece } from "./session";

type Props = { session: ActivePractice; t: Labels };

function Answer({
  piece,
  text,
  session,
  t,
}: Props & { piece: Piece; text: string }) {
  const { item, first } = piece;
  const state = useStore(item.progress, (value) =>
    first || value.result === "correct" ? value : null,
  );
  if (!state) return null;
  const { draft, result } = state;
  if (result === "correct")
    return (
      <mark className="rounded bg-accent font-medium text-primary">{text}</mark>
    );

  return (
    <input
      aria-label={
        session.items.length === 1 ? t.answer : t.answer + " " + item.number
      }
      aria-invalid={result === "retry"}
      aria-describedby={result === "retry" ? "retry-description" : undefined}
      value={draft}
      autoComplete="off"
      spellCheck={false}
      autoCapitalize="off"
      className="mx-1 my-1.5 scroll-mb-36 w-36 max-w-full rounded-md border border-primary bg-background px-2 py-1 font-normal aria-invalid:border-red-500"
      onFocus={() => session.active.setState(item, true)}
      onChange={(event) =>
        item.progress.setState({ draft: event.target.value, result: null })
      }
    />
  );
}

function Feedback({ session, t }: Props) {
  const { progress } = useStore(session.active);
  const result = useStore(progress, (state) => state.result);
  const empty = useStore(progress, (state) => !state.draft.trim());
  return (
    <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-4 rounded-b-2xl border-t border-line bg-panel p-5">
      <span hidden id="retry-description">
        {t.retry}
      </span>
      <span role="status" className="font-medium">
        {result && t[result]}
      </span>
      {result !== "correct" && (
        <Button type="submit" disabled={empty}>
          {t.check}
        </Button>
      )}
    </div>
  );
}

export function Practice({
  session,
  t,
  onStart,
}: Props & { onStart: (plan: PracticeSession) => void }) {
  const { plan } = session;
  function redraw() {
    const next = redrawPractice(plan, practiceSeed());
    if (next) onStart(next);
  }
  return (
    <form
      className="mt-6 rounded-2xl border border-line bg-panel"
      onSubmit={(event) => {
        event.preventDefault();
        session.submit();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 text-sm font-medium text-muted">
        <div className="flex flex-wrap gap-x-4 px-2">
          <span>{t.itemCount(session.items.length)}</span>
          <span>{t.positionCount(session.positions)}</span>
        </div>
        <div className="flex flex-wrap">
          <Button variant="ghost" size="sm" onClick={() => onStart(plan)}>
            <RotateCcw aria-hidden />
            {t.replay}
          </Button>
          <Button variant="ghost" size="sm" onClick={redraw}>
            <Shuffle aria-hidden />
            {t.redraw}
          </Button>
        </div>
      </div>
      <article className="space-y-5 p-6 leading-8 wrap-anywhere sm:p-10">
        {renderMarkdown(
          session.plan.tree,
          (node) => {
            const pieces = session.pieces.get(
              node.position?.start.offset ?? -1,
            );
            if (!pieces) return node.value;
            let cursor = 0;
            const parts = pieces.map((piece) => {
              const before = node.value.slice(cursor, piece.start);
              cursor = piece.end;
              return (
                <Fragment key={piece.start}>
                  {before}
                  <Answer
                    session={session}
                    t={t}
                    piece={piece}
                    text={node.value.slice(piece.start, piece.end)}
                  />
                </Fragment>
              );
            });
            return (
              <>
                {parts}
                {node.value.slice(cursor)}
              </>
            );
          },
          t.task,
        )}
      </article>
      <Feedback session={session} t={t} />
    </form>
  );
}
