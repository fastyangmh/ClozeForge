import { compute, type AnalysisRequest } from "./analysis-task";
globalThis.onmessage = ({ data }: MessageEvent<AnalysisRequest>) => {
  try {
    globalThis.postMessage(
      compute(data, (index) => globalThis.postMessage({ kind: "rule", index })),
    );
  } catch {
    globalThis.postMessage({ kind: "failed" });
  }
};
