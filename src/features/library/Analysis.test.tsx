// @vitest-environment jsdom
import { render, cleanup, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "../../app/App";
import { usePreferences } from "../../app/preferences";
import {
  compute,
  type AnalysisRequest,
} from "../../infrastructure/analysis-task";

class DeferredWorker {
  static jobs: DeferredWorker[] = [];
  onmessage?: (event: { data: unknown }) => void;
  onerror?: () => void;
  job!: AnalysisRequest;
  postMessage(data: AnalysisRequest) {
    this.job = structuredClone(data);
    DeferredWorker.jobs.push(this);
  }
  deliver() {
    this.onmessage?.({ data: structuredClone(compute(this.job)) });
  }
  terminate = vi.fn();
}

afterEach(() => {
  cleanup();
  history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
  DeferredWorker.jobs = [];
  usePreferences.setState(usePreferences.getInitialState());
});

test("editing the source or practice settings cancels analysis, only the latest job can start practice", async () => {
  vi.stubGlobal("Worker", DeferredWorker);
  const user = userEvent.setup();
  render(<App />);
  const editor = screen.getByRole("textbox");
  const start = () =>
    user.click(screen.getByRole("button", { name: "Start practice" }));
  await user.type(editor, "Redis");
  await start();
  const cancel = await screen.findByRole("button", { name: "Cancel analysis" });
  expect(cancel).toBeTruthy();
  const [firstJob] = DeferredWorker.jobs;
  await user.clear(editor);
  await user.type(editor, "Kafka");
  expect(firstJob!.terminate).toHaveBeenCalledOnce();
  await start();
  await screen.findByRole("button", { name: "Cancel analysis" });
  await user.click(screen.getByText("Answer matching"));
  await user.click(screen.getByRole("checkbox", { name: "Strict matching" }));
  expect(DeferredWorker.jobs[1]!.terminate).toHaveBeenCalledOnce();
  await start();
  await waitFor(() => expect(DeferredWorker.jobs).toHaveLength(3));
  await act(async () => {
    firstJob!.deliver();
    DeferredWorker.jobs[1]!.deliver();
  });
  expect(screen.queryByRole("article")).toBeNull();
  await act(async () => DeferredWorker.jobs[2]!.deliver());
  const field = await screen.findByRole("textbox", { name: "Answer" });
  await user.type(field, "kafka{Enter}");
  expect(field.getAttribute("aria-invalid")).toBe("true");
  await user.clear(field);
  await user.type(field, "Kafka");
  expect(screen.getByRole("status").textContent).toBe("Correct!");
  expect(DeferredWorker.jobs).toHaveLength(3);
});

test("a failed job can be retried, and canceling a Fresh draw leaves active answers intact", async () => {
  vi.stubGlobal("Worker", DeferredWorker);
  const user = userEvent.setup();
  render(<App />);
  await user.type(screen.getByRole("textbox"), "Redis");
  const button = (name: string) => screen.getByRole("button", { name });
  await user.click(button("Start practice"));
  await screen.findByRole("button", { name: "Cancel analysis" });
  await act(async () => DeferredWorker.jobs[0]!.onerror?.());
  await user.click(button("Retry analysis"));
  await waitFor(() => expect(DeferredWorker.jobs).toHaveLength(2));
  await act(async () => DeferredWorker.jobs[1]!.deliver());
  const input = await screen.findByRole("textbox", { name: "Answer" });
  await user.type(input, "Re");
  await user.click(button("Fresh draw"));
  await user.click(button("Cancel analysis"));
  expect(DeferredWorker.jobs[2]!.terminate).toHaveBeenCalledOnce();
  await act(async () => DeferredWorker.jobs[2]!.deliver());
  expect(input).toHaveProperty("value", "Re");
});
