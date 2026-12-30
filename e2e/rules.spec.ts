import { test, expect } from "@playwright/test";
import { watchForErrors } from "./errors";
import { answerFields } from "./answers";

for (const locale of ["en", "zh-TW"]) {
  test(
    "test, correct and extract full Regex matches in " + locale,
    async ({ page }) => {
      const zh = locale === "zh-TW";
      const errors = watchForErrors(page);
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      const editor = page.getByRole("textbox").first();
      const source =
        "Use **port** 6379 or port 6379. " +
        String.fromCharCode(96) +
        "port 8000" +
        String.fromCharCode(96);
      await editor.fill(source);
      await page
        .getByRole("radio", { name: zh ? "僅自訂" : "Custom only" })
        .press("Space");
      await page
        .getByRole("checkbox", { name: /Recognize|辨識/ })
        .press("Space");
      await page
        .getByText(zh ? "正規表示式規則" : "Regex rules")
        .press("Enter");
      const add = page.getByRole("button", {
        name: zh ? "新增規則" : "Add rule",
      });
      await add.press("Enter");
      const pattern = page.getByRole("textbox", {
        name: /^(Pattern|表示式) 1$/,
      });
      await page
        .getByRole("combobox", { name: /^(Rule type|規則類型) 1$/ })
        .selectOption("extract");
      await pattern.fill("port (\\d+)");
      await add.press("Enter");
      await page
        .getByRole("textbox", { name: /^(Pattern|表示式) 2$/ })
        .fill("[");
      const run = page.getByRole("button", {
        name: zh ? "測試規則" : "Test rules",
      });
      await run.press("Enter");
      await expect(
        page.getByText(zh ? "2 個匹配位置" : "2 matching spans"),
      ).toBeVisible();
      await expect(page.getByRole("alert")).toContainText(
        zh ? "規則 2" : "rule 2",
      );
      await expect(
        page.getByRole("button", { name: zh ? "儲存筆記" : "Save note" }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: /^(Edit rule|編輯規則) 2$/ })
        .press("Enter");
      const second = page.getByRole("textbox", {
        name: /^(Pattern|表示式) 2$/,
      });
      await expect(second).toBeFocused();
      await second.fill("^port");
      await run.press("Enter");
      await expect(
        page.getByText(zh ? "1 個匹配項目" : "1 matching item"),
      ).toBeVisible();
      await expect(editor).toHaveValue(source);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page
        .getByRole("button", { name: zh ? "開始練習" : "Start practice" })
        .press("Enter");
      const answers = answerFields(page);
      await expect(answers).toHaveCount(2);
      await answers.first().fill("6379");
      await answers.first().press("Control+Enter");
      await expect(answers.first()).toHaveAttribute("aria-invalid", "true");
      await answers.first().fill("port 6379");
      await expect(answers).toHaveCount(0);
      await expect(page.getByRole("article")).toHaveText(
        "Use port 6379 or port 6379. port 8000",
      );
      expect(errors).toEqual([]);
    },
  );
}

test("parent terminates a delayed rule, retains the note and lets the learner disable that rule", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  // Delay only the first job after its rule-start notification. No heavy expression is needed.
  await page.addInitScript(() => {
    const Original = window.Worker;
    let delayed = false;
    window.Worker = class extends Original {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        if (delayed) return;
        let holding = false;
        this.addEventListener("message", (event) => {
          if (holding) {
            event.stopImmediatePropagation();
            return;
          }
          if (event.data?.kind === "rule" && event.data.index === 0) {
            holding = true;
            delayed = true;
          }
        });
      }
    };
  });
  await page.goto("/");
  const editor = page.getByRole("textbox", { name: "Markdown note" });
  await editor.fill("Redis");
  await page.getByText("Regex rules").click();
  await page.getByRole("button", { name: "Add rule" }).click();
  await page.getByRole("textbox", { name: "Pattern 1" }).fill("Redis");
  const worker = page.waitForEvent("worker");
  await page.getByRole("button", { name: "Start practice" }).click();
  const closed = (await worker).waitForEvent("close");
  await expect(page.getByRole("alert")).toContainText("Rule 1 timed out");
  await closed;
  await expect(page.getByRole("article")).toHaveCount(0);
  await expect(editor).toHaveValue("Redis");
  await expect(
    page.getByRole("button", { name: "Retry analysis" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Disable rule 1" }).press("Enter");
  await expect(
    page.getByRole("checkbox", { name: "Enable rule 1" }),
  ).not.toBeChecked();
  await page.getByRole("button", { name: "Start practice" }).click();
  await answerFields(page).fill("Redis");
  await expect(page.getByRole("article")).toHaveText("Redis");
  expect(errors).toEqual([]);
});
