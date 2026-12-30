import { acceptDiscard } from "./discard";
import { expect, test } from "@playwright/test";
import { watchForErrors } from "./errors";

for (const locale of ["en", "zh-TW"]) {
  test(
    "progressive hints keep the draft and require the whole Word in " + locale,
    async ({ page }) => {
      const errors = watchForErrors(page);
      const zh = locale === "zh-TW";
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      await page.getByRole("textbox").fill("**Consumer**");
      await page
        .getByRole("button", { name: zh ? "開始練習" : "Start practice" })
        .click();
      const answer = page.getByRole("article").getByRole("textbox");
      const hint = page.getByRole("button", { name: zh ? "提示" : "Hint" });
      await answer.fill("Co");
      await hint.click();
      for (const [i, clue] of [
        "________",
        "C_______",
        "Con_____",
        "Cons____",
        "Consum__",
      ].entries()) {
        if (i) await page.keyboard.press("Alt+h");
        await expect(page.getByText(clue, { exact: true })).toBeVisible();
        await expect(answer).toBeFocused();
        await expect(answer).toHaveValue("Co");
        await expect(answer).toHaveAttribute("aria-invalid", "false");
        await expect(page.getByRole("progressbar")).toHaveAttribute(
          "value",
          "0",
        );
      }
      await expect(hint).toBeDisabled();
      await page.keyboard.press("Alt+h");
      await expect(page.getByRole("article")).not.toContainText("Consumer");
      await expect(
        page.getByText(
          zh
            ? "8 個字元 · 提示 5 次 · 第 5 級"
            : "8 characters · Hints 5 · Level 5",
        ),
      ).toBeVisible();
      await answer.fill("er");
      await answer.press("Enter");
      await expect(answer).toHaveAttribute("aria-invalid", "true");
      await answer.fill("Consumer");
      await expect(page.getByRole("status")).toContainText(
        zh ? "輔助回憶" : "Assisted",
      );
      await expect(page.getByRole("article")).toHaveText("Consumer");
      acceptDiscard(page);
      await page
        .getByRole("button", { name: zh ? "重練原題" : "Replay selection" })
        .click();
      await expect(hint).toBeEnabled();
      await expect(answer).toHaveValue("");
      await expect(page.getByRole("article")).not.toContainText("Consum__");
      await answer.fill("Consumer");
      await expect(page.getByRole("status")).toHaveText(
        zh ? "答對了！" : "Correct!",
      );
      expect(errors).toEqual([]);
    },
  );
}

test("a hint stays above the floating controls on a narrow screen", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 340, height: 667 });
  await page.goto("/");
  await page
    .getByRole("textbox")
    .fill(
      "~~~\n" +
        "example\n".repeat(40) +
        "~~~\n\nConsumer\n\n" +
        "the ".repeat(300),
    );
  await page.getByRole("button", { name: "Start practice" }).click();
  const answer = page.getByRole("article").getByRole("textbox");
  await answer.focus();
  await answer.evaluate((node) => {
    const top = document.querySelector("footer")!.getBoundingClientRect().top;
    scrollBy(0, node.getBoundingClientRect().bottom - top + 10);
  });
  await page.keyboard.press("Alt+h");
  const clue = page.getByText("________");
  await expect(clue).toBeVisible();
  const box = await clue.boundingBox();
  const bar = await page.locator("footer").boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(bar!.y);
  expect(errors).toEqual([]);
});
