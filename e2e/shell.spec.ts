import { expect, test, type Page } from "@playwright/test";

function watchForErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

test("the static build opens without browser errors", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/");
  await expect(page).toHaveTitle("ClozeForge");
  await expect(page.getByRole("heading", { name: "ClozeForge" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("keyboard navigation, locale and theme work across screen sizes", async ({
  page,
  baseURL,
}) => {
  const errors = watchForErrors(page);
  const external: string[] = [];
  page.on("request", (req) => {
    if (new URL(req.url()).origin !== baseURL) external.push(req.url());
  });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Toggle navigation" });
  await page.keyboard.press("Tab");
  await expect(toggle).toBeFocused();
  expect(
    await toggle.evaluate((element) =>
      parseInt(getComputedStyle(element).outlineWidth),
    ),
  ).toBeGreaterThanOrEqual(2);
  if ((await toggle.getAttribute("aria-expanded")) === "false")
    await page.keyboard.press("Enter");
  const library = page.getByRole("link", { name: "Library" });
  for (
    let tab = 0;
    tab < 4 && !(await library.evaluate((el) => el === document.activeElement));
    tab++
  )
    await page.keyboard.press("Tab");
  await expect(library).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Document" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Document" })).toBeFocused();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Document" })).toBeVisible();
  await page.goBack();
  await page
    .getByRole("textbox", { name: "Markdown note" })
    .fill("中文 + English");
  const background = () =>
    page
      .locator("body")
      .evaluate((body) => getComputedStyle(body).backgroundColor);
  const dark = await background();
  await page.getByRole("combobox", { name: "Theme" }).selectOption("light");
  expect(await background()).not.toBe(dark);
  await page.getByRole("combobox", { name: "Language" }).selectOption("zh-TW");
  await expect(page.getByRole("heading", { name: "文件庫" })).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Markdown 筆記" }),
  ).toHaveValue("中文 + English");
  await page.getByRole("combobox", { name: "主題" }).selectOption("dark");
  expect(await background()).toBe(dark);
  await page.getByRole("combobox", { name: "介面語言" }).selectOption("en");
  for (const width of [320, 768, 1366]) {
    await page.setViewportSize({ width, height: 760 });
    await expect(toggle).toHaveAttribute("aria-expanded", String(width >= 768));
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await page
    .getByRole("textbox")
    .fill("![test](https://example.invalid/pixel.png)");
  await page.getByRole("link", { name: "Open document" }).click();
  await expect(page.getByRole("heading", { name: "Document" })).toBeVisible();
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});
