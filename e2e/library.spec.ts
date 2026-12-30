import { expect, test } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { watchForErrors } from "./errors";

test("a renamed and starred file copy survives closing the tab without changing the file", async ({
  page,
  context,
}, testInfo) => {
  const errors = watchForErrors(page);
  const file = testInfo.outputPath("database.md");
  const source = "# Database\r\n\r\n**Redis**";
  await writeFile(file, source);
  await page.goto("/");
  await expect(
    page.getByText("Turn Markdown notes into active recall practice."),
  ).toBeVisible();
  await page.getByLabel("Markdown file").setInputFiles(file);
  await page.getByRole("button", { name: "Rename database.md" }).click();
  await page.getByLabel("Document name").fill("Cache study");
  await page.getByRole("button", { name: "Save name" }).press("Enter");
  await page.getByRole("button", { name: "Favorite Cache study" }).click();
  await expect(
    page.getByRole("button", { name: "Unfavorite Cache study" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByText("Answer matching").click();
  await page.getByLabel("Strict matching").check();
  await page.getByRole("combobox", { name: "Theme" }).selectOption("dark");
  await page.getByRole("combobox", { name: "Language" }).selectOption("zh-TW");
  await expect(page.getByText("已儲存設定")).toBeVisible();
  await page.close();
  const fresh = await context.newPage();
  const later = watchForErrors(fresh);
  await fresh.goto("/");
  await expect(fresh.getByRole("heading", { name: "最近開啟" })).toBeVisible();
  await expect(fresh.getByRole("combobox", { name: "主題" })).toHaveValue(
    "dark",
  );
  await fresh.getByText("答案比對").click();
  await expect(fresh.getByLabel("嚴格比對")).toBeChecked();
  const search = fresh.getByRole("searchbox");
  await search.fill("unknown");
  await expect(fresh.getByText("找不到符合的文件。")).toBeVisible();
  await search.fill("caCHE");
  await expect(
    fresh.getByRole("button", { name: "取消收藏 Cache study" }),
  ).toHaveAttribute("aria-pressed", "true");
  await fresh
    .getByRole("button", { name: "開啟 Cache study", exact: true })
    .press("Enter");
  await expect(
    fresh.getByRole("textbox", { name: "Markdown 筆記" }),
  ).toHaveValue(source.replaceAll("\r", ""));
  await expect(fresh.getByRole("button", { name: "開始練習" })).toBeEnabled();
  expect(await readFile(file, "utf8")).toBe(source);
  expect(
    await fresh.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect([...errors, ...later]).toEqual([]);
});

test("save a pasted note, explicitly keep another file with its name, search and reopen each copy", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.goto("/");
  const note = page.getByRole("textbox", { name: "Markdown note" });
  await note.fill("# Cache.md\n\nRedis");
  await page.getByRole("button", { name: "Save note" }).click();
  const copies = page.getByRole("button", {
    name: /^Open Cache\.md/,
  });
  await expect(copies).toHaveCount(1);
  const upload = () =>
    page.getByLabel("Markdown file").setInputFiles({
      name: "Cache.md",
      mimeType: "text/markdown",
      buffer: Buffer.from("Kafka"),
    });
  await upload();
  await expect(page.getByText(/A document has this name/)).toBeVisible();
  await page.getByRole("combobox", { name: "Import as" }).selectOption("");
  await page.getByRole("button", { name: "Create copy" }).press("Enter");
  await expect(copies).toHaveCount(2);
  await expect(note).toHaveValue("Kafka");
  await upload();
  await expect(page.getByRole("button", { name: "Import .md" })).toBeEnabled();
  await expect(copies).toHaveCount(2);
  await page.reload();
  await page.getByRole("button", { name: /^Open Cache\.md.*Redis/ }).click();
  await expect(note).toHaveValue("# Cache.md\n\nRedis");
  await page.reload();
  await copies.first().press("Enter");
  await expect(note).toHaveValue("# Cache.md\n\nRedis");
  await page.getByRole("button", { name: /^Open Cache\.md.*Kafka/ }).click();
  await expect(note).toHaveValue("Kafka");
  expect(errors).toEqual([]);
});

test("the Library sorts by name, filters favorites and warns before copying identical content", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.goto("/");
  const input = page.getByLabel("Markdown file");
  const upload = (name: string, source: string) =>
    input.setInputFiles({
      name,
      mimeType: "text/markdown",
      buffer: Buffer.from(source),
    });
  await upload("A.md", "Redis");
  await page.getByRole("button", { name: "Favorite A.md" }).click();
  await expect(
    page.getByRole("button", { name: "Unfavorite A.md" }),
  ).toBeVisible();
  await upload("B.md", "Postgres");
  await expect(page.getByRole("combobox", { name: "Import as" })).toHaveValue(
    "",
  );
  await page.getByRole("button", { name: "Create copy" }).click();
  const rows = page.getByRole("listitem");
  await expect(rows.first()).toContainText("B.md");
  await page
    .getByRole("combobox", { name: "Sort documents" })
    .selectOption("byName");
  await expect(rows.first()).toContainText("A.md");
  await page
    .getByRole("button", { name: "Favorites", exact: true })
    .press("Enter");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("A.md");
  await page
    .getByRole("button", { name: "Favorites", exact: true })
    .press("Enter");
  await upload("C.md", "Redis");
  await expect(page.getByText(/another name/)).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).press("Enter");
  await expect(page.getByRole("button", { name: "Import .md" })).toBeEnabled();
  await expect(rows).toHaveCount(2);
  await expect(
    page.getByRole("textbox", { name: "Markdown note" }),
  ).toHaveValue("Postgres");
  expect(errors).toEqual([]);
});

test("different tabs changing theme and language preserve both preferences", async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  const errors = watchForErrors(other);
  await Promise.all([page.goto("/"), other.goto("/")]);
  const language = other.getByRole("combobox", { name: "Language" });
  await expect(language).toBeVisible();
  await page.getByRole("combobox", { name: "Theme" }).selectOption("dark");
  await expect(page.getByText("Settings saved")).toBeVisible();
  await language.selectOption("zh-TW");
  await expect(other.getByText("已儲存設定")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("combobox", { name: "主題" })).toHaveValue(
    "dark",
  );
  expect(errors).toEqual([]);
});
