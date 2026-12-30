import { afterEach, expect, test, vi } from "vitest";
import { createDocument } from "../domain/document/document";
import { startPractice } from "../domain/cloze/practice";
import { defaultEligibility } from "../domain/document/eligibility";
import { analyzeDocument } from "./analysis";
import { compute, type AnalysisRequest } from "./analysis-task";

afterEach(() => vi.unstubAllGlobals());
const document = createDocument(
  "doc",
  "# Redis\n\nRe**dis** 快取 Node.js HTTP/2 World Kafka Rust SQL C++ 6379",
);
const input = {
  document,
  seed: 0,
  settings: { eligibility: { ...defaultEligibility, heading: true } },
};

test("worker messages reproduce a deterministic full plan after structured cloning and release the worker", async () => {
  const terminate = vi.fn();
  vi.stubGlobal(
    "Worker",
    class {
      onmessage?: (event: { data: unknown }) => void;
      postMessage(request: AnalysisRequest) {
        const data = structuredClone(compute(structuredClone(request)));
        this.onmessage?.({ data });
      }
      terminate = terminate;
    },
  );
  const result = await analyzeDocument(input, new AbortController().signal);
  expect(result).toEqual(startPractice(document, 0, input.settings));
  expect(result?.items.length).toBeGreaterThan(1);
  expect(Object.isFrozen(result?.version)).toBe(true);
  expect(terminate).toHaveBeenCalledOnce();
});

test("cancel terminates a busy worker and a late response cannot win", async () => {
  const terminate = vi.fn();
  let complete!: () => void;
  vi.stubGlobal(
    "Worker",
    class {
      onmessage?: (event: { data: unknown }) => void;
      postMessage(request: AnalysisRequest) {
        complete = () => this.onmessage?.({ data: compute(request) });
      }
      terminate = terminate;
    },
  );
  const controller = new AbortController();
  const result = analyzeDocument(input, controller.signal);
  controller.abort();
  complete();
  await expect(result).rejects.toMatchObject({ name: "AbortError" });
  expect(terminate).toHaveBeenCalledOnce();
  await expect(analyzeDocument(input, controller.signal)).rejects.toMatchObject(
    { name: "AbortError" },
  );
});

test("errors and incomplete or mismatched responses never deliver a plan", async () => {
  const plan = startPractice(document, 0, input.settings)!;
  const terminate = vi.fn();
  for (const reply of [
    { kind: "failed" },
    { kind: "practice", plan: { ...plan, items: [] } },
    {
      kind: "practice",
      plan: { ...plan, version: { ...plan.version, id: "older" } },
    },
    { kind: "practice", plan: { ...plan, seed: 1 } },
    { kind: "practice", plan: { ...plan, eligibility: defaultEligibility } },
    { kind: "practice", plan: { ...plan, grading: undefined } },
    {
      kind: "practice",
      plan: { ...plan, items: [{ ...plan.items[0], key: "" }] },
    },
    { kind: "practice", plan: { ...plan, engineVersion: undefined } },
    null,
  ]) {
    vi.stubGlobal(
      "Worker",
      class {
        onmessage?: (event: { data: unknown }) => void;
        onerror?: () => void;
        postMessage() {
          if (reply) this.onmessage?.({ data: reply });
          else this.onerror?.();
        }
        terminate = terminate;
      },
    );
    await expect(
      analyzeDocument(input, new AbortController().signal),
    ).rejects.toThrow();
  }
  expect(terminate).toHaveBeenCalledTimes(9);
});
