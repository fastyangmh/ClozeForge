import { test, expect } from "@playwright/test";
import { watchForErrors } from "./errors";
import { answerFields } from "./answers";

for (const locale of ["zh-TW", "en"]) {
  test(
    "Weakness Review starts a new session and retains the selected positions after reload in " +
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
      const source = Array.from(
        { length: 40 },
        (_, i) => "Term" + i + " and the.",
      ).join("\n\n");
      await page.getByRole("textbox").fill(source);
      await page
        .getByRole("combobox", { name: t("Question amount", "出題數量") })
        .selectOption("count");
      await page
        .getByRole("spinbutton", { name: t("Item count", "項目數") })
        .fill("20");
      await press(t("Start practice", "開始練習"));
      const fields = answerFields(page);
      const positions = () =>
        page
          .locator("article p")
          .evaluateAll((ps) =>
            ps.flatMap((p, i) => (p.querySelector("input") ? [i] : [])),
          );
      await expect(fields).toHaveCount(20);
      const weak = (await positions()).slice(0, 5);
      for (let n = 0; n < 5; n++) await fields.first().press("Alt+r");
      await press(t("Finish practice", "結束練習"));
      const review = t("Start Weakness Review", "開始弱點複習");
      await expect(
        page.getByRole("button", {
          name: t("Retry forgotten items", "重試遺忘項目"),
        }),
      ).toBeVisible();
      await press(review);
      await expect(fields).toHaveCount(20);
      await expect(
        page.getByText(
          t(
            "Weakness Review · 5 weak · 15 other",
            "弱點複習 · 5 題弱點 · 15 題其他項目",
          ),
        ),
      ).toBeVisible();
      const selected = await positions();
      expect(selected).toEqual(expect.arrayContaining(weak));
      await fields.first().fill("Ter");
      await press(t("Pause", "暫停"));
      await page.reload();
      await press(t("Resume", "繼續練習"));
      await expect(fields.first()).toHaveValue("Ter");
      expect(await positions()).toEqual(selected);
      await press(t("Finish practice", "結束練習"));
      await page
        .getByRole("link", { name: t("Document history", "文件練習歷程") })
        .press("Enter");
      await expect(
        page
          .getByRole("region", { name: t("Practice history", "練習歷程") })
          .getByRole("listitem"),
      ).toHaveCount(2);
      await page
        .getByRole("checkbox", { name: t("Weak items only", "只練弱點") })
        .press("Space");
      await press(review);
      await expect(fields).toHaveCount(5);
      expect(await positions()).toEqual(weak);
      await expect(
        page.getByText(t("5 of 20 items", "目標 20 題，實際選出 5 題。")),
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
