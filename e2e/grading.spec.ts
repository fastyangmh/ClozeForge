import { expect, test } from "@playwright/test";
import { watchForErrors } from "./errors";
for (const locale of ["en", "zh-TW"]) {
  test(
    "normalized, custom and strict grading in " + locale,
    async ({ page }) => {
      const errors = watchForErrors(page);
      const zh = locale === "zh-TW";
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      const start = page.getByRole("button", {
        name: zh ? "開始練習" : "Start practice",
      });
      const answer = page.getByRole("textbox", {
        name: zh ? "答案" : "Answer",
      });
      const options = page.getByText(zh ? "答案比對" : "Answer matching");
      const strict = page.getByRole("checkbox", {
        name: zh ? "嚴格比對" : "Strict matching",
      });
      const ignoreCase = page.getByRole("checkbox", {
        name: zh ? "忽略大小寫" : "Ignore case",
      });
      await page.getByRole("textbox").fill("API42");
      await start.press("Enter");
      await answer.fill(" ａｐｉ４２。 ");
      await expect(page.getByRole("article")).toHaveText("API42");
      await page.goBack();
      await options.press("Enter");
      await expect(strict).not.toBeChecked();
      await expect(ignoreCase).toBeChecked();
      await ignoreCase.press("Space");
      await start.press("Enter");
      await answer.fill("api42");
      await answer.press("Enter");
      await expect(answer).toHaveAttribute("aria-invalid", "true");
      await answer.fill("ＡＰＩ４２");
      await expect(page.getByRole("article")).toHaveText("API42");
      await page.goBack();
      await options.press("Enter");
      await strict.press("Space");
      await expect(ignoreCase).toBeDisabled();
      await expect(ignoreCase).not.toBeChecked();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await start.press("Enter");
      await answer.fill("ＡＰＩ４２");
      await answer.press("Enter");
      await expect(answer).toHaveAttribute("aria-invalid", "true");
      await answer.fill("API42");
      await expect(page.getByRole("article")).toHaveText("API42");
      expect(errors).toEqual([]);
    },
  );
}
