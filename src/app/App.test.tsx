// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "./App";

afterEach(() => {
  cleanup();
  vi.resetModules();
});

test("identifies the application on first visit", () => {
  render(<App />);
  expect(screen.getByRole("heading", { name: "ClozeForge" })).toBeTruthy();
});

test("mounts the application in the page root", async () => {
  const root = document.createElement("div");
  root.id = "root";
  document.body.append(root);
  try {
    await import("./main");
    expect(await within(root).findByRole("main")).toBeTruthy();
  } finally {
    root.remove();
  }
});

test("reports a missing application root on a broken host page", async () => {
  await expect(import("./main")).rejects.toThrow("Missing application root");
});
