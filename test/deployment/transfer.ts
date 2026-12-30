import type { Origins } from "./origins";
import { expect, type Page } from "@playwright/test";
import { watchForErrors } from "../../e2e/errors";
import { answerFields } from "../../e2e/answers";

function press(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true }).press("Enter");
}

async function pauseWithDraft(page: Page, draft: string) {
  await answerFields(page).fill(draft);
  await press(page, "Pause");
  await expect(page.getByText("Practice paused")).toBeVisible();
}
async function saveBackup(page: Page, origin: string, draft: string) {
  await pauseWithDraft(page, draft);
  await page.goto(origin + "/#/settings");
  const file = page.waitForEvent("download");
  page.once("dialog", (d) => d.accept());
  await press(page, "Download backup");
  return (await file).path();
}

async function openOffline(page: Page, origin: string) {
  await page.context().setOffline(false);
  await page.goto(origin + "/#/settings");
  await expect(page.getByText("Ready offline", { exact: true })).toBeVisible();
  await page.context().setOffline(true);
  expect((await page.reload())?.fromServiceWorker()).toBe(true);
  await expect(page.getByLabel("JSON backup")).toBeAttached();
}

async function restore(
  page: Page,
  origin: string,
  file: string,
  draft: string,
) {
  await openOffline(page, origin);
  const worker = page.waitForEvent("worker");
  await page.getByLabel("JSON backup").setInputFiles(file);
  await worker;
  const preview = page.getByRole("region", { name: "Restore preview" });
  await expect(
    preview.getByRole("row", { name: /Unfinished/ }).getByRole("cell"),
  ).toHaveText(["0", "1"]);
  page.once("dialog", (d) => d.accept());
  await press(page, "Replace library");
  await expect(page.getByRole("status")).toContainText("Backup restored.");
  await page.goto(origin + "/#/library");
  await press(page, "Resume");
  await expect(answerFields(page)).toHaveValue(draft);
}

export async function transferLibrary(
  page: Page,
  { preview, staticOrigin, container }: Origins,
  restart: () => void,
) {
  const errors = watchForErrors(page);
  const context = page.context();
  await openOffline(page, preview);
  await page.goto(preview + "/#/library");
  await page.getByRole("textbox").fill("# Cache\n\nRedis");
  const worker = page.waitForEvent("worker");
  await press(page, "Start practice");
  await worker;
  const first = await saveBackup(page, preview, "R");
  await restore(page, staticOrigin, first, "R");
  const second = await saveBackup(page, staticOrigin, "Re");
  await restore(page, container, second, "Re");
  await pauseWithDraft(page, "Red");
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Resume", exact: true }),
  ).toBeVisible();

  // Require the next navigation to reach the restarted server. Only this
  // isolated browser profile's worker is removed. IndexedDB stays intact.
  expect(
    await page.evaluate(async () =>
      (await navigator.serviceWorker.ready).unregister(),
    ),
  ).toBe(true);
  await context.setOffline(false);
  await page.close();
  restart();
  const again = await context.newPage();
  const after = watchForErrors(again);
  const response = await again.goto(container + "/#/library");
  expect(response?.status()).toBe(200);
  expect(response?.fromServiceWorker()).toBe(false);
  await press(again, "Resume");
  await expect(answerFields(again)).toHaveValue("Red");
  await answerFields(again).press("End");
  await again.keyboard.type("is");
  await expect(again.getByRole("article").locator("mark")).toHaveText("Redis");
  await press(again, "Finish practice");
  const fresh = again.getByRole("button", { name: "Fresh draw", exact: true });
  await expect(fresh).toBeVisible();
  await again.reload();
  await expect(fresh).toBeVisible();
  expect([...errors, ...after]).toEqual([]);
}
