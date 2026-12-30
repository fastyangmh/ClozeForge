import { expect, test } from "@playwright/test";
import { watchForErrors } from "./errors";

for (const locale of ["en", "zh-TW"]) {
  test(
    "two Retry Rounds preserve primary rates and show recovery in " + locale,
    async ({ page }) => {
      const errors = watchForErrors(page);
      const zh = locale === "zh-TW";
      const pick = (en: string, tw: string) => (zh ? tw : en);
      const button = (en: string, tw: string) =>
        page.getByRole("button", { name: pick(en, tw), exact: true });
      const answer = page.getByRole("textbox", {
        name: pick("Answer", "答案"),
      });
      const finish = button("Finish round", "結束回合");
      const next = button("Retry remaining items", "重試剩餘項目");
      const rates = page.locator("dd");
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      await page.getByRole("textbox").fill("Redis and Redis");
      await button("Start practice", "開始練習").press("Enter");
      await answer.first().press("Alt+r");
      await button("Finish practice", "結束練習").press("Enter");
      await expect(
        page.getByText(pick("First-pass forgotten 1", "首次遺忘 1")),
      ).toBeVisible();
      const primary = await rates.allTextContents();
      await button("Retry forgotten items", "重試遺忘項目").press("Enter");
      await expect(answer).toHaveCount(2);
      await expect(
        page.getByText(pick("Retry round 1", "重試回合 1")),
      ).toBeVisible();
      await answer.last().press("Alt+r");
      await finish.press("Enter");
      await expect(next).toBeVisible();
      await expect(
        page.getByText(pick("Still forgotten 1", "仍然遺忘 1")),
      ).toBeVisible();
      await expect(rates).toHaveText(primary);
      await next.press("Enter");
      await answer.first().fill("Redis");
      await finish.press("Enter");
      for (const label of [
        pick("Retry rounds 2", "重試回合數 2"),
        pick("Recovered 1", "已恢復 1"),
        pick("Still forgotten 0", "仍然遺忘 0"),
        pick("Forgotten on retry 1", "重試時遺忘 1"),
        pick("Forgetting count 1", "累積遺忘次數 1"),
      ]) {
        await expect(page.getByText(label, { exact: true })).toBeVisible();
      }
      await expect(next).toHaveCount(0);
      await expect(rates).toHaveText(primary);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await button("Fresh draw", "重新抽題").click();
      await answer.first().fill("Redis");
      await button("Finish practice", "結束練習").click();
      await expect(rates.first()).toHaveText("100%");
      await expect(
        page.getByText(pick("First-pass forgotten 0", "首次遺忘 0")),
      ).toBeVisible();
      await page
        .getByRole("link", { name: pick("Done", "完成"), exact: true })
        .click();
      await expect(page).toHaveURL(/#\/library$/);
      expect(errors).toEqual([]);
    },
  );
}
