import { test, expect } from "@playwright/test";
import { watchForErrors } from "../../e2e/errors";
import { observePractice } from "./observePractice";

test("a slow extraction can be cancelled, interrupted by typing or stopped by the parent", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.addInitScript(observePractice);
  await page.goto("/");
  // A bounded input in the app's disposable worker. No delayed messages.
  const note = "a".repeat(42) + "!";
  const editor = page.getByRole("textbox", { name: "Markdown note" });
  await editor.fill(note);
  await page.getByText("Regex rules").click();
  await page.getByRole("button", { name: "Add rule" }).press("Enter");
  await page
    .getByRole("combobox", { name: "Rule type 1" })
    .selectOption("extract");
  await page.getByRole("textbox", { name: "Pattern 1" }).fill("^(a+)+$");
  const start = page.getByRole("button", {
    name: "Start practice",
    exact: true,
  });
  const cancel = page.getByRole("button", {
    name: "Cancel analysis",
    exact: true,
  });
  for (const action of ["cancel", "edit", "timeout"]) {
    const worker = page.waitForEvent("worker");
    await start.press("Enter");
    const closed = (await worker).waitForEvent("close");
    await page.waitForFunction(
      () => window.ruleStart > 0,
      {},
      { timeout: 3000 },
    );
    if (action === "cancel") await cancel.press("Enter");
    if (action === "edit") {
      await editor.press("End");
      await page.keyboard.type("Redis");
    }
    await closed;
    const ms = await page.evaluate(() => window.ruleDuration);
    console.log("PERF", action, ms);
    if (action === "timeout") {
      await expect(page.getByRole("alert")).toContainText("Rule 1 timed out");
      expect(ms).toBeGreaterThanOrEqual(1490);
    } else {
      expect(ms).toBeGreaterThan(0);
      expect(ms).toBeLessThan(1500);
      await expect(page.getByRole("alert")).toHaveCount(0);
    }
    await expect(cancel).toHaveCount(0);
    await expect(page.getByRole("article")).toHaveCount(0);
    await expect(editor).toHaveValue(
      note + (action === "cancel" ? "" : "Redis"),
    );
  }
  expect(errors).toEqual([]);
});
