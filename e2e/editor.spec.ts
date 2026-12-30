import { expect, test } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { watchForErrors } from "./errors";

for (const locale of ["en", "zh-TW"])
  test(
    "save a document draft explicitly and export only the saved Markdown in " +
      locale,
    async ({ page }, testInfo) => {
      const errors = watchForErrors(page);
      const t = (en: string, zh: string) => (locale === "en" ? en : zh);
      const press = (en: string, zh: string) =>
        page
          .getByRole("button", { name: t(en, zh), exact: true })
          .press("Enter");
      const source = "\uFEFF# Cache\r\n\r\nRedis **快取**  \r\n";
      const file = testInfo.outputPath("README.md");
      await writeFile(file, source);
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      await page.locator("input[type=file]").setInputFiles(file);
      await page
        .getByRole("link", { name: t("Open document", "開啟文件") })
        .press("Enter");
      const url = page.url();
      async function checkDownload(expected: string) {
        page.once("dialog", (d) => d.accept());
        const download = page.waitForEvent("download");
        await press("Export Markdown", "匯出 Markdown");
        const exported = await download;
        expect(exported.suggestedFilename()).toBe("README.md");
        expect(await readFile(await exported.path(), "utf8")).toBe(expected);
      }
      await checkDownload(source);
      await press("Edit Markdown", "編輯 Markdown");
      const editor = page.getByRole("textbox", {
        name: t("Document source", "文件原文"),
      });
      await editor.fill("# Changed\n\nKafka");
      await expect(
        page.getByText(t("Draft saved locally", "草稿已儲存於本機")),
      ).toBeVisible();
      await page.reload();
      await expect(editor).toHaveValue("# Changed\n\nKafka");
      await checkDownload(source);
      await press("Preview changes", "預覽變更");
      await press("Save changes", "儲存變更");
      await expect(page.locator("pre")).toHaveText("# Changed\n\nKafka");
      expect(page.url()).toBe(url);
      await checkDownload("# Changed\r\n\r\nKafka");
      await press("Edit Markdown", "編輯 Markdown");
      await press("Save changes", "儲存變更");
      await expect(page.getByText(t("Revision 2", "版本 2"))).toBeVisible();
      await expect(page.locator("pre")).toBeVisible();
      expect(await readFile(file, "utf8")).toBe(source);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(errors).toEqual([]);
    },
  );

test("an immediate reload during the one second debounce keeps the final input", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.goto("/");
  await page.getByRole("textbox").fill("Hello");
  await page.getByRole("button", { name: "Save note" }).click();
  await page.getByRole("button", { name: "Open Hello" }).waitFor();
  await page.getByRole("link", { name: "Open document" }).click();
  await page.getByRole("button", { name: "Edit Markdown" }).press("Enter");
  for (const source of ["Hello edit", "Hello edit 2"]) {
    await page.getByRole("textbox").fill(source);
    await page.reload();
    await expect(page.getByRole("textbox")).toHaveValue(source);
  }
  expect(errors).toEqual([]);
});
