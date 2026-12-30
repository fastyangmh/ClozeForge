import { expect, test } from "@playwright/test";
import { watchForErrors } from "./errors";
import { acceptDiscard } from "./discard";

for (const locale of ["en", "zh-TW"]) {
  test(
    "pause, cancel discard, finish and review a report in " + locale,
    async ({ page }) => {
      const errors = watchForErrors(page);
      const zh = locale === "zh-TW";
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      const button = (en: string, tw: string) =>
        page.getByRole("button", { name: zh ? tw : en, exact: true });
      const report = page.getByRole("heading", {
        name: zh ? "練習報告" : "Practice Report",
        exact: true,
      });
      const field = page.getByRole("textbox", { name: zh ? "答案" : "Answer" });
      const finish = button("Finish practice", "結束練習");
      await page.getByRole("textbox").fill("Redis Redis");
      await button("Start practice", "開始練習").press("Enter");
      await field.first().fill("Re");
      await button("Pause", "暫停").press("Enter");
      await expect(field).toHaveCount(0);
      page.once("dialog", (dialog) => dialog.dismiss());
      await button("Discard", "捨棄").click();
      await button("Resume", "繼續練習").press("Enter");
      await expect(field.first()).toHaveValue("Re");
      await field.first().press("Alt+h");
      await field.first().press("Alt+r");
      await finish.press("Enter");
      await expect(report).toBeVisible();
      await expect(
        page.getByText(zh ? "累積遺忘次數 1" : "Forgetting count 1"),
      ).toBeVisible();
      await expect(page.locator("dd")).toHaveText([
        "0%",
        "0%",
        "100%",
        "0%",
        "0%",
        "100%",
      ]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await button("Replay selection", "重練原題").click();
      await finish.click();
      await expect(report).toBeVisible();
      await expect(page.locator("dd")).toHaveText(Array(6).fill("—"));
      await expect(page.getByText("0%", { exact: true })).toBeVisible();
      await button("Fresh draw", "重新抽題").click();
      await button("Reveal answer", "公布答案").first().click();
      await finish.click();
      await expect(
        page.getByText(zh ? "累積遺忘次數 2" : "Forgetting count 2"),
      ).toBeVisible();
      await button("Fresh draw", "重新抽題").click();
      acceptDiscard(page);
      await button("Discard", "捨棄").click();
      await expect(
        page.getByRole("textbox", {
          name: zh ? "Markdown 筆記" : "Markdown note",
        }),
      ).toHaveValue("Redis Redis");
      expect(errors).toEqual([]);
    },
  );
}

test("a Traditional Chinese report labels an Assisted answer separately from the rate", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.goto("/");
  await page.getByRole("combobox", { name: "Language" }).selectOption("zh-TW");
  await page.getByRole("textbox", { name: "Markdown 筆記" }).fill("Redis");
  await page.getByRole("button", { name: "開始練習" }).click();
  await page.getByRole("textbox", { name: "答案" }).press("Alt+h");
  await page.getByRole("textbox", { name: "答案" }).fill("Redis");
  await page.getByRole("button", { name: "結束練習" }).click();
  await expect(page.getByText("輔助回憶率", { exact: true })).toHaveCount(1);
  await expect(
    page.getByRole("listitem").getByText("輔助回憶", { exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
