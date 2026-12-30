import { expect, test } from "@playwright/test";
import { watchForErrors } from "./errors";
import { answerFields } from "./answers";

for (const locale of ["en", "zh-TW"]) {
  test(
    "Sentence answers grow and respect composition, strict matching and soft wraps in " +
      locale,
    async ({ page, context }) => {
      const errors = watchForErrors(page);
      const zh = locale === "zh-TW";
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      await page
        .getByRole("radio", { name: zh ? "句子" : "Sentence" })
        .press("Space");
      await page.getByText(zh ? "答案比對" : "Answer matching").press("Enter");
      await page
        .getByRole("checkbox", { name: zh ? "嚴格比對" : "Strict matching" })
        .press("Space");
      await page
        .locator("input[type=file]")
        .first()
        .setInputFiles({
          name: "example.md",
          mimeType: "text/markdown",
          buffer: Buffer.from("# Notes\r\n\r\n**Node.js** 是\r\n執行環境。"),
        });
      await expect(page.getByRole("textbox")).toHaveValue(/Node\.js/);
      await page
        .getByRole("button", { name: zh ? "開始練習" : "Start practice" })
        .press("Enter");
      const field = answerFields(page);
      await expect(field).toHaveCount(1);
      const height = () => field.evaluate((el) => el.clientHeight);
      const first = await height();
      await field.fill("Node.js 是");
      await field.press("Enter");
      await expect(field).toHaveValue("Node.js 是\n");
      await expect(field).toHaveAttribute("aria-invalid", "false");
      await expect.poll(height).toBeGreaterThan(first);
      await field.press(zh ? "Meta+Enter" : "Control+Enter");
      await expect(field).toHaveAttribute("aria-invalid", "true");
      await field.fill("Node.js 是 執行環境");
      await expect(field).toHaveCount(1);
      await field.fill("Node.js 是\n");
      await field.press("Control+End");
      const client = await context.newCDPSession(page);
      await client.send("Input.imeSetComposition", {
        text: "執行環境",
        selectionStart: 4,
        selectionEnd: 4,
      });
      await expect(field).toBeFocused();
      await expect(field).toHaveValue("Node.js 是\n執行環境");
      await expect(page.getByRole("progressbar")).toHaveAttribute("value", "0");
      await client.send("Input.insertText", { text: "執行環境" });
      await client.detach();
      await expect(field).toHaveCount(0);
      await expect(page.getByRole("article")).toContainText(
        "Node.js 是 執行環境。",
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(errors).toEqual([]);
    },
  );
}

test("repeated Sentences in list items and separate table cells have usable space and share a draft", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.goto("/");
  await page.getByRole("radio", { name: "Sentence" }).check();
  await page
    .getByRole("textbox")
    .fill(
      "- Hello world\n- Hello world\n\n| Hello world | Hello world |\n| --- | --- |\n| Hello world | Hello world |",
    );
  await page.getByRole("button", { name: "Start practice" }).click();
  const fields = answerFields(page);
  await expect(fields).toHaveCount(6);
  const cell = page.getByRole("cell").first().getByRole("textbox");
  expect(await cell.evaluate((field) => field.clientWidth)).toBeGreaterThan(
    120,
  );
  await cell.fill("Hello");
  await cell.press("Enter");
  await expect(fields.first()).toHaveValue("Hello\n");
  await fields.first().fill("Hello world");
  await expect(fields).toHaveCount(0);
  await expect(page.getByRole("cell").last()).toHaveText("Hello world");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
