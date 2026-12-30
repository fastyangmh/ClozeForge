import { answerFields } from "./answers";
import { acceptDiscard } from "./discard";
import { expect, test } from "@playwright/test";
import { watchForErrors } from "./errors";

for (const locale of ["en", "zh-TW"]) {
  test("Reveal and self-assessment in " + locale, async ({ page }) => {
    const errors = watchForErrors(page);
    const zh = locale === "zh-TW";
    await page.goto("/");
    await page.getByRole("combobox", { name: "Language" }).selectOption(locale);
    await page.getByRole("textbox").fill("# Redis\n\nRedis and Re**dis**");
    await page
      .getByRole("button", { name: zh ? "開始練習" : "Start practice" })
      .click();
    const answers = answerFields(page);
    const reveal = page.getByRole("button", {
      name: zh ? "公布答案" : "Reveal answer",
    });
    const status = page.getByRole("status");
    const progress = page.getByRole("progressbar");
    const assess = page.getByRole("button", {
      name: zh ? "將我的答案標為正確" : "Mark my answer correct",
    });
    await expect(answers).toHaveCount(2);
    await reveal.last().click();
    await expect(answers).toHaveCount(0);
    await expect(page.getByRole("article").locator("p")).toContainText(
      "Redis and Redis",
    );
    await expect(status).toHaveText(zh ? "遺忘" : "Forgotten");
    await expect(progress).toHaveAttribute("value", "1");
    await expect(assess).toBeFocused();
    await expect(assess).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Enter");
    await expect(assess).toHaveCount(0);
    await expect(status).toHaveText(zh ? "自評正確" : "Self-assessed correct");
    await expect(progress).toHaveAttribute("value", "1");
    acceptDiscard(page);
    await page
      .getByRole("button", { name: zh ? "重練原題" : "Replay selection" })
      .click();
    await answers.first().fill("wrong");
    await answers.first().press("Enter");
    await page.keyboard.press("Alt+h");
    await page.keyboard.press("Alt+r");
    await expect(status).toHaveText(zh ? "遺忘" : "Forgotten");
    await expect(
      page.getByText(
        zh
          ? "5 個字元 · 提示 1 次 · 第 1 級"
          : "5 characters · Hints 1 · Level 1",
      ),
    ).toBeVisible();
    await expect(assess).toBeFocused();
    await assess.click();
    await expect(status).toHaveText(zh ? "自評正確" : "Self-assessed correct");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
  });
}

test("holding Enter on Reveal cannot self-assess the answer", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.goto("/");
  await page.getByRole("textbox").fill("Redis");
  await page.getByRole("button", { name: "Start practice" }).click();
  await page.getByRole("button", { name: "Reveal answer" }).focus();
  await page.keyboard.down("Enter");
  await expect(
    page.getByRole("button", { name: "Mark my answer correct" }),
  ).toBeFocused();
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(page.getByRole("status")).toHaveText("Forgotten");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("Self-assessed correct");
  expect(errors).toEqual([]);
});
