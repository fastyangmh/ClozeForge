import { watchForErrors } from "./errors";
import { expect, test } from "@playwright/test";

for (const locale of ["en", "zh-TW"]) {
  test(`paste, retry and recall a Word in ${locale}`, async ({
    page,
    context,
  }) => {
    const errors = watchForErrors(page);
    const requests: string[] = [];
    await page.goto("/");
    await page.getByRole("combobox", { name: "Language" }).selectOption(locale);
    const zh = locale === "zh-TW";
    const note = page.getByRole("textbox", {
      name: zh ? "Markdown 筆記" : "Markdown note",
    });
    const start = page.getByRole("button", {
      name: zh ? "開始練習" : "Start practice",
    });
    await expect(start).toBeDisabled();
    const source =
      "# Cache\n\nThe **Redis**.\n\n`6379`\n\n![demo](https://example.invalid/note.png)\n\n<img src='/note.png' onerror='alert(1)'>";
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.evaluate((text) => navigator.clipboard.writeText(text), source);
    await page.route("**/*", async (route) => {
      requests.push(route.request().url());
      await route.abort();
    });
    const began = Date.now();
    await note.focus();
    await page.keyboard.press("Control+v");
    await expect(note).toHaveValue(source);
    await start.click();
    const answer = page.getByRole("textbox", { name: zh ? "答案" : "Answer" });
    await expect(answer).toBeVisible();
    await expect(page.getByRole("article")).not.toContainText("Redis");
    await answer.fill("wrong");
    await answer.press("Enter");
    await expect(page.getByRole("status")).toHaveText(
      zh ? "答案不正確，請再試一次。" : "Incorrect. Try again.",
    );
    await answer.fill("Red");
    await page
      .getByRole("button", { name: zh ? "檢查答案" : "Check answer" })
      .click();
    await expect(
      page.getByText(zh ? "答錯次數 2" : "Incorrect checks 2"),
    ).toBeVisible();
    await answer.fill("Redis");
    await expect(answer).toHaveCount(0);
    await expect(page.getByRole("status")).toHaveText(
      zh ? "答對了！" : "Correct!",
    );
    await expect(page.getByRole("article")).toContainText("Redis");
    const elapsed = Date.now() - began;
    console.log(`Automated paste through retry: ${elapsed} ms`);
    expect(elapsed).toBeLessThan(30000);
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
    await page.unroute("**/*");
    await page.goBack();
    await expect(note).toHaveValue(source);
  });
}

test("keyboard feedback stays in view above a long code example", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.goto("/");
  await page
    .getByRole("textbox")
    .fill("**Redis**.\n\n~~~\n" + "example\n".repeat(70) + "~~~");
  await page.getByRole("button", { name: "Start practice" }).click();
  const answer = page.getByRole("textbox", { name: "Answer" });
  await answer.fill("wrong");
  await answer.press("Enter");
  await expect(page.getByRole("status")).toBeInViewport({ ratio: 1 });
  expect(errors).toEqual([]);
});
