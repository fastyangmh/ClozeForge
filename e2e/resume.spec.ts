import { expect, test, type Page } from "@playwright/test";
import { watchForErrors } from "./errors";
import { answerFields } from "./answers";

async function start(page: Page) {
  await page.addInitScript(() => {
    const random = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (values) =>
      values instanceof Uint32Array && values.length === 1
        ? values.fill(0)
        : random(values);
  });
  await page.goto("/");
  await page
    .getByRole("textbox", { name: "Markdown note" })
    .fill("Redis Kafka 快取 MySQL Git Rust Nginx Vim Swift Java\n\n快取");
  await page.getByRole("button", { name: "Start practice" }).press("Enter");
  await expect(answerFields(page)).toHaveCount(3);
}

test("reload with a Chinese draft, completed sibling and hint, then resume the same occurrence from the Library", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await start(page);
  const fields = answerFields(page);
  await fields.first().fill("Redis");
  await fields.last().press("Alt+h");
  await fields.last().fill("快");
  await expect(
    page.getByText("2 characters · Hints 1 · Level 1"),
  ).toBeVisible();
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          new Promise<string>((resolve, reject) => {
            const req = indexedDB.open("ClozeForge");
            req.onerror = () => reject(req.error);
            req.onsuccess = () => {
              const db = req.result;
              if (!db.objectStoreNames.contains("progress")) {
                db.close();
                resolve("");
                return;
              }
              const rows = db
                .transaction("progress")
                .objectStore("progress")
                .getAll();
              rows.onsuccess = () => {
                resolve(rows.result[0]?.items[1]?.progress.draft ?? "");
                db.close();
              };
            };
          }),
      ),
    )
    .toBe("快");
  await page.reload();
  await page.goto("/");
  await page
    .getByRole("button", { name: "Resume", exact: true })
    .press("Enter");
  await expect(fields).toHaveCount(2);
  await expect(fields.last()).toBeFocused();
  await expect(fields.last()).toHaveValue("快");
  await expect(
    page.getByText("2 characters · Hints 1 · Level 1"),
  ).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "1");
  await fields.last().fill("快取");
  await page.getByRole("button", { name: "Finish practice" }).click();
  await expect(page.locator("dd")).toHaveText([
    "50%",
    "50%",
    "0%",
    "0%",
    "50%",
    "50%",
  ]);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Recently opened" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Resume" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("pause flushes the draft and Library offers cancel, discard and early finish", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await start(page);
  const fields = answerFields(page);
  await fields.first().fill("Red");
  await page.getByRole("button", { name: "Pause" }).press("Enter");
  await expect(page.getByText("Practice paused")).toBeVisible();
  await page.goto("/");
  const resume = page.getByRole("button", { name: "Resume", exact: true });
  const discard = page.getByRole("button", { name: "Discard", exact: true });
  page.once("dialog", (d) => d.dismiss());
  await discard.click();
  await resume.click();
  await expect(fields.first()).toHaveValue("Red");
  await fields.first().press("Alt+r");
  await page.goBack();
  await page.getByRole("button", { name: "Finish practice" }).click();
  await expect(page.locator("dd").nth(2)).toHaveText("100%");
  await page.getByRole("button", { name: "Retry forgotten items" }).click();
  await fields.first().fill("Re");
  await page.getByRole("button", { name: "Pause" }).click();
  await page.goto("/");
  await resume.click();
  await expect(fields.first()).toHaveValue("Re");
  await expect(page.getByText("Retry round 1")).toBeVisible();
  await page.goBack();
  page.once("dialog", (d) => d.accept());
  await discard.click();
  await expect(resume).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("interrupted progress writes show recovery export and retry actions", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await start(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args: Parameters<typeof put>) {
      if (this.name === "progress")
        throw new DOMException("Full", "QuotaExceededError");
      return put.apply(this, args);
    };
    Object.assign(window, {
      restoreWrites: () => {
        IDBObjectStore.prototype.put = put;
      },
    });
  });
  await answerFields(page).first().press("Alt+h");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("Practice progress could not be saved");
  page.once("dialog", (d) => d.accept());
  const download = page.waitForEvent("download");
  await alert.getByRole("button", { name: "Export progress" }).click();
  const path = await (await download).path();
  const { readFile } = await import("node:fs/promises");
  const data = JSON.parse(await readFile(path, "utf8"));
  expect(data.change.progress.items[0].progress.hints.events).toHaveLength(1);
  await page.evaluate(() =>
    (
      window as Window & typeof globalThis & { restoreWrites: () => void }
    ).restoreWrites(),
  );
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(alert).toHaveCount(0);
  await page.goto("/");
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await expect(
    page.getByText("5 characters · Hints 1 · Level 1"),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
