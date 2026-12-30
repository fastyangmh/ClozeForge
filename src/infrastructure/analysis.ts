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
      worker.postMessage(job);
    });
  } finally {
    if (cancel) signal.removeEventListener("abort", cancel);
    worker.terminate();
  }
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
    plan.seed !== input.seed ||
    plan.tree.type !== "root" ||
    !plan.items.length ||
    plan.items.some(
      (item) =>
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

export async function analyzeBackup(text: string, signal: AbortSignal) {
  const reply = await request({ kind: "backup", text }, signal);
  signal.throwIfAborted();
  if (reply.kind !== "backup") throw new Error("Invalid backup");
  return reply.records;
}
