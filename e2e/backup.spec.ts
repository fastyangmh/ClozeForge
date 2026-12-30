import { expect, test, type Page } from "@playwright/test";
import { answerFields } from "./answers";
import { watchForErrors } from "./errors";

for (const locale of ["en", "zh-TW"]) {
  test(
    "move a paused retry and replay into a fresh profile in " + locale,
    async ({ page, browser, baseURL }) => {
      const text = (en: string, zh: string) => (locale === "en" ? en : zh);
      const press = (p: Page, en: string, zh: string) =>
        p
          .getByRole("button", { name: text(en, zh), exact: true })
          .press("Enter");
      const errors = watchForErrors(page);
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      await page.getByRole("textbox").fill("# Cache\n\nRe**dis** and Redis");
      await press(page, "Start practice", "開始練習");
      await answerFields(page).first().press("Alt+r");
      await press(page, "Finish practice", "結束練習");
      await press(page, "Retry forgotten items", "重試遺忘項目");
      await answerFields(page).last().fill("Re");
      await press(page, "Pause", "暫停");
      await page.goto("/#/settings");
      const warnings: string[] = [];
      page.once("dialog", async (dialog) => {
        warnings.push(dialog.message());
        await dialog.accept();
      });
      const exported = page.waitForEvent("download");
      await press(page, "Download backup", "下載備份");
      const file = await (await exported).path();
      expect(warnings[0]).toContain(text("plaintext", "明文"));
      const other = await browser.newPage({
        locale,
        viewport: page.viewportSize(),
      });
      const secondErrors = watchForErrors(other);
      try {
        await other.goto(baseURL + "/#/settings");
        const input = other.getByLabel(text("JSON backup", "JSON 備份"));
        await input.setInputFiles({
          name: "bad.json",
          mimeType: "application/json",
          buffer: Buffer.from('{"format":"unsupported"}'),
        });
        await expect(other.getByRole("alert")).toBeVisible();
        await expect(other.getByRole("table")).toHaveCount(0);
        const chooser = other.waitForEvent("filechooser");
        await press(other, "Choose backup", "選擇備份檔");
        await (await chooser).setFiles(file);
        const preview = other.getByRole("region", {
          name: text("Restore preview", "還原預覽"),
        });
        await expect(
          preview.getByRole("row").last().getByRole("cell"),
        ).toHaveText(["0", "1"]);
        await expect(
          preview.getByRole("button", {
            name: text("Download current backup", "下載目前的備份"),
          }),
        ).toBeVisible();
        expect(
          await other.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        other.once("dialog", (dialog) => dialog.dismiss());
        await press(other, "Replace library", "取代文件庫");
        await expect(preview).toBeVisible();
        other.once("dialog", (dialog) => dialog.accept());
        await press(other, "Replace library", "取代文件庫");
        await expect(other.getByRole("status")).toHaveText(
          text("Backup restored.", "已還原備份。"),
        );
        await other.goto(baseURL + "/");
        await other.reload();
        await press(other, "Resume", "繼續練習");
        const fields = answerFields(other);
        await expect(fields).toHaveCount(2);
        await expect(fields.last()).toHaveValue("Re");
        await fields.last().fill("Redis");
        await press(other, "Finish round", "結束回合");
        await expect(
          other.getByText(text("Recovered 1", "已恢復 1")),
        ).toBeVisible();
        await expect(
          other.getByText(text("Forgetting count 1", "累積遺忘次數 1")),
        ).toBeVisible();
        await press(other, "Replay selection", "重練原題");
        await expect(fields).toHaveCount(2);
        await expect(fields.first()).toHaveValue("");
        expect(errors.concat(secondErrors)).toEqual([]);
      } finally {
        await other.close();
      }
    },
  );
}

test("a stale tab cannot revive an exercise after Replace, and a restored paste survives reload", async ({
  page,
  context,
}) => {
  const errors = watchForErrors(page);
  // Model an old tab that missed the replacement broadcast. Normal tabs
  // invalidate immediately (tabs.spec). This one must still reject a write.
  await page.addInitScript(() =>
    Object.defineProperty(window, "BroadcastChannel", { value: undefined }),
  );
  await page.goto("/");
  const markdown = page.getByRole("textbox", { name: "Markdown note" });
  await markdown.fill("Unsaved note");
  await page.goto("/#/settings");
  page.once("dialog", (dialog) => dialog.accept());
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download backup" }).click();
  const incoming = await (await file).path();
  await page.goto("/");
  await markdown.fill("Redis");
  await page.getByRole("button", { name: "Start practice" }).click();
  await answerFields(page).fill("Red");
  await page.getByRole("button", { name: "Pause" }).click();
  const other = await context.newPage();
  const otherErrors = watchForErrors(other);
  try {
    await other.goto("/#/settings");
    await other.getByLabel("JSON backup").setInputFiles(incoming);
    await expect(other.getByRole("row").last().getByRole("cell")).toHaveText([
      "1",
      "0",
    ]);
    other.once("dialog", (dialog) => dialog.accept());
    await other.getByRole("button", { name: "Replace library" }).click();
    await expect(other.getByRole("status")).toHaveText("Backup restored.");
    await page.getByRole("button", { name: "Resume", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText(
      "Practice progress could not be saved",
    );
    await other.goto("/");
    await other.reload();
    await expect(
      other.getByRole("textbox", { name: "Markdown note" }),
    ).toHaveValue("Unsaved note");
    await expect(other.getByRole("alert")).toHaveCount(0);
    await expect(
      other.getByRole("button", { name: "Resume", exact: true }),
    ).toHaveCount(0);
    expect(errors.concat(otherErrors)).toEqual([]);
  } finally {
    await other.close();
  }
});
