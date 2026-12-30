import {
  Eye,
  BadgeCheck,
  Check,
  CircleDashed,
  CircleX,
  Lightbulb,
  Pencil,
} from "lucide-react";
import { useId, useRef } from "react";
import { useStore } from "zustand";
import type { Labels } from "../../app/preferences";
import { Button } from "../../app/ui/Button";
import type { ActivePractice, Piece } from "./session";

export function InlineAnswer({
  piece,
  text,
  session,
  t,
}: {
  session: ActivePractice;
  t: Labels;
  piece: Piece;
  text: string;
}) {
  const { item, isFirstSpan } = piece;
  const input = useRef<HTMLInputElement>(null);
  const clueId = useId();

  const state = useStore(item.progress, (value) =>
    isFirstSpan || value.outcome !== "unanswered" ? value : null,
  );
  if (!state) return null;
  const { draft, result, hints } = state;
  if (state.outcome === "forgotten" || state.outcome === "selfAssessed") {
    const forgotten = state.outcome === "forgotten";
    const Icon = forgotten ? Eye : BadgeCheck;
    return (
      <>
        <mark className="rounded bg-accent font-medium text-primary">
          {text}
          {piece.isLastSpan && (
            <Icon className="inline" aria-label={t[state.outcome]} size={16} />
          )}
        </mark>
        {forgotten &&
          piece.isLastSpan &&
          piece.occurrenceIndex === state.revealedFrom && (
            <Button
              data-assess={item.number}
              size="sm"
              variant="outline"
              className="mx-1 my-1.5 scroll-mb-52"
              onClick={() => session.assessCorrect(item)}
            >
              {t.markCorrect}
            </Button>
          )}
      </>
    );
  }
  if (result === "correct")
    return (
      <mark className="rounded bg-accent font-medium text-primary">
        {text}
        {piece.isLastSpan &&
          (state.outcome === "assisted" ? (
            <Lightbulb className="inline" aria-label={t.assisted} size={16} />
          ) : (
            <Check className="inline" aria-hidden size={16} />
          ))}
      </mark>
    );

  function reveal() {
    const article = input.current?.closest("article");
    session.reveal(item, piece.occurrenceIndex);
    queueMicrotask(() => {
      const assessment = article?.querySelector<HTMLButtonElement>(
        '[data-assess="' + item.number + '"]',
      );
      assessment?.focus();
      assessment?.scrollIntoView?.({ block: "center" });
    });
  }

  function hint() {
    session.requestHint(item, Date.now());
    input.current?.focus({ preventScroll: true });
  }
  function accept(field: HTMLInputElement, explicit = false) {
    if (
      session.check(item, field.value, explicit) &&
      field === document.activeElement
    )
      move(field, item.number, 1, true);
  }
  return (
    <span
      data-blank
      className="mx-1 my-1.5 inline-flex w-56 max-w-full flex-col align-middle"
    >
      <span className="flex items-center gap-1">
        <span className="group relative inline-flex min-w-0 flex-1 items-center">
          <input
            ref={input}
            data-item={item.number}
            tabIndex={piece.occurrenceIndex === 0 ? 0 : -1}
            aria-label={
              session.items.length === 1
                ? t.answer
                : t.answer + " " + item.number
            }
            aria-invalid={result === "retry"}
            aria-describedby={
              [result === "retry" && "retry-description", hints.clue && clueId]
                .filter(Boolean)
                .join(" ") || undefined
            }
            value={draft}
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="off"
            className="scroll-mb-52 w-full min-w-0 rounded-md border border-primary bg-background pr-8 pl-2 py-1 font-normal aria-invalid:border-red-500"
            onFocus={() => session.focus(item)}
            onBlur={() => session.blur(item)}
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
              const key = event.key.toLowerCase();
              if (
                event.altKey &&
                !event.ctrlKey &&
                !event.metaKey &&
                !event.shiftKey &&
                (key === "h" || key === "r") &&
                !event.getModifierState("AltGraph")
              ) {
                event.preventDefault();
                if (!event.repeat) {
                  if (key === "h") hint();
                  else reveal();
                }
              } else if (event.key === "Escape") {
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
        <Button
          size="icon"
          variant="ghost"
          aria-label={t.hint}
          title={t.hintKey}
          aria-keyshortcuts="Alt+H"
          tabIndex={piece.occurrenceIndex === 0 ? 0 : -1}
          disabled={hints.exhausted || state.composing}
          onClick={hint}
        >
          <Lightbulb aria-hidden />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label={t.reveal}
          title={t.revealKey}
          aria-keyshortcuts="Alt+R"
          tabIndex={piece.occurrenceIndex === 0 ? 0 : -1}
          disabled={state.composing}
          onClick={reveal}
        >
          <Eye aria-hidden />
        </Button>
      </span>
      {hints.clue && (
        <span
          id={clueId}
          className="mt-2 rounded bg-accent px-2 font-mono text-sm whitespace-pre-wrap wrap-anywhere text-primary"
        >
          {hints.clue}
        </span>
      )}
    </span>
  );
}

export function move(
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
