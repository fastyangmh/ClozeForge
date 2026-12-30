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
test("test rules previews counts without saving, shows syntax problems and supports explicit recovery", async () => {
  const user = userEvent.setup();
  render(<App />);
  const button = (name: string) => screen.getByRole("button", { name });
  const editor = screen.getByRole("textbox");
  await user.click(editor);
  await user.paste("port 6379 and port 6379");
  await user.click(screen.getByRole("radio", { name: "Custom only" }));
  await user.click(screen.getByText("Regex rules"));
  await user.click(button("Add rule"));
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Rule type 1" }),
    "extract",
  );
  await user.click(screen.getByRole("textbox", { name: "Pattern 1" }));
  await user.paste("port (\\d+)");
  await user.click(button("Add rule"));
  await user.click(screen.getByRole("textbox", { name: "Pattern 2" }));
  await user.paste("[");
  await user.click(button("Test rules"));
  expect(await screen.findByText("2 matching spans")).toBeTruthy();
  expect(screen.getByText("Invalid pattern or flags.")).toBeTruthy();
  expect(screen.queryByRole("article")).toBeNull();
  expect(button("Save note")).toBeTruthy();
  await user.click(button("Edit rule 2"));
  expect(document.activeElement).toBe(
    screen.getByRole("textbox", { name: "Pattern 2" }),
  );
  await user.click(button("Disable rule 2"));
  expect(
    screen.getByRole("checkbox", { name: "Enable rule 2" }),
  ).toHaveProperty("checked", false);
  await user.click(button("Test rules"));
  expect(await screen.findByText("2 matching spans")).toBeTruthy();
  expect(editor).toHaveProperty("value", "port 6379 and port 6379");
  await user.click(button("Start practice"));
  const fields = await screen.findAllByRole("textbox", { name: "Answer" });
  expect(fields).toHaveLength(2);
  await user.type(fields[0]!, "6379");
  expect(screen.getAllByRole("textbox", { name: "Answer" })).toHaveLength(2);
  expect(fields[1]).toHaveProperty("value", "6379");
  await user.clear(fields[0]!);
  await user.type(fields[0]!, "port 6379");
  expect(screen.getByRole("article").textContent).toBe(
    "port 6379 and port 6379",
  );
});

test("a delayed rule on Fresh draw is recoverable without replacing an active draft", async () => {
  vi.stubGlobal("Worker", DeferredWorker);
  usePreferences.setState({
    rules: [{ kind: "include", enabled: true, pattern: "Redis", flags: "u" }],
  });
  const user = userEvent.setup();
  render(<App />);
  const button = (name: string) => screen.getByRole("button", { name });
  await user.type(
    screen.getByRole("textbox", { name: "Markdown note" }),
    "Redis",
  );
  await user.click(button("Start practice"));
  await waitFor(() => expect(DeferredWorker.jobs).toHaveLength(1));
  await act(async () => DeferredWorker.jobs[0]!.deliver());
  const field = await screen.findByRole("textbox", { name: "Answer" });
  await user.type(field, "Re");
  await user.click(button("Fresh draw"));
  await waitFor(() => expect(DeferredWorker.jobs).toHaveLength(2));
  const job = DeferredWorker.jobs[1]!;
  vi.useFakeTimers();
  try {
    await act(async () => {
      job.onmessage?.({ data: { kind: "rule", index: 0 } });
      await vi.advanceTimersByTimeAsync(2000);
    });
  } finally {
    vi.useRealTimers();
  }
  expect(job.terminate).toHaveBeenCalledOnce();
  expect(screen.getByRole("alert").textContent).toContain("Rule 1 timed out");
  expect(field).toHaveProperty("value", "Re");
  await user.click(button("Edit rule 1"));
  expect(document.activeElement).toBe(
    screen.getByRole("textbox", { name: "Pattern 1" }),
  );
  await user.click(button("Retry analysis"));
  await waitFor(() => expect(DeferredWorker.jobs).toHaveLength(3));
  await user.click(button("Cancel analysis"));
  await act(async () => job.deliver());
  expect(field).toHaveProperty("value", "Re");
});

test("pattern edits stay local until committed, and the next analysis reads the latest input", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.type(screen.getByRole("textbox"), "Redis Kafka Redis");
  await user.click(screen.getByText("Regex rules"));
  await user.click(screen.getByRole("button", { name: "Add rule" }));
  const writes = vi.fn();
  const unsubscribe = usePreferences.subscribe(writes);
  try {
    await user.type(
      screen.getByRole("textbox", { name: "Pattern 1" }),
      "Redis",
    );
    expect(writes).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Test rules" }));
    expect(await screen.findByText("1 matching item")).toBeTruthy();
    expect(writes).toHaveBeenCalledOnce();
    expect(
      screen.getByText("2 candidates · 1 after Include · 1 after Exclude"),
    ).toBeTruthy();
  } finally {
    unsubscribe();
  }
});

test("preview counts distinct candidates, selected items and all hidden positions without saving or revealing answers", async () => {
  const user = userEvent.setup();
  render(<App />);
  const editor = screen.getByRole("textbox");
  await user.click(editor);
  await user.paste("Redis Kafka. Redis Kafka. Redis Kafka.");
  const button = (name: string) => screen.getByRole("button", { name });
  await user.click(button("Preview count"));
  const summary = await screen.findByRole("region", { name: "Draw preview" });
  expect(summary.textContent).toContain("2 candidates");
  expect(summary.textContent).toContain("1 selected");
  expect(summary.textContent).toContain("3 positions");
  expect(summary.textContent).not.toMatch(/Redis|Kafka/);
  expect(button("Save note")).toBeTruthy();
  expect(screen.queryByRole("article")).toBeNull();
  await user.selectOptions(screen.getByLabelText("Question amount"), "all");
  expect(screen.queryByRole("region", { name: "Draw preview" })).toBeNull();
  await user.click(button("Preview count"));
  expect(
    (await screen.findByRole("region", { name: "Draw preview" })).textContent,
  ).toContain("6 positions");
  await user.click(button("Start practice"));
  await screen.findByRole("article");
  expect(screen.getAllByRole("textbox")).toHaveLength(6);
});

test("empty Include identifies the stage and offers editing, return or a reset without starting practice", async () => {
  const user = userEvent.setup();
  render(<App />);
  const editor = screen.getByRole("textbox");
  await user.type(editor, "Redis Kafka");
  const button = (name: string) => screen.getByRole("button", { name });
  await user.click(screen.getByText("Regex rules"));
  await user.click(button("Add rule"));
  const pattern = screen.getByRole("textbox", { name: "Pattern 1" });
  await user.type(pattern, "^Missing$");
  await user.click(button("Start practice"));
  await screen.findByRole("alert");
  expect(
    screen.getByText("Include rules removed every candidate."),
  ).toBeTruthy();
  expect(screen.queryByRole("article")).toBeNull();
  await user.click(button("Edit settings"));
  expect(document.activeElement).toBe(pattern);
  await user.click(button("Return to note"));
  expect(document.activeElement).toBe(editor);
  expect(screen.queryByRole("alert")).toBeNull();
  await user.click(button("Preview count"));
  await user.click(await screen.findByRole("button", { name: "Reset draw" }));
  expect(screen.getByLabelText("Enable rule 1")).toHaveProperty(
    "checked",
    false,
  );
  expect(pattern).toHaveProperty("value", "^Missing$");
  expect(editor).toHaveProperty("value", "Redis Kafka");
  expect(screen.queryByRole("article")).toBeNull();
  await user.click(button("Start practice"));
  await screen.findByRole("article");
});
test("All explains a reduced count when a manual mark claims a Word", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("textbox"));
  await user.paste("{{Redis}}");
  await user.click(screen.getByRole("radio", { name: "Mixed" }));
  await user.selectOptions(screen.getByLabelText("Question amount"), "all");
  await user.click(screen.getByRole("button", { name: "Preview count" }));
  expect(
    (await screen.findByRole("region", { name: "Draw preview" })).textContent,
  ).toContain("Overlapping blanks were removed.");
});

test("a late hashchange announcing the already mounted screen does not cancel its new draw", async () => {
  vi.stubGlobal("Worker", DeferredWorker);
  history.replaceState(null, "", "/#/library");
  const user = userEvent.setup();
  render(<App />);
  await user.type(screen.getByRole("textbox"), "Redis");
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  await screen.findByRole("button", { name: "Cancel analysis" });
  const job = DeferredWorker.jobs[0]!;
  await act(async () => {
    window.dispatchEvent(
      new HashChangeEvent("hashchange", {
        oldURL: location.origin + "/#/report",
        newURL: location.href,
      }),
    );
  });
  expect(job.terminate).not.toHaveBeenCalled();
  await act(async () => {
    location.hash = "/settings";
  });
  await waitFor(() => expect(job.terminate).toHaveBeenCalledOnce());
});

async function completedNote() {
  vi.stubGlobal("Worker", DeferredWorker);
  const user = userEvent.setup();
  render(<App />);
  await user.type(screen.getByRole("textbox"), "Redis");
  const click = async (name: string) =>
    user.click(await screen.findByRole("button", { name }));
  await click("Start practice");
  await waitFor(() => expect(DeferredWorker.jobs).toHaveLength(1));
  await act(async () => DeferredWorker.jobs[0]!.deliver());
  await click("Reveal answer");
  await click("Finish practice");
  await screen.findByRole("button", { name: "Start Weakness Review" });
  return { click, user };
}
test("a later Fresh draw cancels a pending Weakness Review on the same report", async () => {
  const { click } = await completedNote();
  await click("Start Weakness Review");
  await waitFor(() => expect(DeferredWorker.jobs).toHaveLength(2));
  await click("Fresh draw");
  await waitFor(() => expect(DeferredWorker.jobs).toHaveLength(3));
  expect(DeferredWorker.jobs[1]!.terminate).toHaveBeenCalledOnce();
  await act(async () => DeferredWorker.jobs[1]!.deliver());
  expect(screen.queryByRole("article")).toBeNull();
  await act(async () => DeferredWorker.jobs[2]!.deliver());
  expect(await screen.findByRole("article")).toBeTruthy();
});

test("ignoring a Practice Item while its Document review is being analyzed cancels the stale draw", async () => {
  const { click, user } = await completedNote();
  await user.click(screen.getByRole("link", { name: "Document history" }));
  const ignore = await screen.findByRole("button", { name: /^Ignore Redis/ });
  await click("Start Weakness Review");
  await waitFor(() => expect(DeferredWorker.jobs).toHaveLength(2));
  await user.click(ignore);
  await screen.findByText("Ignored");
  expect(DeferredWorker.jobs[1]!.terminate).toHaveBeenCalledOnce();
  await act(async () => DeferredWorker.jobs[1]!.deliver());
  expect(screen.queryByRole("article")).toBeNull();
});
