import { expect, test, type Locator } from "@playwright/test";
import { watchForErrors } from "../../e2e/errors";
import { technicalNote } from "./technicalNote";
import { observePractice } from "./observePractice";

for (const kb of [100, 500, 1000]) {
  test(kb + " KB Word analysis and practice", async ({ page, browser }) => {
    const errors = watchForErrors(page);
    const buffer = technicalNote(kb);
    expect(buffer.byteLength).toBe(kb * 1000);
    await page.addInitScript(observePractice);
    await page.goto("/");
    await page.getByLabel("Markdown file").setInputFiles({
      name: "services.md",
      mimeType: "text/markdown",
      buffer,
    });
    await expect(
      page.getByRole("button", { name: "Open services.md" }),
    ).toBeVisible();
    await page
      .getByRole("combobox", { name: "Question amount" })
      .selectOption("count");
    const count = page.getByRole("spinbutton", { name: "Item count" });
    const requested = kb === 1000 ? 500 : 20;
    await count.fill(String(requested));
    await count.blur();
    const start = await timeToPractice(
      page.getByRole("button", { name: "Start practice", exact: true }),
    );
    const fields = page.locator("article [data-item]");

    const draw = await page.evaluate(() => window.draw);

    expect(draw.candidates).toBeGreaterThanOrEqual(kb * 10);
    expect(draw.selected).toBe(requested);
    expect(draw.analysis).toBeGreaterThan(0);
    if (kb < 1000)
      expect(draw.analysis).toBeLessThanOrEqual(kb === 100 ? 1000 : 3000);
    await expect(fields).toHaveCount(draw.positions);
    const first = fields.first();
    await first.pressSequentially("gateway-");
    await expect(first).toHaveValue("gateway-");
    const latency = await page.evaluate(() => window.latency);
    expect(latency).toHaveLength(8);
    expect(Math.max(...latency)).toBeLessThanOrEqual(50);
    await page.keyboard.press("0");
    await expect(page.locator('article [data-item="1"]')).toHaveCount(0);
    const grading = await page.evaluate(() => window.grading);
    if (kb === 100) {
      const copies = page.locator('article [data-item="2"]');
      await expect(copies).toHaveCount(500);
      await copies.first().pressSequentially("draft");
      await expect(copies.last()).toHaveValue("draft");
      const repeated = await page.evaluate(() => window.latency.slice(-5));
      console.log("PERF 500 copies", Math.max(...repeated));
      expect(repeated).toHaveLength(5);
      expect(Math.max(...repeated)).toBeLessThanOrEqual(50);
    } else await fields.first().fill("draft");
    await page
      .getByRole("button", { name: "Pause", exact: true })
      .press("Enter");
    await expect(page.getByText("Practice paused")).toBeVisible();
    await page.goto("/");
    const resume = await timeToPractice(
      page.getByRole("button", { name: "Resume", exact: true }),
    );
    await expect(fields.first()).toHaveValue("draft");
    console.log(
      "PERF",
      browser.version(),
      kb,
      JSON.stringify({
        ...draw,
        start,
        typing: Math.max(...latency),
        grading,
        resume,
      }),
    );
    expect(grading).toBeLessThanOrEqual(50);
    expect(resume).toBeLessThanOrEqual(1000);
    expect(errors).toEqual([]);
  });
}

// Count from the action itself through the first laid out answer in a frame.
async function timeToPractice(button: Locator) {
  return button.evaluate(
    (el) =>
      new Promise<number>((resolve) => {
        function ready() {
          if (
            document.querySelector<HTMLElement>("article [data-item]")
              ?.offsetHeight
          )
            resolve(performance.now() - started);
          else requestAnimationFrame(ready);
        }
        const started = performance.now();
        if (!(el instanceof HTMLButtonElement))
          throw new Error("Expected practice action");
        el.click();
        requestAnimationFrame(ready);
      }),
    undefined,
    { timeout: 15000 },
  );
}

test("one Word with 1,500 Occurrences mirrors input without blocking a keystroke", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.addInitScript(observePractice);
  await page.goto("/");
  await page.getByLabel("Markdown file").setInputFiles({
    name: "repeated.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("Redis\n\n".repeat(1500)),
  });
  await expect(
    page.getByRole("button", { name: "Open repeated.md" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Start practice", exact: true })
    .press("Enter");
  const fields = page.locator("article [data-item]");
  await expect(fields).toHaveCount(1500);
  await fields.last().pressSequentially("Redi");
  await expect(fields.first()).toHaveValue("Redi");
  const latency = await page.evaluate(() => window.latency);
  console.log("PERF 1500 copies", Math.max(...latency));
  expect(latency).toHaveLength(4);
  expect(Math.max(...latency)).toBeLessThanOrEqual(50);
  expect(errors).toEqual([]);
});
