import {
  redrawPractice,
  type PracticeSession,
} from "../../domain/cloze/practice";
import { practiceSeed } from "../../infrastructure/random";

export function startFresh(
  plan: PracticeSession,
  onStart: (plan: PracticeSession) => void,
) {
  const next = redrawPractice(plan, practiceSeed());
  if (next) onStart(next);
}
