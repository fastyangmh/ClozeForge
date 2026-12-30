import { expect, test } from "@playwright/test";
import { watchForErrors } from "./errors";

for (const locale of ["en", "zh-TW"]) {
  test(`Markdown selection intersects blocks and inline settings in ${locale}`, async ({
    page,
  }) => {
    const errors = watchForErrors(page);
    const zh = locale === "zh-TW";
    await page.goto("/");
    await page.getByRole("combobox", { name: "Language" }).selectOption(locale);
    const source =
      "---\nsecret: hidden\n---\n# **Heading**\n\n- [x] **Example** `Redis` [Docs](https://example.invalid) ~~old~~";
    await page.getByRole("textbox").fill(source);
    const selection = page.getByText(
      zh ? "Markdown 挖空範圍" : "Markdown selection",
    );
    await selection.focus();
    await selection.press("Enter");
    const emphasis = page.getByRole("checkbox", {
      name: zh ? "粗體與斜體" : "Bold and italic",
    });
    await expect(emphasis).toBeChecked();
    await emphasis.press("Space");
    await page
      .getByRole("checkbox", { name: zh ? "行內程式碼" : "Inline code" })
      .check();
    await page
      .getByRole("button", { name: zh ? "開始練習" : "Start practice" })
      .click();
    const article = page.getByRole("article");
    await expect(article).toContainText("Example");
    await expect(article).toContainText("Heading");
    await expect(article).not.toContainText(/Redis|secret|https:/);
    await expect(article.getByRole("checkbox")).toBeChecked();
    const field = article.getByRole("textbox");
    await field.fill("Redis");
    await expect(field).toHaveCount(0);
    await expect(article).toContainText("Redis");
    await page.goBack();
    await expect(page.getByRole("textbox")).toHaveValue(source);
    expect(errors).toEqual([]);
  });
}
