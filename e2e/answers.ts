import type { Page } from "@playwright/test";

export function answerFields(page: Page) {
  return page.getByRole("article").getByRole("textbox");
}
