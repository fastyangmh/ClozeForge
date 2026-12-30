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
test("a controlled delay during the second rule times out only that job and rejects a late complete plan", async () => {
  const terminate = vi.fn();
  let complete!: () => void;
  vi.useFakeTimers();
  try {
    vi.stubGlobal(
      "Worker",
      class {
        onmessage?: (event: { data: unknown }) => void;
        postMessage(job: AnalysisRequest) {
          const send = (data: unknown) => this.onmessage?.({ data });
          send({ kind: "rule", index: 0 });
          send({ kind: "rule", index: null });
          send({ kind: "rule", index: 1 });
          complete = () => send(compute(job));
        }
        terminate = terminate;
      },
    );
    const rules = [
      { kind: "include", pattern: "Redis", flags: "", enabled: true },
      { kind: "exclude", pattern: "unused", flags: "u", enabled: true },
    ] as const;
    const result = analyzeDocument(
      { ...input, settings: { rules } },
      new AbortController().signal,
    );
    const failure = expect(result).rejects.toMatchObject({
      name: "RuleTimeout",
      index: 1,
    });
    await vi.advanceTimersByTimeAsync(3000);
    await failure;
    complete();
    expect(terminate).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

test("worker reports all counts, identifies invalid syntax, and does not hand off a partial plan", async () => {
  const rules = [
    { kind: "extract", pattern: "Redis", flags: "", enabled: true },
    { kind: "exclude", pattern: "[", flags: "u", enabled: true },
  ] as const;
  const report = vi.fn();
  const plan = await analyzeDocument(
    { ...input, settings: { rules } },
    new AbortController().signal,
    report,
  );
  expect(plan).toBeNull();
  expect(report).toHaveBeenCalledWith(
    [{ count: 1 }, { count: null, error: "syntax" }],
    null,
  );
});

test("a delayed rule preserves earlier counts and syntax diagnostics without a partial session", async () => {
  vi.useFakeTimers();
  try {
    vi.stubGlobal(
      "Worker",
      class {
        onmessage?: (event: { data: unknown }) => void;
        postMessage() {
          for (const [index, result] of [
            { count: 1 },
            { count: null, error: "syntax" },
            undefined,
          ].entries()) {
            this.onmessage?.({ data: { kind: "rule", index } });
            if (result)
              this.onmessage?.({ data: { kind: "rule", index: null, result } });
          }
        }
        terminate() {}
      },
    );
    const rules = ["Redis", "[", "slow"].map((pattern) => ({
      kind: "include" as const,
      pattern,
      flags: "u",
      enabled: true,
    }));
    const result = analyzeDocument(
      { ...input, settings: { rules } },
      new AbortController().signal,
    );
    const failure = expect(result).rejects.toMatchObject({
      name: "RuleTimeout",
      index: 2,
      results: [{ count: 1 }, { count: null, error: "syntax" }],
    });
    await vi.advanceTimersByTimeAsync(3000);
    await failure;
  } finally {
    vi.useRealTimers();
  }
});

test("an unexpected worker failure while executing a rule identifies it without exposing its pattern", async () => {
  vi.stubGlobal(
    "Worker",
    class {
      onmessage?: (event: { data: unknown }) => void;
      onerror?: () => void;
      postMessage() {
        this.onmessage?.({ data: { kind: "rule", index: 0 } });
        this.onerror?.();
      }
      terminate() {}
    },
  );
  const rules = [
    { kind: "include", pattern: "private", flags: "u", enabled: true },
  ] as const;
  await expect(
    analyzeDocument(
      { ...input, settings: { rules } },
      new AbortController().signal,
    ),
  ).rejects.toMatchObject({
    name: "RuleFailure",
    index: 0,
    message: "Rule execution failed",
  });
});

test.each(["random", "weakness"] as const)(
  "a worker cannot change the requested review selection for %s",
  async (mode) => {
    const plan = startPractice(document, 0, input.settings)!;
    vi.stubGlobal(
      "Worker",
      class {
        onmessage?: (event: { data: unknown }) => void;
        postMessage() {
          this.onmessage?.({
            data: {
              kind: "practice",
              plan: {
                ...plan,
                mode,
                review: { only: true, count: plan.items.length },
              },
              results: [],
              stages: null,
            },
          });
        }
        terminate() {}
      },
    );
    await expect(
      analyzeDocument(
        { ...input, settings: { ...input.settings, mode, weakOnly: false } },
        new AbortController().signal,
      ),
    ).rejects.toThrow();
  },
);

test("validating a saved plan rule has the same parent-owned timeout as generation", async () => {
  const { analyzeBackup } = await import("./analysis");
  const terminate = vi.fn();
  vi.useFakeTimers();
  try {
    vi.stubGlobal(
      "Worker",
      class {
        onmessage?: (event: { data: unknown }) => void;
        postMessage() {
          this.onmessage?.({ data: { kind: "rule", index: 2 } });
        }
        terminate = terminate;
      },
    );
    const failure = expect(
      analyzeBackup("{}", new AbortController().signal),
    ).rejects.toMatchObject({ name: "RuleTimeout", index: 2 });
    await vi.advanceTimersByTimeAsync(1600);
    await failure;
    expect(terminate).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});
