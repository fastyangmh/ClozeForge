import { test, expect, type Page } from "@playwright/test";
import { watchForErrors } from "../../e2e/errors";
import { importNote } from "./observePractice";
import { technicalNote } from "./technicalNote";

// Force a slow first match on bounded synthetic input in the real worker.
const note = "a".repeat(42) + "!\n\n" + technicalNote(100).toString();
async function startRule(page: Page) {
  const errors = watchForErrors(page);
  await importNote(page, Buffer.from(note));
  const editor = page.getByRole("textbox", { name: "Markdown note" });
  await page.getByText("Regex rules").click();
  await page.getByRole("button", { name: "Add rule" }).press("Enter");
  await page
    .getByRole("combobox", { name: "Rule type 1" })
    .selectOption("extract");
  await page.getByRole("textbox", { name: "Pattern 1" }).fill("^(a+)+$");
  const worker = page.waitForEvent("worker");
  await page
    .getByRole("button", { name: "Start practice", exact: true })
    .press("Enter");
  const closed = (await worker).waitForEvent("close");
  await page.waitForFunction(() => window.ruleStart > 0, undefined, {
    timeout: 5000,
  });
  const cancel = page.getByRole("button", {
    name: "Cancel analysis",
    exact: true,
  });
  async function stopped(text: string) {
    await closed;
    const ms = await page.evaluate(() => window.ruleDuration);
    console.log("PERF", test.info().title, ms);
    expect(ms).toBeGreaterThan(0);
    await expect(cancel).toHaveCount(0);
    await expect(page.getByRole("article")).toHaveCount(0);
    await expect(editor).toHaveValue(text);
    expect(errors).toEqual([]);
    return ms;
  }
  return { editor, cancel, stopped };
}

test("cancel a slow rule", async ({ page }) => {
  const { cancel, stopped } = await startRule(page);
  await cancel.press("Enter");
  expect(await stopped(note)).toBeLessThan(1500);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("edit a large note during a slow rule", async ({ page }) => {
  const { editor, stopped } = await startRule(page);
  await editor.press("Control+End");
  await page.keyboard.type("Redis");
  expect(await stopped(note + "Redis")).toBeLessThan(1500);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("timeout a slow rule", async ({ page }) => {
  const { stopped } = await startRule(page);
  expect(await stopped(note)).toBeGreaterThanOrEqual(1490);
  await expect(page.getByRole("alert")).toContainText("Rule 1 timed out");
});
