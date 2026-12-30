import { expect, test, type Download } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { watchForErrors } from "./errors";

async function downloadedJson(file: Promise<Download>) {
  return JSON.parse(await readFile(await (await file).path(), "utf8"));
}

for (const locale of ["en", "zh-TW"]) {
  test(
    "a confirmed external file resets the reminder and erasure is separate from trash in " +
      locale,
    async ({ page, context }) => {
      const t = (en: string, zh: string) => (locale === "en" ? en : zh);
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      const press = async (name: string) => {
        await expect(button(name)).toBeEnabled();
        await button(name).press("Enter");
      };
      const errors = watchForErrors(page);
      const start = Date.UTC(2026, 0, 1);
      const day = 86400000;
      await page.clock.setFixedTime(start);
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "storage", {
          configurable: true,
          value: {
            estimate: async () => ({ usage: 95000000, quota: 100000000 }),
            persisted: async () => false,
            persist: async () => false,
          },
        });
      });
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      const input = page.getByRole("textbox");
      await input.fill("Redis");
      await press(t("Save note", "儲存筆記"));
      await expect(button(t("Open Redis", "開啟 Redis"))).toBeVisible();
      const due = page.getByRole("link", {
        name: t("Time to back up your library", "該備份文件庫了"),
      });
      await page.clock.setFixedTime(start + day * 30 - 1);
      await page.reload();
      await expect(button(t("Open Redis", "開啟 Redis"))).toBeVisible();
      await expect(due).toHaveCount(0);
      await page.clock.setFixedTime(start + day * 30);
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await due.press("Enter");
      await expect(page.getByText(/95 MB.*100 MB/)).toBeVisible();
      await expect(
        page.getByText(/Space is low|儲存空間即將用盡/),
      ).toBeVisible();
      await press(t("Request persistent storage", "要求持久儲存"));
      await expect(page.getByRole("alert")).toContainText(
        t("not granted", "未核准"),
      );
      const reminders = page.getByRole("checkbox", { name: /30/ });
      await expect(reminders).toBeChecked();
      await reminders.press("Space");
      await expect(reminders).not.toBeChecked();
      await page.reload();
      await expect(reminders).not.toBeChecked();
      await reminders.press("Space");
      await expect(reminders).toBeChecked();
      await page.goto("/#/library");
      await due.press("Enter");
      const backup = t("Download backup", "下載備份");
      const saved = t("I saved the file", "已儲存備份");
      await page.evaluate(() => {
        const create = URL.createObjectURL;
        URL.createObjectURL = (blob) => {
          if (blob instanceof Blob && blob.type === "application/json") {
            URL.createObjectURL = create;
            throw new Error("Unavailable");
          }
          return create(blob);
        };
      });
      page.once("dialog", (d) => d.accept());
      await press(backup);
      await expect(page.getByRole("alert")).toContainText(
        t("Could not export", "無法匯出"),
      );
      await expect(button(saved)).toHaveCount(0);
      await page.goto("/#/library");
      await due.press("Enter");
      const download = page.waitForEvent("download");
      page.once("dialog", (d) => d.accept());
      await press(backup);
      const data = await downloadedJson(download);
      expect(data.versions[0].source).toBe("Redis");
      await expect(page.locator("main time")).toHaveCount(0);
      await press(saved);
      await expect(page.locator("main time")).toHaveAttribute(
        "datetime",
        new Date(start + day * 30).toISOString(),
      );
      await page.reload();
      await page.goto("/#/library");
      await expect(button(t("Open Redis", "開啟 Redis"))).toBeVisible();
      await expect(due).toHaveCount(0);
      await input.fill("Kafka");
      await press(t("Save note", "儲存筆記"));
      await expect(button(t("Open Kafka", "開啟 Kafka"))).toBeVisible();
      page.once("dialog", (d) => d.accept());
      await press(t("Move to trash Redis", "移至垃圾桶 Redis"));
      await expect(page.getByText(t("Trash (1)", "垃圾桶 (1)"))).toBeVisible();
      await page.clock.setFixedTime(start + day * 60);
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await due.press("Enter");
      const empty = t("Empty trash (1)", "清空垃圾桶 (1)");
      const erase = t("Erase all local data", "清除全部本機資料");
      page.once("dialog", (d) => d.accept());
      await press(empty);
      await expect(button(empty)).toHaveCount(0);
      const messages: string[] = [];
      page.once("dialog", (d) => {
        messages.push(d.message());
        return d.dismiss();
      });
      await press(erase);
      await expect.poll(() => messages.length).toBe(1);
      expect(messages[0]).toContain(t("Documents 1", "文件 1"));
      expect(messages[0]).toContain(t("cannot be undone", "無法復原"));
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      const other = await context.newPage();
      const more = watchForErrors(other);
      try {
        await other.goto("/");
        await expect(
          other.getByRole("button", { name: t("Open Kafka", "開啟 Kafka") }),
        ).toBeVisible();
        page.once("dialog", (d) => d.accept());
        const reload = page.waitForEvent("load");
        await press(erase);
        await reload;
        await expect(
          page.getByRole("button", { name: "Download backup" }),
        ).toBeVisible();
        await expect(other.getByRole("alert")).toContainText(
          t("library was replaced", "已取代文件庫"),
        );
        await expect(page.locator("main time")).toHaveCount(0);
        const counts = await page.evaluate(async () => {
          const db = await new Promise<IDBDatabase>((resolve, reject) => {
            const request = indexedDB.open("ClozeForge");
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
          const result = await Promise.all(
            Array.from(db.objectStoreNames)
              .filter((name) => name !== "replacements")
              .map(
                (name) =>
                  new Promise<number>((resolve, reject) => {
                    const request = db
                      .transaction(name)
                      .objectStore(name)
                      .count();
                    request.onsuccess = () => resolve(request.result);
                    request.onerror = () => reject(request.error);
                  }),
              ),
          );
          db.close();
          return result;
        });
        expect(counts.length).toBeGreaterThan(10);
        expect(counts.every((count) => count === 0)).toBe(true);
        expect(errors.concat(more)).toEqual([]);
      } finally {
        await other.close();
      }
    },
  );
}

test("a quota failure exposes unsaved text, a rescue file and a retry", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.goto("/");
  await page.getByRole("textbox").fill("Redis");
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (value, key) {
      if (this.name === "documents") {
        IDBObjectStore.prototype.add = add;
        throw new DOMException("No space", "QuotaExceededError");
      }
      return add.call(this, value, key);
    };
  });
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByRole("alert")).toContainText("unsaved");
  const download = page.waitForEvent("download");
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("button", { name: "Export unsaved changes" })
    .press("Enter");
  const file = await downloadedJson(download);
  expect(file.draft).toBe("Redis");
  await page.getByRole("button", { name: "Try again" }).press("Enter");
  await expect(page.getByRole("button", { name: "Open Redis" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(errors).toEqual([]);
});
