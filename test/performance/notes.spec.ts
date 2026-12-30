import { expect, test, type Locator, type Page } from "@playwright/test";
import { watchForErrors } from "../../e2e/errors";
import { technicalNote } from "./technicalNote";
import { importNote } from "./observePractice";

function median(values: number[]) {
  return values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]!;
}

for (const kb of [100, 500, 1000]) {
  test(kb + " KB Word analysis and practice", async ({ browser }) => {
    test.setTimeout(60_000);
    const measurements = [];
    for (let sample = 0; sample < 3; sample++) {
      const page = await browser.newPage();
      try {
        const result = await practice(page, kb);
        console.log("PERF", browser.version(), kb, JSON.stringify(result));
        measurements.push(result);
      } finally {
        await page.close();
      }
    }
    if (kb < 1000)
      expect(median(measurements.map((r) => r.analysis))).toBeLessThanOrEqual(
        kb === 100 ? 1000 : 3000,
      );
    expect(median(measurements.map((r) => r.grading))).toBeLessThanOrEqual(50);
    expect(median(measurements.map((r) => r.resume))).toBeLessThanOrEqual(1000);
  });
}

async function practice(page: Page, kb: number) {
  const errors = watchForErrors(page);
  const buffer = technicalNote(kb);
  expect(buffer.byteLength).toBe(kb * 1000);
  await importNote(page, buffer);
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
  await expect(fields).toHaveCount(draw.positions);
  const typing = await typeDraft(fields.first(), "gateway-");
  await page.keyboard.press("0");
  await expect(page.locator('article [data-item="1"]')).toHaveCount(0);
  const grading = await page.evaluate(() => window.grading);
  expect(grading).toBeGreaterThan(0);
  if (kb === 100) {
    const copies = page.locator('article [data-item="2"]');
    await expect(copies).toHaveCount(500);
    console.log("PERF 500 copies", await typeDraft(copies.first(), "draft"));
    await expect(copies.last()).toHaveValue("draft");
  } else await fields.first().fill("draft");
  await page.getByRole("button", { name: "Pause", exact: true }).press("Enter");
  await expect(page.getByText("Practice paused")).toBeVisible();
  const initial = await page.evaluate(() => performance.timeOrigin);
  // Force document navigation, including startup and IndexedDB recovery.
  await page.goto("/?reopen");
  const resumed = await timeToPractice(
    page.getByRole("button", { name: "Resume", exact: true }),
  );
  expect(await page.evaluate(() => performance.timeOrigin)).toBeGreaterThan(
    initial,
  );
  await expect(fields.first()).toHaveValue("draft");
  await expect(fields).toHaveCount(draw.positions - 1);
  expect(errors).toEqual([]);
  return {
    ...draw,
    start: start.duration,
    typing,
    grading,
    load: resumed.clickedAt,
    resumeAction: resumed.duration,
    resume: resumed.readyAt,
  };
}

async function typeDraft(field: Locator, text: string) {
  await field.page().evaluate(() => {
    window.latency = [];
  });
  await field.pressSequentially(text);
  await expect(field).toHaveValue(text);
  const samples = await field.page().evaluate(() => window.latency);
  expect(samples).toHaveLength(text.length);
  const slowest = Math.max(...samples);
  expect(slowest).toBeLessThanOrEqual(50);
  return slowest;
}

async function timeToPractice(button: Locator) {
  return button.evaluate(
    (el) =>
      new Promise<{ clickedAt: number; readyAt: number; duration: number }>(
        (resolve) => {
          if (!(el instanceof HTMLButtonElement))
            throw new Error("Expected practice action");
          function ready() {
            if (
              document.querySelector<HTMLElement>("article [data-item]")
                ?.offsetHeight
            ) {
              const readyAt = performance.now();
              resolve({ clickedAt, readyAt, duration: readyAt - clickedAt });
            } else requestAnimationFrame(ready);
          }
          const clickedAt = performance.now();
          el.click();
          requestAnimationFrame(ready);
        },
      ),
    undefined,
    { timeout: 15000 },
  );
}

test("one Word with 1,500 Occurrences mirrors input without blocking a keystroke", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await importNote(page, Buffer.from("Redis\n\n".repeat(1500)));
  await page
    .getByRole("button", { name: "Start practice", exact: true })
    .press("Enter");
  const fields = page.locator("article [data-item]");
  await expect(fields).toHaveCount(1500);
  console.log("PERF 1500 copies", await typeDraft(fields.last(), "Redi"));
  await expect(fields.first()).toHaveValue("Redi");
  expect(errors).toEqual([]);
});
