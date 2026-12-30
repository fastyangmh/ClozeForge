import { expect, test } from "@playwright/test";
import { watchForErrors } from "./errors";
import { answerFields } from "./answers";
import { acceptDiscard } from "./discard";

for (const locale of ["en", "zh-TW"]) {
  test(
    "question amount protects short sentences and explains any shortfall in " +
      locale,
    async ({ page }) => {
      const errors = watchForErrors(page);
      const zh = locale === "zh-TW";
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      const source = Array.from(
        { length: 37 },
        (_, i) => "Name" + i + " stores" + i + ".",
      ).join(" ");
      await page.getByRole("textbox").fill(source + "\n\n`code`");
      const amount = page.getByRole("combobox", {
        name: zh ? "出題數量" : "Question amount",
      });
      await amount.selectOption("count");
      const count = page.getByRole("spinbutton", {
        name: zh ? "項目數" : "Item count",
      });
      await count.fill("50");
      const start = page.getByRole("button", {
        name: zh ? "開始練習" : "Start practice",
      });
      await start.click();
      await expect(answerFields(page)).toHaveCount(37);
      await expect(
        page.getByText(
          zh
            ? /目標 50 題，實際選出 37 題。.*閱讀脈絡/
            : /37 of 50 items.*context/,
        ),
      ).toBeVisible();
      await expect(page.locator("article code")).toHaveText("code");
      await answerFields(page).first().focus();
      await page.keyboard.press("Tab");
      await expect(answerFields(page).nth(1)).toBeFocused();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      acceptDiscard(page);
      await page
        .getByRole("button", { name: zh ? "捨棄" : "Discard", exact: true })
        .press("Enter");
      await expect(count).toHaveValue("50");
      await amount.selectOption("all");
      await start.press("Enter");
      await expect(answerFields(page)).toHaveCount(74);
      await expect(page.locator("article code")).toHaveText("code");
      expect(errors).toEqual([]);
    },
  );
}
