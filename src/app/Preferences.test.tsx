// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "./App";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test("language follows the device or the learner without changing Markdown", async () => {
  vi.spyOn(navigator, "language", "get").mockReturnValue("zh-Hant-TW");
  const user = userEvent.setup();
  render(<App />);
  const input = screen.getByRole("textbox", { name: "Markdown 筆記" });
  await user.type(input, "Hello，世界");
  await user.selectOptions(
    screen.getByRole("combobox", { name: "介面語言" }),
    "en",
  );
  expect(document.documentElement.lang).toBe("en");
  expect(screen.getByRole("textbox", { name: "Markdown note" })).toHaveProperty(
    "value",
    "Hello，世界",
  );
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Language" }),
    "zh-TW",
  );
  expect(document.documentElement.lang).toBe("zh-TW");
  expect(screen.getByRole("heading", { name: "文件庫" })).toBeTruthy();
  await user.selectOptions(
    screen.getByRole("combobox", { name: "介面語言" }),
    "system",
  );
});

test("theme can override the device and return to its preference", async () => {
  const user = userEvent.setup();
  render(<App />);
  const theme = screen.getByRole("combobox", { name: "Theme" });
  for (const [value, scheme] of [
    ["dark", "dark"],
    ["light", "light"],
    ["system", "light dark"],
  ] as const) {
    await user.selectOptions(theme, value);
    expect(document.documentElement.style.colorScheme).toBe(scheme);
  }
});
