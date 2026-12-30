import { acceptDiscard } from "./discard";
import { expect, test } from "@playwright/test";
import { watchForErrors } from "./errors";

for (const locale of ["en", "zh-TW"]) {
  test(
    "repeated Occurrences of one Practice Item, replay and fresh draw in " +
      locale,
    async ({ page }) => {
      const errors = watchForErrors(page);
      const zh = locale === "zh-TW";
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      await page
        .getByRole("textbox")
        .fill("# Kafka\n\nKafka and **Kafka**, Kaf**ka**.\n\n`Kafka`");
      await page
        .getByRole("button", { name: zh ? "開始練習" : "Start practice" })
        .click();
      const article = page.getByRole("article");
      await expect(
        page.getByText(zh ? "1 個練習項目" : "1 item"),
      ).toBeVisible();
      await expect(
        page.getByText(zh ? "3 個挖空位置" : "3 positions"),
      ).toBeVisible();
      await expect(article.getByRole("heading")).toHaveText("Kafka");
      await expect(article.locator("code")).toHaveText("Kafka");
      const answers = article.getByRole("textbox");
      await expect(answers).toHaveCount(3);
      await answers.last().fill("Ka");
      await expect(answers.first()).toHaveValue("Ka");
      await page.keyboard.type("fka");
      await page.keyboard.press("Enter");
      await expect(answers).toHaveCount(0);
      await expect(article.locator("p").first()).toHaveText(
        "Kafka and Kafka, Kafka.",
      );
      await expect(article.locator("h1 mark, code mark")).toHaveCount(0);
      acceptDiscard(page);
      await page
        .getByRole("button", { name: zh ? "重練原題" : "Replay selection" })
        .press("Enter");
      await expect(answers).toHaveCount(3);
      await answers.first().fill("wrong");
      acceptDiscard(page);
      await page
        .getByRole("button", { name: zh ? "重新抽題" : "Fresh draw" })
        .click();
      await expect(answers.first()).toHaveValue("");
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(errors).toEqual([]);
    },
  );
}
