import { missTabNotifications } from "./notifications";
import { expect, test, type Page } from "@playwright/test";
import { watchForErrors } from "./errors";
import { answerFields } from "./answers";

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}
async function session(page: Page, locale = "en") {
  await page.goto("/");
  await page.getByRole("combobox", { name: "Language" }).selectOption(locale);
  await page.getByRole("textbox").fill("# Cache\n\nRedis");
  await button(page, locale === "en" ? "Start practice" : "開始練習").click();
  await answerFields(page).fill("R");
  await button(page, locale === "en" ? "Pause" : "暫停").click();
}
for (const locale of ["en", "zh-TW"])
  test(
    "exclusive takeover, closing the owner and exactly one settlement in " +
      locale,
    async ({ context, page }) => {
      const t = (en: string, zh: string) => (locale === "en" ? en : zh);
      const resume = t("Resume", "繼續練習"),
        take = t("Take over", "接管練習");
      const errors = watchForErrors(page);
      await session(page, locale);
      const second = await context.newPage();
      const more = watchForErrors(second);
      await second.goto("/");
      await expect(button(second, take)).toBeVisible();
      await expect(button(second, resume)).toHaveCount(0);
      await button(page, resume).click();
      await answerFields(page).fill("Re");
      second.once("dialog", (d) => d.dismiss());
      await button(second, take).press("Enter");
      await expect(answerFields(page)).toHaveValue("Re");
      second.once("dialog", (d) => d.accept());
      await button(second, take).press("Enter");
      await expect(answerFields(second)).toHaveValue("Re");
      await expect(button(page, take)).toBeVisible();
      await expect(answerFields(page)).toHaveCount(0);
      await answerFields(second).fill("Red");
      await button(second, t("Pause", "暫停")).click();
      await second.close();
      await button(page, resume).click();
      await expect(answerFields(page)).toHaveValue("Red");
      const reader = await context.newPage();
      const readErrors = watchForErrors(reader);
      await reader.goto("/");
      await expect(button(reader, take)).toBeVisible();
      await answerFields(page).fill("Redis");
      await button(page, t("Finish practice", "結束練習")).press("Enter");
      await expect(button(reader, take)).toHaveCount(0);
      await reader.goto("/#/report");
      await expect(reader.locator("dd").first()).toHaveText("100%");
      expect(
        await reader.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(errors.concat(more, readErrors)).toEqual([]);
      await reader.close();
    },
  );

test("a tab reading another session may practice a separate document without discarding it", async ({
  page,
  context,
}) => {
  await session(page);
  const second = await context.newPage();
  await second.goto("/");
  await expect(button(second, "Take over")).toBeVisible();
  await second
    .getByRole("textbox", { name: "Markdown note" })
    .fill("# Other\n\nKafka");
  await button(second, "Start practice").click();
  await button(page, "Resume").click();
  await answerFields(page).fill("Redis");
  await answerFields(second).fill("Kafka");
  await Promise.all([
    button(page, "Finish practice").click(),
    button(second, "Finish practice").click(),
  ]);
  for (const tab of [page, second])
    await expect(tab.getByRole("alert")).toHaveCount(0);
  await second.reload();
  await expect(second.locator("dd").first()).toHaveText("100%");
  await second.close();
});

test("a stale Markdown editor preserves its local text and cannot replace a newer revision", async ({
  page,
  context,
}) => {
  const errors = watchForErrors(page);
  await page.goto("/");
  await page.getByRole("textbox").fill("# Cache\n\nRedis");
  await button(page, "Save note").click();
  await page.getByRole("link", { name: "Open document" }).click();
  const other = await context.newPage();
  const more = watchForErrors(other);
  await other.goto(page.url());
  for (const tab of [page, other]) await button(tab, "Edit Markdown").click();
  const source = page.getByRole("textbox", { name: "Document source" });
  await other.getByRole("textbox", { name: "Document source" }).fill("Kafka");
  await expect(other.getByText("Draft saved locally")).toBeVisible();
  await source.fill("Older tab edits");
  await expect(page.getByRole("alert")).toContainText("Could not save");
  await button(other, "Preview changes").click();
  await button(other, "Save changes").click();
  await expect(other.locator("pre")).toHaveText("Kafka");
  await expect(page.getByRole("alert")).toContainText("changed in another tab");
  await expect(source).toHaveValue("Older tab edits");
  page.once("dialog", (d) => d.accept());
  const file = page.waitForEvent("download");
  await button(page, "Export draft").click();
  const { readFile } = await import("node:fs/promises");
  expect(await readFile(await (await file).path(), "utf8")).toBe(
    "Older tab edits",
  );
  await expect(source).toHaveJSProperty("readOnly", true);
  await expect(button(page, "Save changes")).toHaveCount(0);
  await button(page, "Reload").click();
  await expect(page.locator("pre")).toHaveText("Kafka");
  expect(errors.concat(more)).toEqual([]);
  await other.close();
});

for (const operation of ["upgrade", "delete"] as const)
  test(
    "stop old tabs and release database connections for " + operation,
    async ({ page, context }) => {
      const errors = watchForErrors(page);
      await session(page);
      const other = await context.newPage();
      const more = watchForErrors(other);
      await other.goto("/");
      await expect(button(other, "Take over")).toBeVisible();
      await other.evaluate(async (op) => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const req = indexedDB.open("ClozeForge");
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        const version = db.version;
        db.close();
        await new Promise<void>((resolve, reject) => {
          const req =
            op === "upgrade"
              ? indexedDB.open("ClozeForge", version + 1)
              : indexedDB.deleteDatabase("ClozeForge");
          req.onsuccess = () => {
            req.result?.close();
            resolve();
          };
          req.onerror = () => reject(req.error);
        });
      }, operation);
      for (const tab of [page, other]) {
        await expect(tab.getByRole("alert")).toContainText(
          operation === "upgrade" ? "database upgrade" : "data was deleted",
        );
        await expect(button(tab, "Reload")).toBeVisible();
        await expect(button(tab, "Resume")).toHaveCount(0);
        await expect(button(tab, "Take over")).toHaveCount(0);
      }
      expect(errors.concat(more)).toEqual([]);
      await other.close();
    },
  );

test("Replace invalidates existing views and reload reads the new library", async ({
  page,
  context,
}) => {
  await session(page);
  const other = await context.newPage();
  await other.goto("/#/settings");
  other.once("dialog", (d) => d.accept());
  const download = other.waitForEvent("download");
  await button(other, "Download backup").click();
  await other
    .getByLabel("JSON backup")
    .setInputFiles(await (await download).path());
  await expect(other.getByRole("table")).toBeVisible();
  other.once("dialog", (d) => d.accept());
  await button(other, "Replace library").click();
  await expect(other.getByRole("status")).toHaveText("Backup restored.");
  await expect(page.getByRole("alert")).toContainText("library was replaced");
  await expect(button(page, "Resume")).toHaveCount(0);
  await button(page, "Reload").click();
  await expect(button(page, "Take over")).toBeVisible();
  await other.close();
  await button(page, "Resume").click();
  await expect(answerFields(page)).toHaveValue("R");
});

test("an isolated stale tab cannot settle a second time after a takeover", async ({
  page,
  context,
}) => {
  const errors = watchForErrors(page);
  await missTabNotifications(page);
  await session(page);
  const next = await context.newPage();
  const more = watchForErrors(next);
  await next.goto("/");
  next.once("dialog", (d) => d.accept());
  await button(next, "Take over").click();
  await expect(answerFields(next)).toHaveValue("R");
  await button(page, "Resume").click();
  await answerFields(page).press("Alt+r");
  await expect(page.getByRole("alert")).toContainText(
    "Practice progress could not be saved",
  );
  await answerFields(next).fill("Redis");
  await button(next, "Finish practice").click();
  await expect(next.locator("dd").first()).toHaveText("100%");
  await button(page, "Finish practice").click();
  await expect(page.locator("dd").first()).toHaveText("100%");
  await next.goto("/#/settings");
  next.once("dialog", (d) => d.accept());
  const download = next.waitForEvent("download");
  await button(next, "Download backup").click();
  const { readFile } = await import("node:fs/promises");
  const data = JSON.parse(
    await readFile(await (await download).path(), "utf8"),
  );
  expect(data.history).toHaveLength(1);
  expect(data.history[0].results[0].outcome).toBe("recalled");
  expect(data.progress).toHaveLength(0);
  expect(data.writers).toBeUndefined();
  expect(errors.concat(more)).toEqual([]);
  await next.close();
});

test("two concurrent sessions keep their own reports through retries", async ({
  page,
  context,
}) => {
  const errors = watchForErrors(page);
  await session(page);
  await button(page, "Resume").click();
  await answerFields(page).press("Alt+r");
  await button(page, "Finish practice").click();
  await button(page, "Retry forgotten items").click();
  await answerFields(page).first().waitFor();
  const second = await context.newPage();
  const more = watchForErrors(second);
  await second.goto("/");
  await expect(button(second, "Take over")).toBeVisible();
  await second
    .getByRole("textbox", { name: "Markdown note" })
    .fill("# Other\n\nKafka");
  await button(second, "Start practice").click();
  await answerFields(second).fill("Kafka");
  await button(second, "Finish practice").click();
  await expect(second.locator("dd").first()).toHaveText("100%");
  await answerFields(page).press("Alt+r");
  await button(page, "Finish round").click();
  await expect(page.locator("dd").first()).toHaveText("0%");
  await expect(page.getByText("Retry rounds 1")).toBeVisible();
  await expect(second.locator("dd").first()).toHaveText("100%");
  expect(errors.concat(more)).toEqual([]);
  await second.close();
});
