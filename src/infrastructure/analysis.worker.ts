import { compute, type AnalysisRequest } from "./analysis-task";
globalThis.onmessage = ({ data }: MessageEvent<AnalysisRequest>) => {
  try {
    globalThis.postMessage(compute(data));
  } catch {
    globalThis.postMessage({ kind: "failed" });
  }
};
