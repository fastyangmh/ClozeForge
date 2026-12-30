// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../../app/App";
import { usePreferences } from "../../app/preferences";

afterEach(() => {
  cleanup();
  history.replaceState(null, "", "/");
  usePreferences.setState(usePreferences.getInitialState());
  vi.restoreAllMocks();
});

test("Sentence mode keeps terminal punctuation visible, requires the full answer after hints, and supports a multiline draft", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("radio", { name: "Sentence" }));
  await user.click(screen.getByRole("textbox"));
  await user.paste("**Node.js** runs\non servers!");
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  const field = await screen.findByRole("textbox", { name: "Answer" });
  expect(field.tagName).toBe("TEXTAREA");
  expect(screen.getByRole("article").textContent).toBe("!");
  await user.type(field, "Node.js{Enter}runs");
  expect(field).toHaveProperty("value", "Node.js\nruns");
  expect(field.getAttribute("aria-invalid")).toBe("false");
  await user.keyboard("{Control>}{Enter}{/Control}");
  expect(field.getAttribute("aria-invalid")).toBe("true");
  await user.keyboard("{Alt>}h{/Alt}");
  expect(field).toHaveProperty("value", "Node.js\nruns");
  await user.type(field, " on servers");
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByRole("article").textContent).toBe(
    "Node.js runs\non servers!",
  );
  await user.click(screen.getByRole("button", { name: "Finish practice" }));
  const rate = await screen.findByText("Assisted recall", { selector: "dt" });
  expect(rate.nextElementSibling?.textContent).toBe("100%");
});

test("IME guards prevent submission and assessment until composition ends", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("radio", { name: "Sentence" }));
  await user.click(screen.getByRole("textbox"));
  await user.paste("推遲確認。");
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  const field = await screen.findByRole("textbox", { name: "Answer" });
  fireEvent.compositionStart(field);
  fireEvent.change(field, { target: { value: "推遲確認" } });
  fireEvent.keyDown(field, { key: "Enter", metaKey: true });
  fireEvent.keyDown(field, { key: "r", altKey: true });
  expect(screen.getByRole("textbox")).toBe(field);
  expect(field.getAttribute("aria-invalid")).toBe("false");
  fireEvent.compositionEnd(field);
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByRole("article").textContent).toBe("推遲確認。");
});

test("Sentence diagnostics help learners recover without suggesting Word filters", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("radio", { name: "Sentence" }));
  await user.click(screen.getByRole("textbox"));
  await user.paste("# Heading");
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  expect(await screen.findByRole("alert")).toHaveProperty(
    "textContent",
    expect.stringContaining("No eligible sentences"),
  );
  expect(screen.queryByText("Word filters")).toBeNull();
});
