import type { RevisionInput } from "../domain/cloze/revision";
import { defaultAmount } from "../domain/cloze/amount";
import type { RuleResult, RuleStages } from "../domain/cloze/rules";
import {
  canProduceType,
  selectionSettings,
  validReview,
} from "../domain/cloze/selection";
import { defaultGrading } from "../domain/learning/grade";
import { defaultStopWords } from "../domain/cloze/words";
import { defaultEligibility } from "../domain/document/eligibility";
// Load the worker with the app so starting practice needs no network requests.
import AnalysisWorker from "./analysis.worker?worker&inline";
import type {
  AnalysisRequest,
  AnalysisReply,
  PracticeInput,
} from "./analysis-task";

export class RuleFailure extends Error {
  constructor(
    readonly index: number,
    readonly results: RuleResult[],
    readonly kind: "timeout" | "execution" | "syntax",
  ) {
    super(kind === "timeout" ? "Regex timed out" : "Rule execution failed");
    this.name = kind === "timeout" ? "RuleTimeout" : "RuleFailure";
  }
}

// Each job has a fresh worker. The parent owns the timer so even a blocked
// JavaScript regex cannot delay its own cancellation.
async function request(job: AnalysisRequest, signal: AbortSignal) {
  signal.throwIfAborted();
  const worker = new AnalysisWorker({ name: "ClozeForge analysis" });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel: (() => void) | undefined;
  try {
    return await new Promise<AnalysisReply>((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
      let running: number | null = null;
      const completed: RuleResult[] = [];
      const fail = () =>
        reject(
          running === null
            ? new Error("Analysis failed")
            : new RuleFailure(running, completed, "execution"),
        );
      worker.onmessage = ({ data }: MessageEvent<AnalysisReply>) => {
        clearTimeout(timer);
        if (data?.kind === "failed") {
          fail();
          return;
        }
        if (data?.kind !== "rule") {
          resolve(data);
          return;
        }
        const { index } = data;
        if (index === null) {
          if (running !== null && data.result) completed[running] = data.result;
          running = null;
          return;
        }
        running = index;
        if (
          !Number.isSafeInteger(index) ||
          index < 0 ||
          (job.kind !== "backup" && !job.input.settings.rules?.[index]?.enabled)
        ) {
          reject(new Error("Unexpected rule progress"));
          return;
        }
        timer = setTimeout(
          () => reject(new RuleFailure(index, completed, "timeout")),
          1500,
        );
      };
      worker.onerror = worker.onmessageerror = fail;
      if (job.kind === "backup" && typeof job.text !== "string")
        worker.postMessage(job, [job.text]);
      else worker.postMessage(job);
    });
  } finally {
    if (cancel) signal.removeEventListener("abort", cancel);
    clearTimeout(timer);
    worker.onmessage = null;
    worker.terminate();
  }
}

function sameSettings<T extends object>(expected: T, actual: T) {
  for (const key in expected) if (expected[key] !== actual?.[key]) return false;
  return true;
}

export async function analyzeCandidates(
  input: Omit<PracticeInput, "seed">,
  signal: AbortSignal,
) {
  const reply = await request({ kind: "candidates", input }, signal);
  signal.throwIfAborted();
  if (reply.kind !== "candidates") throw new Error("Candidate analysis failed");
  return reply;
}

export async function analyzeDocument(
  input: PracticeInput,
  signal: AbortSignal,
  report?: (results: RuleResult[], stages: RuleStages | null) => void,
) {
  const reply = await request({ kind: "practice", input }, signal);
  if (reply.kind !== "practice") throw new Error("Analysis failed");
  const { plan } = reply;
  signal.throwIfAborted();
  const rules = input.settings.rules ?? [];
  const { results } = reply;
  if (
    results.length !== rules.length ||
    results.some((result, index) =>
      rules[index]?.enabled
        ? result.error
          ? plan !== null
          : !Number.isSafeInteger(result.count) || result.count! < 0
        : result.count !== null,
    )
  )
    throw new Error("Incomplete rule evaluation");
  report?.(results, reply.stages);
  if (plan === null) return null;
  const { version } = input.document;
  if (
    plan.version.id !== version.id ||
    plan.version.documentId !== version.documentId ||
    plan.version.revision !== version.revision ||
    plan.version.source !== version.source ||
    !sameSettings(selectionSettings(input.settings), plan) ||
    !sameSettings(input.settings.amount ?? defaultAmount, plan.amount) ||
    !Number.isSafeInteger(plan.target) ||
    plan.target < 1 ||
    plan.ignoredKeys.length !== (input.settings.ignoredKeys?.length ?? 0) ||
    plan.ignoredKeys.some(
      (key, index) => key !== input.settings.ignoredKeys?.[index],
    ) ||
    plan.rules.length !== rules.length ||
    rules.some((rule, index) => !sameSettings(rule, plan.rules[index]!)) ||
    plan.seed !== input.seed ||
    !Number.isSafeInteger(plan.engineVersion) ||
    plan.engineVersion < 1 ||
    !Number.isFinite(plan.percentage) ||
    !sameSettings(
      input.settings.eligibility ?? defaultEligibility,
      plan.eligibility,
    ) ||
    !sameSettings(
      input.settings.stopWords ?? defaultStopWords,
      plan.stopWords,
    ) ||
    !sameSettings(input.settings.grading ?? defaultGrading, plan.grading) ||
    plan.tree.type !== "root" ||
    !plan.tree.children.length ||
    !plan.items.length ||
    !validReview(plan.mode, plan.review, plan.items.length) ||
    (plan.review && plan.review.only !== (input.settings.weakOnly ?? false)) ||
    plan.items.some(
      (item) =>
        !canProduceType(plan, item.type) ||
        !item.key ||
        !item.answer ||
        !item.occurrences.length ||
        item.occurrences.some((o) => !o.spans.length),
    )
  )
    throw new Error("Incomplete or stale Practice Session");
  plan.rules.forEach((rule) => Object.freeze(rule));
  Object.freeze(plan.rules);
  if (plan.review) Object.freeze(plan.review);
  Object.freeze(plan.amount);
  Object.freeze(plan.ignoredKeys);
  Object.freeze(plan.version);
  Object.freeze(plan.grading);
  Object.freeze(plan.stopWords);
  Object.freeze(plan.eligibility);
  return plan;
}

export async function analyzeBackup(
  text: string | ArrayBuffer,
  signal: AbortSignal,
) {
  const reply = await request({ kind: "backup", text }, signal);
  signal.throwIfAborted();
  if (reply.kind !== "backup") throw new Error("Invalid backup");
  return reply.records;
}

export async function analyzeRevision(
  input: RevisionInput,
  signal: AbortSignal,
) {
  const result = await request({ kind: "revision", input }, signal);
  signal.throwIfAborted();
  if (result.kind === "invalidRule")
    throw new RuleFailure(result.index, [], "syntax");
  if (result.kind !== "revision") throw new Error("Revision analysis failed");
  return result.preview;
}
