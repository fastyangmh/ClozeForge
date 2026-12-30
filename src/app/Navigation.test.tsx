// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { App } from "./App";

afterEach(cleanup);

test("navigation collapses and reaches all five screens without losing the note", async () => {
  const user = userEvent.setup();
  render(<App />);
  const toggle = screen.getByRole("button", { name: "Toggle navigation" });
  await user.click(toggle);
  expect(screen.queryByRole("navigation")).toBeNull();
  await user.click(toggle);
  await user.type(screen.getByRole("textbox"), "## HTTP");
  for (const name of [
    "Document",
    "Practice",
    "Practice Report",
    "Settings",
    "Library",
  ]) {
    const link = screen.getByRole("link", { name });
    await user.click(link);
    expect(await screen.findByRole("heading", { name })).toBeTruthy();
    expect(link.getAttribute("aria-current")).toBe("page");
    if (name === "Practice") {
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      expect(
        screen.queryByText("Open a note in the Library first."),
      ).toBeNull();
      await user.click(toggle);
    }
  }
  expect(screen.getByRole("textbox")).toHaveProperty("value", "## HTTP");
});
