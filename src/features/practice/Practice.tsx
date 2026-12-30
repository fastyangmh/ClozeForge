import type { Workspace } from "../../app/workspace";
import { FreshDraw } from "./Analysis";
import type { PracticeSession } from "../../domain/cloze/practice";
import { RotateCcw, ChevronLeft, ChevronRight } from "lucide-react";
import { InlineAnswer, move } from "./InlineAnswer";
import { Fragment, useEffect, useLayoutEffect, useRef } from "react";
import { useStore } from "zustand";
import type { Labels } from "../../app/preferences";
import { Button } from "../../app/ui/Button";
import { renderMarkdown } from "./Markdown";
import { isMultiline, type ActivePractice } from "./session";

type Props = { session: ActivePractice; t: Labels };

function AnswerKeys({ session, t }: Props) {
  const multiline = useStore(session.active, isMultiline);
  return (
    <p className="px-6 pt-4 text-sm text-muted sm:px-10">
      {multiline ? t.sentenceKeys : t.wordKeys}
    </p>
  );
}

function Feedback({ session, t }: Props) {
  const completed = useStore(session.completed);
  const { progress, number } = useStore(session.active);

  const hints = useStore(progress, (state) => state.hints);
  const outcome = useStore(progress, (state) => state.outcome);
  const canNavigate =
    session.items.length - completed > (outcome === "unanswered" ? 1 : 0);
  const last = hints.events.at(-1);
  const errors = useStore(progress, (state) => state.errors);
  const incorrect = useStore(progress, (state) => state.incorrect);
  const disabled = useStore(
    progress,
    (state) => state.composing || !state.draft.trim(),
  );
  const bar = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const footer = bar.current;
    if (!footer) return;
    const viewport = window.visualViewport;
    function keepVisible() {
      if (!footer) return;
      const input = document.activeElement;
      const editing =
        (input instanceof HTMLInputElement ||
          input instanceof HTMLTextAreaElement) &&
        footer.parentElement?.contains(input);
      const top = viewport?.offsetTop ?? 0;
      const height = viewport?.height ?? window.innerHeight;
      // A touch keyboard can shrink just the visual viewport, leaving the
      // layout viewport and sticky footer underneath the keyboard.
      const inset =
        editing && viewport?.scale === 1
          ? Math.max(0, window.innerHeight - height - top)
          : 0;
      footer.style.bottom = inset + "px";
      footer.style.maxHeight = Math.floor(height * 0.45) + "px";
      if (!editing) return;
      const blank = input.closest("[data-blank]") ?? input;
      const limit = Math.min(footer.getBoundingClientRect().top, top + height);
      const frame = blank.getBoundingClientRect();
      const rect =
        frame.height + 16 < limit - top ? frame : input.getBoundingClientRect();
      if (rect.bottom + 8 > limit) window.scrollBy(0, rect.bottom + 8 - limit);
      else if (rect.top < top + 8) window.scrollBy(0, rect.top - top - 8);
    }
    keepVisible();
    window.addEventListener("resize", keepVisible);
    viewport?.addEventListener("resize", keepVisible);
    document.addEventListener("focusin", keepVisible);
    return () => {
      window.removeEventListener("resize", keepVisible);
      viewport?.removeEventListener("resize", keepVisible);
      document.removeEventListener("focusin", keepVisible);
    };
  }, [incorrect, number, completed, errors, hints, t]);
  return (
    <footer
      ref={bar}
      className="sticky bottom-0 z-10 flex flex-wrap overflow-y-auto items-center justify-between gap-2 rounded-b-2xl border-t border-line bg-panel px-4 py-3"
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
          {outcome === "recalled"
            ? t.correct
            : outcome === "unanswered"
              ? incorrect && t.retry
              : t[outcome]}
        </span>
        {last && (
          <div className="text-xs text-muted" aria-live="polite">
            {t.hintInfo({
              count: hints.events.length,
              level: last.level,
              length: hints.length,
            })}
          </div>
        )}
        {incorrect && (
          <div className="text-xs text-muted">
            {t.errors} {errors}
          </div>
        )}
      </div>
      {outcome === "unanswered" && (
        <Button onClick={session.submit} disabled={disabled}>
          {t.check}
        </Button>
      )}
    </footer>
  );
}

export function confirmDiscard(session: ActivePractice, t: Labels) {
  const status = session.lifecycle.getState().status;
  if (status === "discarded" || status === "completed") return true;
  if (!window.confirm(session.retry ? t.confirmDiscardRound : t.confirmDiscard))
    return false;
  session.discard();
  return true;
}

export function Practice({
  references,
  session,
  t,
  onStart,
  prepareDraw,
}: Props & {
  prepareDraw: Workspace["prepareDraw"];
  references: Workspace["references"];
  onStart: (plan: PracticeSession) => void;
}) {
  const { plan } = session;
  const status = useStore(session.lifecycle, (state) => state.status);
  useEffect(() => () => session.blur(session.active.getState()), [session]);
  useEffect(() => {
    if (status !== "inProgress" || !session.takeFocusRequest()) return;
    const { number } = session.active.getState();
    const field =
      document.querySelector<HTMLElement>(
        '[data-item="' +
          number +
          '"][data-occurrence="' +
          session.focusedOccurrence() +
          '"], [data-assess="' +
          number +
          '"]',
      ) ?? document.querySelector<HTMLElement>("[data-practice] [data-item]");
    field?.focus({ preventScroll: true });
    field?.scrollIntoView?.({ block: "center" });
  }, [status, session]);
  const discard = (
    <Button
      variant="ghost"
      onClick={() => {
        if (confirmDiscard(session, t))
          location.hash = session.retry ? "/report" : "/library";
      }}
    >
      {t.discard}
    </Button>
  );
  if (status === "discarded") return <p>{t.emptyPractice}</p>;
  if (status === "paused")
    return (
      <section className="mt-6 rounded-2xl border border-line bg-panel p-6">
        <p className="mb-4 font-medium">{t.paused}</p>
        <Button onClick={session.resume}>{t.resume}</Button>
        {discard}
      </section>
    );
  if (status === "completed")
    return (
      <p>
        {t.completed}{" "}
        <a className="text-primary underline" href="#/report">
          {t.report}
        </a>
      </p>
    );
  return (
    <div data-practice className="mt-6 rounded-2xl border border-line bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 text-sm font-medium text-muted">
        <div className="flex flex-wrap gap-x-4 px-2">
          <span>{t.itemCount(session.items.length)}</span>
          <span>{t.positionCount(session.positions)}</span>
        </div>
        {session.retry ? (
          <strong className="px-2 text-primary">
            {t.retryRound} {session.retry.number}
          </strong>
        ) : (
          <div className="flex flex-wrap">
            <Button variant="ghost" size="sm" onClick={() => onStart(plan)}>
              <RotateCcw aria-hidden />
              {t.replay}
            </Button>
            <FreshDraw
              prepareDraw={prepareDraw}
              key={session.id}
              compact
              plan={plan}
              onStart={onStart}
              t={t}
            />
          </div>
        )}
      </div>
      {!session.retry && plan.review && (
        <p className="px-6 pt-4 text-sm font-semibold text-primary sm:px-10">
          {t.reviewMix(
            plan.review.count,
            plan.items.length - plan.review.count,
          )}
        </p>
      )}
      {!session.retry && plan.shortfall && (
        <p className="px-6 pt-4 text-sm text-muted sm:px-10">
          {t.shortfall(plan.items.length, plan.target)} {t[plan.shortfall]}
        </p>
      )}
      {plan.items.some(isMultiline) && <AnswerKeys session={session} t={t} />}
      <article
        key={session.id}
        className="space-y-5 p-6 leading-8 wrap-anywhere sm:p-10"
      >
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
              if ("delimiter" in piece) return before;
              return (
                <Fragment key={piece.start}>
                  {before}
                  <InlineAnswer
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
          t,
          references,
        )}
      </article>
      <Feedback session={session} t={t} />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-4">
        {discard}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={session.pause}>
            {t.pause}
          </Button>
          <Button
            onClick={() => {
              if (session.finish()) location.hash = "/report";
            }}
          >
            {session.retry ? t.finishRound : t.finish}
          </Button>
        </div>
      </div>
    </div>
  );
}
