import { acceptDiscard } from "./discard";
import { expect, test } from "@playwright/test";
import { watchForErrors } from "./errors";

for (const locale of ["en", "zh-TW"]) {
  test(`technical tokens and independent Word filters in ${locale}`, async ({
    page,
  }) => {
    const errors = watchForErrors(page);
    const zh = locale === "zh-TW";
    await page.goto("/");
    await page.getByRole("combobox", { name: "Language" }).selectOption(locale);
    const start = page.getByRole("button", {
      name: zh ? "開始練習" : "Start practice",
    });
    const note = page.getByRole("textbox", {
      name: zh ? "Markdown 筆記" : "Markdown note",
    });
    const answer = page.getByRole("textbox", { name: zh ? "答案" : "Answer" });
    await note.fill("The **C**++ 的。");
    await start.click();
    const article = page.getByRole("article");
    await expect(article).toHaveText("The 的。");
    await answer.fill("C");
    await answer.press("Enter");
    await expect(answer).toHaveAttribute("aria-invalid", "true");
    await answer.fill("C++");
    await expect(answer).toHaveCount(0);
    await expect(article).toHaveText("The C++ 的。");
    await page.goBack();
    await note.fill("The 的");
    await page.getByText(zh ? "單詞篩選" : "Word filters").press("Enter");
    const filter = page.getByRole("checkbox", {
      name: zh ? "略過常見英文停用詞" : "Skip common English words",
    });
    await expect(filter).toBeChecked();
    await filter.press("Space");
    acceptDiscard(page);
    await start.click();
    await expect(article).toHaveText("的");
    await answer.fill("The");
    await expect(answer).toHaveCount(0);
    await expect(article).toHaveText("The 的");
    expect(errors).toEqual([]);
  });
}
