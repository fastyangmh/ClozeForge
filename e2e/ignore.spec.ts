import { expect, test } from "@playwright/test";
import { answerFields } from "./answers";
import { watchForErrors } from "./errors";

for (const locale of ["en", "zh-TW"]) {
  test(
    "Ignore keeps a repeated Word in replay and history, excludes it from Fresh draw and supports undo in " +
      locale,
    async ({ page }) => {
      const errors = watchForErrors(page);
      const t = (en: string, zh: string) => (locale === "en" ? en : zh);
      const press = (name: string | RegExp) =>
        page.getByRole("button", { name, exact: true }).press("Enter");
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      await page.getByRole("textbox").fill("# Cache\n\nRe**dis** and Redis");
      await press(t("Start practice", "開始練習"));
      const fields = answerFields(page);
      await expect(fields).toHaveCount(2);
      await fields.last().press("Alt+r");
      await press(t("Finish practice", "結束練習"));
      await page
        .getByRole("link", { name: t("Document history", "文件練習歷程") })
        .press("Enter");
      const section = page.getByRole("region", {
        name: t("Weakness levels", "弱點等級"),
      });
      await press(/^(Ignore|忽略) Redis/);
      await expect(
        section.getByText(t("Ignored", "已忽略"), { exact: true }),
      ).toBeVisible();
      await page.reload();
      await page.goto("/#/report");
      await press(t("Fresh draw", "重新抽題"));
      const ignoredLink = page.getByRole("link", {
        name: t("Ignored items", "已忽略項目"),
      });
      await expect(ignoredLink).toBeVisible({ timeout: 2500 });
      await expect(fields).toHaveCount(0);
      await press(t("Replay selection", "重練原題"));
      await expect(fields).toHaveCount(2);
      await press(t("Fresh draw", "重新抽題"));
      await ignoredLink.press("Enter");
      await press(/^(Ignored items|已忽略項目) \(1\)/);
      await expect(section.getByRole("listitem")).toContainText(
        t("Forgetting count 1", "累積遺忘次數 1"),
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await press(/^(Undo ignore|取消忽略) Redis/);
      await expect(
        section.getByText(t("No ignored items", "沒有已忽略項目")),
      ).toBeVisible();
      await page.goto("/#/report");
      page.once("dialog", (dialog) => dialog.accept());
      await press(t("Fresh draw", "重新抽題"));
      await expect(fields).toHaveCount(2);
      expect(errors).toEqual([]);
    },
  );
}
