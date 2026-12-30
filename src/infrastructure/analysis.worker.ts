import { compute, type AnalysisRequest } from "./analysis-task";
globalThis.onmessage = ({ data }: MessageEvent<AnalysisRequest>) => {
  try {
    globalThis.postMessage(
      compute(data, (index, result) =>
        globalThis.postMessage({ kind: "rule", index, result }),
      ),
    );
  } catch {
    globalThis.postMessage({ kind: "failed" });
  }
};
