import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, vi } from "vitest";
import type {
  AnalysisRequest,
  AnalysisReply,
} from "../src/infrastructure/analysis-task";
import { Dexie } from "dexie";

// Each rendered app starts with a fresh browser profile.
beforeEach(() => {
  Dexie.dependencies.indexedDB = new IDBFactory();
});

// jsdom lacks Web Workers. Exercise the same protocol through a clone boundary.
// Playwright runs the bundled module in an actual Worker.
beforeEach(() => {
  if (typeof Worker !== "undefined") return;
  vi.stubGlobal(
    "Worker",
    class {
      onmessage?: (event: { data: AnalysisReply }) => void;
      private stopped = false;
      async postMessage(job: AnalysisRequest) {
        const { compute } = await import("../src/infrastructure/analysis-task");
        if (this.stopped) return;
        try {
          const data = structuredClone(compute(structuredClone(job)));
          this.onmessage?.({ data });
        } catch {
          this.onmessage?.({ data: { kind: "failed" } });
        }
      }
      terminate() {
        this.stopped = true;
      }
    },
  );
});
