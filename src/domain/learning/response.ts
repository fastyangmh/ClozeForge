import { recallOutcome, type HintHistory } from "./hints";

export type Attempt = { at: number; durationMs: number; correct: boolean };
export type PracticeOutcome =
  "unanswered" | "recalled" | "assisted" | "forgotten" | "selfAssessed";

export type ResponseState = {
  outcome: PracticeOutcome;
  revealedAt: number | null;
  assessedAt: number | null;
  attempts: readonly Attempt[];
  hints: HintHistory;
  errors: number;
  durationMs: number;
  focusedAt: number | null;
  focusedMsAtLastAttempt: number;
};

export function newResponse(): ResponseState {
  return {
    outcome: "unanswered",
    revealedAt: null,
    assessedAt: null,
    attempts: [],
    hints: { events: [], clue: "", length: 0, exhausted: false },
    errors: 0,
    durationMs: 0,
    focusedAt: null,
    focusedMsAtLastAttempt: 0,
  };
}

export function endFocus(state: ResponseState, at: number) {
  const elapsed =
    state.focusedAt === null ? 0 : Math.max(0, at - state.focusedAt);
  return { durationMs: state.durationMs + elapsed, focusedAt: null };
}

export function recordAttempt(
  state: ResponseState,
  at: number,
  correct: boolean,
): ResponseState {
  const { durationMs } = endFocus(state, at);
  const attempt = {
    at,
    correct,
    durationMs: durationMs - state.focusedMsAtLastAttempt,
  };
  return {
    ...state,
    outcome: correct ? recallOutcome(state.hints) : "unanswered",
    attempts: [...state.attempts, attempt],
    errors: state.errors + Number(!correct),
    durationMs,
    focusedMsAtLastAttempt: durationMs,
    focusedAt: correct || state.focusedAt === null ? null : at,
  };
}

export function revealAnswer(
  state: ResponseState,
  at: number,
): ResponseState | null {
  if (state.outcome !== "unanswered") return null;
  return {
    ...state,
    ...endFocus(state, at),
    outcome: "forgotten",
    revealedAt: at,
  };
}

export function selfAssess(
  state: ResponseState,
  at: number,
): ResponseState | null {
  if (state.outcome !== "forgotten") return null;
  return { ...state, outcome: "selfAssessed", assessedAt: at };
}
