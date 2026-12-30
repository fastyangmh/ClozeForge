import { test, expect, type Page } from "@playwright/test";
import { watchForErrors } from "../../e2e/errors";

// Compare bulk browser input with a plain textarea under the same engine.
// This command exercises the browser editing path without touching a clipboard.
async function insert(page: Page) {
  const editor = page.getByRole("textbox");
  const text = "Redis\n\n".repeat(1500);
  await editor.focus();
  const start = performance.now();
  await page.keyboard.insertText(text);
  const duration = performance.now() - start;
  await expect(editor).toHaveValue(text);
  await page.keyboard.press("y");
  await expect(editor).toHaveValue(text + "y");
  return duration;
}

test("bulk insertion into a plain textarea and the Library preserves every line", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const errors = watchForErrors(page);
  await page.setContent(
    '<textarea style="height:300px;width:650px"></textarea>',
  );
  const plain = await insert(page);
  await page.goto("/");
  const library = await insert(page);
  console.log("PERF bulk insertion", JSON.stringify({ plain, library }));
  expect(errors).toEqual([]);
});
