import { expect, test } from "@playwright/test";
import { watchForErrors } from "./errors";
import { answerFields } from "./answers";

for (const locale of ["en", "zh-TW"]) {
  test(
    "Weakness Levels show three Forgotten outcomes and roll to Medium after another Recalled outcome in " +
      locale,
    async ({ page }) => {
      const errors = watchForErrors(page);
      const t = (en: string, zh: string) => (locale === "en" ? en : zh);
      const press = (name: string) =>
        page.getByRole("button", { name, exact: true }).press("Enter");
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      await page.getByRole("textbox").fill("# Cache\n\nRedis and Redis.");
      await press(t("Start practice", "開始練習"));
      async function complete(forgotten: boolean) {
        const field = answerFields(page).first();
        if (forgotten) await field.press("Alt+r");
        else await field.fill("Redis");
        await press(t("Finish practice", "結束練習"));
        await expect(
          page.getByRole("link", {
            name: t("Document history", "文件練習歷程"),
          }),
        ).toBeVisible();
      }
      for (let n = 0; n < 5; n++) {
        if (n) await press(t("Replay selection", "重練原題"));
        await complete(n < 3);
      }
      const history = page.getByRole("link", {
        name: t("Document history", "文件練習歷程"),
      });
      await history.press("Enter");
      const panel = page.getByRole("region", {
        name: t("Weakness levels", "弱點等級"),
      });
      const row = panel.getByRole("listitem");
      await expect(row).toHaveCount(1);
      await expect(
        row.getByText(t("High", "高"), { exact: true }),
      ).toBeVisible();
      await expect(row).toContainText(
        t("Forgotten at least three times", "至少遺忘三次"),
      );
      await expect(row).toContainText(
        t("Lifetime independent recall 40%", "累積獨立回憶率 40%"),
      );
      await page.reload();
      await expect(row).toContainText(
        t("Recent forgetting 60%", "近期遺忘率 60%"),
      );
      await page.goto("/#/report");
      await press(t("Replay selection", "重練原題"));
      await complete(false);
      await history.press("Enter");
      await expect(
        row.getByText(t("Medium", "中"), { exact: true }),
      ).toBeVisible();
      await expect(row).toContainText(
        t("Recent forgetting 40%", "近期遺忘率 40%"),
      );
      await expect(row).toContainText(
        t("Recent independent recall 60%", "近期獨立回憶率 60%"),
      );
      await expect(row).toContainText(
        t("Lifetime independent recall 50%", "累積獨立回憶率 50%"),
      );
      await expect(row).toContainText(
        t("Forgetting count 3", "累積遺忘次數 3"),
      );
      await press(t("Include new items", "列出未練習項目"));
      await expect(
        panel.getByRole("button", {
          name: t("Show history only", "只顯示歷程項目"),
        }),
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
