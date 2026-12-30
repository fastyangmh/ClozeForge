// @vitest-environment jsdom
import { Database, LocalLibrary } from "../../infrastructure/database";
import { createWorkspace } from "../../app/workspace";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { usePreferences } from "../../app/preferences";
import { App } from "../../app/App";

afterEach(() => {
  cleanup();
  usePreferences.setState(usePreferences.getInitialState());
  history.replaceState(null, "", "/");
  vi.restoreAllMocks();
});

test("a local Markdown file can be opened as plain text without executing markup", async () => {
  const user = userEvent.setup();
  render(<App />);
  const text = "# Redis\n<script>private()</script>";
  const file = new File([text], "note.md", { type: "text/markdown" });
  await user.upload(screen.getByLabelText("Markdown file"), file);
  expect(
    await screen.findByDisplayValue(text, { normalizer: (value) => value }),
  ).toBeTruthy();
  await user.click(screen.getByRole("link", { name: "Open document" }));
  await screen.findByRole("heading", { name: "Document" });
  expect(screen.getByRole("main").textContent).toContain(
    "<script>private()</script>",
  );
});

test("canceling a replacement keeps pasted content", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.type(screen.getByRole("textbox"), "Original");
  vi.spyOn(window, "confirm").mockReturnValue(false);
  await user.upload(
    screen.getByLabelText("Markdown file"),
    new File(["Replacement"], "new.md"),
  );
  expect(screen.getByRole("textbox")).toHaveProperty("value", "Original");
});

function delayFile(text: string, respectAbort = false) {
  let finish: () => void;
  vi.spyOn(FileReader.prototype, "readAsText").mockImplementationOnce(function (
    this: FileReader,
  ) {
    finish = () => {
      Object.defineProperty(this, "result", { value: text });
      this.dispatchEvent(new ProgressEvent("load"));
      this.dispatchEvent(new ProgressEvent("loadend"));
    };
  });
  if (respectAbort)
    vi.spyOn(FileReader.prototype, "abort").mockImplementation(() => {
      finish = () => {};
    });
  return () => finish();
}

test("an earlier import cannot replace a new draft after leaving the Library", async () => {
  const user = userEvent.setup();
  const finish = delayFile("Stale");
  render(<App />);
  await user.upload(
    screen.getByLabelText("Markdown file"),
    new File(["Stale"], "old.md"),
  );
  await user.click(screen.getByRole("link", { name: "Settings" }));
  await screen.findByRole("heading", { name: "Settings" });
  await user.click(screen.getByRole("link", { name: "Library" }));
  await user.type(await screen.findByRole("textbox"), "New draft");
  act(() => finish());
  expect(screen.getByRole("textbox")).toHaveProperty("value", "New draft");
});

test("changing language while reading a file does not cancel the import or leave the editor locked", async () => {
  const user = userEvent.setup();
  const finish = delayFile("Cache", true);
  render(<App />);
  await user.upload(
    screen.getByLabelText("Markdown file"),
    new File(["Cache"], "cache.md"),
  );
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Language" }),
    "zh-TW",
  );
  act(() => finish());
  expect(await screen.findByDisplayValue("Cache")).toHaveProperty(
    "readOnly",
    false,
  );
  expect(screen.getByRole("button", { name: "開啟 cache.md" })).toBeTruthy();
});

test("a failed Document write leaves the paste in place and retry saves exactly one copy", async () => {
  const user = userEvent.setup();
  const storage = new LocalLibrary(new Database());
  const workspace = createWorkspace(storage);
  vi.spyOn(storage, "create").mockRejectedValueOnce(new Error("quota"));
  render(<App initialWorkspace={workspace} />);
  await user.type(screen.getByRole("textbox"), "Redis");
  await user.click(screen.getByRole("button", { name: "Save note" }));
  await screen.findByRole("alert");
  expect(await storage.list()).toHaveLength(0);
  expect(screen.getByRole("textbox")).toHaveProperty("value", "Redis");
  await user.click(screen.getByRole("button", { name: "Try again" }));
  expect(
    await screen.findByRole("button", { name: "Open Redis" }),
  ).toBeTruthy();
  expect(await storage.list()).toHaveLength(1);
});
