import { privateInput } from "../../app/ui/privateInput";
import {
  Eye,
  BadgeCheck,
  Check,
  CircleDashed,
  CircleX,
  Lightbulb,
  Pencil,
} from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { useStore } from "zustand";
import { useShallow } from "zustand/react/shallow";
import type { Labels } from "../../app/preferences";
import { Button } from "../../app/ui/Button";
import { isMultiline, type ActivePractice, type Piece } from "./session";

type AnswerField = HTMLInputElement | HTMLTextAreaElement;
const outcomeIcons = {
  forgotten: Eye,
  selfAssessed: BadgeCheck,
  recalled: Check,
  assisted: Lightbulb,
};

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
  const input = useRef<AnswerField>(null);
  const multiline = isMultiline(item);
  const Field = multiline ? "textarea" : "input";
  const clueId = useId();

  const { progress } = item;
  const state = useStore(
    progress,
    useShallow(
      ({ draft, outcome, composing, incorrect, hints, revealedFrom }) =>
        isFirstSpan || outcome !== "unanswered"
          ? {
              draft: multiline ? draft : undefined,
              outcome,
              composing,
              incorrect,
              hints,
              revealedFrom,
            }
          : null,
    ),
  );
  // A Word can appear thousands of times. Sync the input values without
  // rerendering each occurrence or moving the active caret.
  useLayoutEffect(() => {
    const field = input.current;
    if (!(field instanceof HTMLInputElement)) return;
    const mirror = (draft: string) => {
      if (field.value !== draft) field.value = draft;
    };
    mirror(progress.getState().draft);
    return progress.subscribe((next, previous) => {
      if (next.draft !== previous.draft) mirror(next.draft);
    });
  }, [progress, state?.outcome]);

  // Keep multiline fields controlled so their height is measured after the
  // browser commits the value, including Firefox composition and newlines.
  useLayoutEffect(() => {
    const field = input.current;
    if (
      !(field instanceof HTMLTextAreaElement) ||
      window.CSS?.supports?.("field-sizing", "content")
    )
      return;
    field.style.height = "auto";
    field.style.height =
      field.scrollHeight + field.offsetHeight - field.clientHeight + "px";
  }, [state?.draft]);
  if (!state) return null;
  const { incorrect, hints } = state;
  if (state.outcome !== "unanswered") {
    const forgotten = state.outcome === "forgotten";
    const Icon = outcomeIcons[state.outcome];
    return (
      <>
        <mark className="rounded bg-accent font-medium text-primary">
          {text}
          {piece.isLastSpan && (
            <Icon
              className="inline"
              aria-label={
                state.outcome === "recalled" ? t.correct : t[state.outcome]
              }
              size={16}
            />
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
              onKeyDown={(event) => {
                if (event.key === "Enter" && event.repeat)
                  event.preventDefault();
              }}
              onClick={() => session.assessCorrect(item)}
            >
              {t.markCorrect}
            </Button>
          )}
      </>
    );
  }
  const tabIndex = piece.occurrenceIndex === 0 ? 0 : -1;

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
  function accept(field: AnswerField, explicit = false) {
    if (
      session.check(item, field.value, explicit) &&
      field === document.activeElement
    )
      move(field, item.number, 1, true);
  }
  return (
    <span
      data-blank
      className={
        "mx-1 my-1.5 inline-flex max-w-full flex-col align-middle " +
        (multiline
          ? "w-[min(36rem,calc(100%-2rem))] in-[table]:min-w-64"
          : "w-56")
      }
    >
      <span className="flex items-center gap-1">
        <span className="group relative inline-flex min-w-0 flex-1 items-center">
          <Field
            ref={(node: AnswerField | null) => {
              input.current = node;
            }}
            rows={multiline ? 1 : undefined}
            aria-keyshortcuts={
              multiline ? "Control+Enter Meta+Enter" : undefined
            }
            data-item={item.number}
            data-occurrence={piece.occurrenceIndex}
            tabIndex={tabIndex}
            aria-label={
              session.items.length === 1
                ? t.answer
                : t.answer + " " + item.number
            }
            aria-invalid={incorrect}
            aria-describedby={
              [incorrect && "retry-description", hints.clue && clueId]
                .filter(Boolean)
                .join(" ") || undefined
            }
            value={state.draft}
            {...privateInput}
            autoCapitalize="off"
            className="resize-none [&:is(textarea)]:[field-sizing:content] scroll-mb-52 w-full min-w-0 rounded-md border border-primary bg-background pr-8 pl-2 py-1 font-normal aria-invalid:border-red-500"
            onFocus={() => session.focus(item, piece.occurrenceIndex)}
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
              } else if (
                event.key === "Enter" &&
                (!multiline || event.ctrlKey || event.metaKey)
              ) {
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
                  incorrect: false,
                });
              } else accept(event.currentTarget);
            }}
          />
          <span
            aria-hidden
            className="pointer-events-none absolute right-2 text-muted"
          >
            {incorrect ? (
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
          tabIndex={tabIndex}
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
          tabIndex={tabIndex}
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
    ...root.querySelectorAll<AnswerField>('[data-item][tabindex="0"]'),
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
