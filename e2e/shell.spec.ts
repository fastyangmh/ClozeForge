import { expect, test } from "@playwright/test";

test("the static build opens without browser errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/");
  await expect(page).toHaveTitle("ClozeForge");
  await expect(page.getByRole("heading", { name: "ClozeForge" })).toBeVisible();
  expect(errors).toEqual([]);
});
