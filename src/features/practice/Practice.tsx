import { practiceSeed } from "../../infrastructure/random";
import {
  redrawPractice,
  type PracticeSession,
} from "../../domain/cloze/practice";
import {
  RotateCcw,
  Shuffle,
  Check,
  CircleDashed,
  Pencil,
  CircleX,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Fragment, useLayoutEffect, useRef } from "react";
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
  const { item, isFirstSpan } = piece;

  const state = useStore(item.progress, (value) =>
    isFirstSpan || value.result === "correct" ? value : null,
  );
  if (!state) return null;
  const { draft, result } = state;
  if (result === "correct")
    return (
      <mark className="rounded bg-accent font-medium text-primary">
        {text}
        {piece.isLastSpan && <Check className="inline" aria-hidden size={16} />}
      </mark>
    );

  function accept(field: HTMLInputElement, explicit = false) {
    if (
      session.check(item, field.value, explicit) &&
      field === document.activeElement
    )
      move(field, item.number, 1, true);
  }
  return (
    <span className="group relative mx-1 my-1.5 inline-flex w-36 max-w-full items-center align-middle">
      <input
        data-item={item.number}
        tabIndex={piece.isFirstOccurrence ? 0 : -1}
        aria-label={
          session.items.length === 1 ? t.answer : t.answer + " " + item.number
        }
        aria-invalid={result === "retry"}
        aria-describedby={result === "retry" ? "retry-description" : undefined}
        value={draft}
        autoComplete="off"
        spellCheck={false}
        autoCapitalize="off"
        className="scroll-mb-52 w-full min-w-0 rounded-md border border-primary bg-background pr-8 pl-2 py-1 font-normal aria-invalid:border-red-500"
        onFocus={() => session.active.setState(item, true)}
        onBlur={() => {
          if (item.progress.getState().composing)
            item.progress.setState({ composing: false });
        }}
        onCompositionStart={() => {
          item.progress.setState({ composing: true });
        }}
        onCompositionEnd={(event) => {
          item.progress.setState({ composing: false });
          accept(event.currentTarget);
        }}
        onKeyDown={(event) => {
          if (
            item.progress.getState().composing ||
            event.nativeEvent.isComposing ||
            event.keyCode === 229
          )
            return;
          if (event.key === "Escape") {
            event.currentTarget.blur();
          } else if (
            event.key === "Tab" &&
            move(
              event.currentTarget,
              item.number,
              event.shiftKey ? -1 : 1,
              false,
            )
          ) {
            event.preventDefault();
          } else if (event.key === "Enter") {
            event.preventDefault();
            accept(event.currentTarget, true);
          }
        }}
        onChange={(event) => {
          if (
            item.progress.getState().composing ||
            (event.nativeEvent as InputEvent).isComposing
          ) {
            item.progress.setState({
              draft: event.currentTarget.value,
              result: null,
            });
          } else accept(event.currentTarget);
        }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute right-2 text-muted"
      >
        {result === "retry" ? (
          <CircleX size={16} />
        ) : (
          <>
            <CircleDashed size={16} className="group-focus-within:hidden" />
            <Pencil size={16} className="hidden group-focus-within:block" />
          </>
        )}
      </span>
    </span>
  );
}

function move(
  origin: HTMLElement,
  current: number,
  direction: 1 | -1,
  wrap: boolean,
) {
  const root = origin.closest("[data-practice]");
  if (!root) return false;
  const fields = [
    ...root.querySelectorAll<HTMLInputElement>(
      'input[data-item][tabindex="0"]',
    ),
  ];
  if (direction === -1) fields.reverse();
  const target =
    fields.find(
      (field) => (Number(field.dataset.item) - current) * direction > 0,
    ) ??
    (wrap
      ? fields.find((field) => Number(field.dataset.item) !== current)
      : undefined);
  if (!target) return false;
  target.focus({ preventScroll: true });
  // Resolving repeated Occurrences can shrink the note above the next input.
  queueMicrotask(() => {
    if (target === document.activeElement)
      target.scrollIntoView?.({ block: "center" });
  });
  return true;
}

function Feedback({ session, t }: Props) {
  const completed = useStore(session.completed);
  const { progress, number } = useStore(session.active);
  const canNavigate = session.items.length - completed > 1;
  const errors = useStore(progress, (state) => state.errors);
  const result = useStore(progress, (state) => state.result);
  const disabled = useStore(
    progress,
    (state) => state.composing || !state.draft.trim(),
  );
  const bar = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const input = document.activeElement;
    if (
      !bar.current ||
      !(input instanceof HTMLInputElement) ||
      !bar.current.parentElement?.contains(input)
    )
      return;
    const overlap =
      input.getBoundingClientRect().bottom +
      8 -
      bar.current.getBoundingClientRect().top;
    if (overlap > 0) window.scrollBy(0, overlap);
  }, [result, number, completed, errors, t]);
  return (
    <footer
      ref={bar}
      className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-b-2xl border-t border-line bg-panel px-4 py-3"
    >
      <div className="flex items-center gap-2 text-sm tabular-nums">
        {canNavigate && (
          <Button
            size="icon"
            variant="ghost"
            aria-label={t.previous}
            onClick={(event) => move(event.currentTarget, number, -1, true)}
          >
            <ChevronLeft aria-hidden />
          </Button>
        )}
        <progress
          aria-label={t.progress}
          className="h-2 w-20 accent-primary"
          value={completed}
          max={session.items.length}
        />
        {completed} / {session.items.length}
        {canNavigate && (
          <Button
            size="icon"
            variant="ghost"
            aria-label={t.next}
            onClick={(event) => move(event.currentTarget, number, 1, true)}
          >
            <ChevronRight aria-hidden />
          </Button>
        )}
      </div>
      <span hidden id="retry-description">
        {t.retry}
      </span>
      <div className="text-sm">
        <span role="status" className="font-medium">
          {result && t[result]}
        </span>
        {result === "retry" && (
          <div className="text-xs text-muted">
            {t.errors} {errors}
          </div>
        )}
      </div>
      {result !== "correct" && (
        <Button onClick={session.submit} disabled={disabled}>
          {t.check}
        </Button>
      )}
    </footer>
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
    <div data-practice className="mt-6 rounded-2xl border border-line bg-panel">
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
    </div>
  );
}
