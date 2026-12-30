import { includesType } from "../domain/cloze/selection";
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

async function request(job: AnalysisRequest, signal: AbortSignal) {
  signal.throwIfAborted();
  const worker = new AnalysisWorker({ name: "ClozeForge analysis" });
  let cancel: (() => void) | undefined;
  try {
    return await new Promise<AnalysisReply>((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
      worker.onmessage = ({ data }: MessageEvent<AnalysisReply>) =>
        resolve(data);
      worker.onerror = worker.onmessageerror = () =>
        reject(new Error("Analysis failed"));
      if (job.kind === "backup" && typeof job.text !== "string")
        worker.postMessage(job, [job.text]);
      else worker.postMessage(job);
    });
  } finally {
    if (cancel) signal.removeEventListener("abort", cancel);
    worker.terminate();
  }
}

function sameSettings<T extends object>(expected: T, actual: T) {
  for (const key in expected) if (expected[key] !== actual?.[key]) return false;
  return true;
}

export async function analyzeDocument(
  input: PracticeInput,
  signal: AbortSignal,
) {
  const reply = await request({ kind: "practice", input }, signal);
  if (reply.kind !== "practice") throw new Error("Analysis failed");
  const { plan } = reply;
  signal.throwIfAborted();
  if (plan === null) return null;
  const { version } = input.document;
  if (
    plan.version.id !== version.id ||
    plan.version.documentId !== version.documentId ||
    plan.version.revision !== version.revision ||
    plan.version.source !== version.source ||
    plan.clozeType !== (input.settings.clozeType ?? "word") ||
    plan.parseMarks !== (input.settings.parseMarks ?? true) ||
    plan.mixedTypes !== (input.settings.mixedTypes ?? "word") ||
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
    plan.items.some(
      (item) =>
        !includesType(plan, item.type) ||
        !item.key ||
        !item.answer ||
        !item.occurrences.length ||
        item.occurrences.some((o) => !o.spans.length),
    )
  )
    throw new Error("Incomplete or stale Practice Session");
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
