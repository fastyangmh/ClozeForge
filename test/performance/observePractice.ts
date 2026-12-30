import type { AnalysisReply } from "../../src/infrastructure/analysis-task";

declare global {
  interface Window {
    latency: number[];
    ruleStart: number;
    ruleDuration: number;
    grading: number;
    draw: {
      candidates: number;
      selected: number;
      positions: number;
      analysis: number;
    };
  }
}

// Runs in the page. Keep the production Worker, grading and IndexedDB intact.
export function observePractice() {
  window.latency = [];
  let started = 0;
  // Measure the commit that replaces an answer with marked text. Keystroke
  // handling below is a separate measure and can end before that commit.
  const resolved = new MutationObserver((changes) => {
    for (const change of changes) {
      if (
        Array.from(change.addedNodes).some(
          (n) => n instanceof HTMLElement && n.matches("mark"),
        )
      ) {
        window.grading = performance.now() - started;
        resolved.disconnect();
        return;
      }
    }
  });
  window.addEventListener(
    "input",
    (e) => {
      if (!(
        e.target instanceof HTMLInputElement &&
        e.target.hasAttribute("data-item")
      ))
        return;
      started = performance.now();
      resolved.observe(e.target.closest("article")!, {
        subtree: true,
        childList: true,
      });
    },
    true,
  );
  window.addEventListener("input", (e) => {
    if (
      e.target instanceof HTMLInputElement &&
      e.target.hasAttribute("data-item")
    )
      window.latency.push(performance.now() - started);
  });
  const random = crypto.getRandomValues.bind(crypto);
  crypto.getRandomValues = (values) =>
    values instanceof Uint32Array && values.length === 1
      ? values.fill(0)
      : random(values);
  window.Worker = class extends Worker {
    override terminate() {
      if (window.ruleStart) {
        window.ruleDuration = performance.now() - window.ruleStart;
        window.ruleStart = 0;
      }
      super.terminate();
    }
    constructor(url: string | URL, options?: WorkerOptions) {
      const start = performance.now();
      super(url, options);
      this.addEventListener(
        "message",
        ({ data }: MessageEvent<AnalysisReply>) => {
          if (data.kind === "rule" && data.index === 0)
            window.ruleStart = performance.now();
          if (data.kind !== "practice" || !data.plan || !data.stages) return;
          window.draw = {
            analysis: performance.now() - start,
            candidates: data.stages.retained,
            selected: data.plan.items.length,
            positions: data.plan.items.reduce(
              (sum, item) => sum + item.occurrences.length,
              0,
            ),
          };
        },
      );
    }
  };
}
