// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "../../app/App";

afterEach(() => {
  cleanup();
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

test("an earlier import cannot replace a new draft after leaving the Library", async () => {
  const user = userEvent.setup();
  let finish: () => void;
  vi.spyOn(FileReader.prototype, "readAsText").mockImplementationOnce(function (
    this: FileReader,
  ) {
    finish = () => {
      Object.defineProperty(this, "result", { value: "Stale" });
      this.dispatchEvent(new ProgressEvent("load"));
      this.dispatchEvent(new ProgressEvent("loadend"));
    };
  });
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
