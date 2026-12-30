import { expect, test } from "@playwright/test";
import { watchForErrors } from "./errors";
import { answerFields } from "./answers";

for (const locale of ["en", "zh-TW"])
  test(
    "reimport changes only a fresh draw, while resume and replay stay on the original in " +
      locale,
    async ({ page }) => {
      const errors = watchForErrors(page);
      const t = (en: string, zh: string) => (locale === "en" ? en : zh);
      async function press(en: string, zh: string) {
        const button = page.getByRole("button", {
          name: t(en, zh),
          exact: true,
        });
        await expect(button).toBeEnabled();
        await button.press("Enter");
      }
      const upload = (source: string) =>
        page.locator("input[type=file]").setInputFiles({
          name: "README.md",
          mimeType: "text/markdown",
          buffer: Buffer.from(source),
        });
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      await upload("# Sender\n\nProducer Producer.");
      await press("Start practice", "開始練習");
      const fields = answerFields(page);
      await fields.first().fill("Pro");
      await press("Pause", "暫停");
      await page.goto("/#/library");
      await upload("# Receiver\n\n**Consumer**.");
      await press("Preview changes", "預覽變更");
      const preview = page.getByRole("region", {
        name: t("Revision preview", "版本變更預覽"),
      });
      await expect(preview).toContainText(t("Removed 1", "移除 1"));
      await expect(preview).toContainText(t("Added 1", "新增 1"));
      await expect(
        page.getByRole("radio", { name: t("Sentence", "句子") }),
      ).toHaveCount(0);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await press("Update document", "更新文件");
      await expect(
        page.getByRole("textbox", {
          name: t("Markdown note", "Markdown 筆記"),
        }),
      ).toHaveValue("# Receiver\n\n**Consumer**.");
      await page.reload();
      await press("Resume", "繼續練習");
      const title = page.getByRole("article").getByRole("heading");
      await expect(title).toHaveText("Sender");
      await expect(fields.last()).toHaveValue("Pro");
      await fields.last().press("Alt+r");
      await press("Finish practice", "結束練習");
      await press("Replay selection", "重練原題");
      await expect(title).toHaveText("Sender");
      await expect(fields).toHaveCount(2);
      page.once("dialog", (d) => d.accept());
      await press("Fresh draw", "重新抽題");
      await expect(title).toHaveText("Receiver");
      await expect(fields).toHaveCount(1);
      await fields.first().fill("Consumer");
      await expect(fields).toHaveCount(0);
      expect(errors).toEqual([]);
    },
  );
