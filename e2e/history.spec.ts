import { expect, test } from "@playwright/test";
import { watchForErrors } from "./errors";
import { answerFields } from "./answers";

for (const locale of ["en", "zh-TW"]) {
  test(
    "a Document keeps primary rates through reload and retry in " + locale,
    async ({ page }) => {
      const errors = watchForErrors(page);
      const text = (en: string, zh: string) => (locale === "en" ? en : zh);
      const press = (en: string, zh: string) =>
        page
          .getByRole("button", { name: text(en, zh), exact: true })
          .press("Enter");
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      await page.getByRole("textbox").fill("# Cache\n\nRedis Redis");
      await press("Start practice", "開始練習");
      await answerFields(page).first().press("Alt+r");
      await press("Finish practice", "結束練習");
      await expect(
        page.getByText(text("Forgetting count 1", "累積遺忘次數 1")),
      ).toBeVisible();
      await page.reload();
      await press("Retry forgotten items", "重試遺忘項目");
      await answerFields(page).first().fill("Redis");
      await press("Finish round", "結束回合");
      await expect(
        page.getByText(text("Recovered 1", "已恢復 1")),
      ).toBeVisible();
      await press("Replay selection", "重練原題");
      await answerFields(page).last().fill("Redis");
      await press("Finish practice", "結束練習");
      await expect(page.locator("dd").first()).toHaveText("100%");
      await page
        .getByRole("link", { name: text("Document history", "文件練習歷程") })
        .click();
      const history = page.getByRole("region", {
        name: text("Practice history", "練習歷程"),
      });
      await expect(history.getByRole("listitem")).toHaveCount(2);
      await page.reload();
      await expect(history.getByRole("listitem")).toHaveCount(2);
      await expect(
        history.getByText(text("Retry rounds 1", "重試回合數 1")),
      ).toBeVisible();
      await expect(
        page
          .getByText(text("Independent recall", "獨立回憶率"), { exact: true })
          .locator("+ dd"),
      ).toHaveText("50%");
      await expect(
        page.getByText(text("Forgetting count 1", "累積遺忘次數 1")),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(errors).toEqual([]);
    },
  );
}
