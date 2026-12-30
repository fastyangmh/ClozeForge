import { expect, test } from "@playwright/test";
import { answerFields } from "./answers";
import { watchForErrors } from "./errors";
import { pairedWords } from "../test/pairedWords";
for (const locale of ["en", "zh-TW"]) {
  test(
    "preview, save two configurations, and recover from a zero-match Include in " +
      locale,
    async ({ page }) => {
      const t = (en: string, zh: string) => (locale === "en" ? en : zh);
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      const preview = button(t("Preview count", "預覽題數"));
      const summary = page.getByRole("region", {
        name: t("Draw preview", "出題預覽"),
      });
      const errors = watchForErrors(page);
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      const amount = page.getByRole("combobox", {
        name: t("Question amount", "出題數量"),
      });
      const mode = page.getByRole("combobox", {
        name: t("Practice mode", "練習模式"),
      });
      const note = page.getByRole("textbox", {
        name: t("Markdown note", "Markdown 筆記"),
      });
      await note.fill("# Pairs\n\n" + pairedWords);
      await preview.press("Enter");
      await expect(summary).toContainText(t("15 selected", "選出 15 題"));
      await expect(summary).not.toContainText(/stores|Name/);
      await amount.selectOption("count");
      await page.getByRole("spinbutton").fill("50");
      await preview.click();
      await expect(summary).toContainText(t("37 positions", "37 個挖空位置"));
      await expect(summary).toContainText(t("context", "閱讀脈絡"));
      await button(t("Save note", "儲存筆記")).press("Enter");
      const open = button(t("Open Pairs", "開啟 Pairs"));
      await expect(open).toBeVisible();
      await note.fill("");
      await note.fill("# Other\n\nRedis Kafka Redis");
      await mode.selectOption("custom");
      await amount.selectOption("all");
      await page.getByText(t("Regex rules", "正規表示式規則")).click();
      await button(t("Add rule", "新增規則")).press("Enter");
      const pattern = page.getByRole("textbox", {
        name: t("Pattern 1", "表示式 1"),
      });
      await pattern.fill("^Nothing$");
      await preview.press("Enter");
      await expect(summary).toContainText(
        t("Include rules removed", "包含規則篩選後"),
      );
      await expect(summary).toContainText(t("0 selected", "選出 0 題"));
      await expect(page.getByRole("article")).toHaveCount(0);
      await button(t("Edit settings", "編輯設定")).press("Enter");
      await expect(pattern).toBeFocused();
      await pattern.fill("^Redis$");
      await preview.press("Enter");
      await expect(summary).toContainText(t("2 positions", "2 個挖空位置"));
      await button(t("Save note", "儲存筆記")).press("Enter");
      const other = button(t("Open Other", "開啟 Other"));
      await expect(other).toBeVisible();
      await page.reload();
      await open.press("Enter");
      await expect(amount).toHaveValue("count");
      await expect(page.getByRole("spinbutton")).toHaveValue("50");
      await expect(mode).toHaveValue("random");
      await other.press("Enter");
      await expect(amount).toHaveValue("all");
      await expect(mode).toHaveValue("custom");
      await preview.press("Enter");
      await expect(summary).toContainText(t("1 selected", "選出 1 題"));
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await button(t("Start practice", "開始練習")).click();
      await expect(answerFields(page)).toHaveCount(2);
      await answerFields(page).first().fill("Redis");
      await expect(answerFields(page)).toHaveCount(0);
      expect(errors).toEqual([]);
    },
  );
}
