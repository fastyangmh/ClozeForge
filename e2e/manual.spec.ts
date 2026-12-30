import { expect, test } from "@playwright/test";
import { answerFields } from "./answers";
import { watchForErrors } from "./errors";
for (const locale of ["en", "zh-TW"]) {
  test(
    "Mixed keeps all marks and fills the 20-item budget in " + locale,
    async ({ page }) => {
      const errors = watchForErrors(page);
      const zh = locale === "zh-TW";
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      const marked = ["the", "資料庫", "fast cache", "HTTP/2", "Node.js"];
      const terms = Array.from({ length: 95 }, (_, i) => "Term" + i).join(" ");
      const source =
        marked.map((a) => "{{" + a + "}}").join(" ") +
        "\n\n" +
        terms +
        "\n\n`{{literal}}`";
      await page.getByRole("textbox").fill(source);
      await page
        .getByRole("radio", { name: zh ? "混合" : "Mixed" })
        .press("Space");
      await expect(
        page.getByRole("combobox", {
          name: zh ? "自動出題類型" : "Automatic questions",
        }),
      ).toHaveValue("word");
      await expect(
        page.getByRole("checkbox", { name: /Recognize|辨識/ }),
      ).toBeChecked();
      await page
        .getByRole("button", { name: zh ? "開始練習" : "Start practice" })
        .press("Enter");
      await expect(
        page.getByText(zh ? "20 個練習項目" : "20 items", { exact: true }),
      ).toBeVisible();
      await expect(answerFields(page)).toHaveCount(20);
      await expect(page.locator("article code")).toHaveText("{{literal}}");
      await answerFields(page).first().fill("the");
      await answerFields(page).first().fill("資");
      await page
        .getByRole("button", { name: zh ? "暫停" : "Pause", exact: true })
        .press("Enter");
      await page.reload();
      await page
        .getByRole("button", { name: zh ? "繼續練習" : "Resume", exact: true })
        .press("Enter");
      await expect(answerFields(page).first()).toHaveValue("資");
      for (const answer of marked.slice(1))
        await answerFields(page).first().fill(answer);
      await expect(answerFields(page)).toHaveCount(15);
      await expect(page.locator("article p").first()).toHaveText(
        marked.join(" "),
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(errors).toEqual([]);
    },
  );

  test(
    "Custom Only reports all eligible marks and preserves source in " + locale,
    async ({ page }) => {
      const errors = watchForErrors(page);
      const zh = locale === "zh-TW";
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      const source =
        "# {{unavailable}}\n\n{{**Node.js**}} {{on}} {{on}} `{{code}}`";
      await page.getByRole("textbox").fill(source);
      await page
        .getByRole("radio", { name: zh ? "僅自訂" : "Custom only" })
        .press("Space");
      await page
        .getByRole("button", { name: zh ? "開始練習" : "Start practice" })
        .press("Enter");
      await expect(answerFields(page)).toHaveCount(3);
      await expect(
        page.getByText(zh ? "2 個練習項目" : "2 items", { exact: true }),
      ).toBeVisible();
      await expect(page.locator("article code")).toHaveText("{{code}}");
      await answerFields(page).first().press("Alt+h");
      await answerFields(page).first().fill("Node.js");
      await expect(answerFields(page).first()).toBeFocused();
      await page.keyboard.type("on");
      await expect(answerFields(page)).toHaveCount(0);
      await expect(page.locator("article p")).toHaveText(
        "Node.js on on {{code}}",
      );
      await page.goBack();
      await expect(page.getByRole("textbox")).toHaveValue(source);
      await expect(
        page.getByRole("radio", { name: zh ? "僅自訂" : "Custom only" }),
      ).toBeChecked();
      expect(errors).toEqual([]);
    },
  );
}
