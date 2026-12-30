import { expect, type Page } from "@playwright/test";

export function acceptDiscard(page: Page) {
  page.once("dialog", async (dialog) => {
    expect(dialog.type()).toBe("confirm");
    expect(dialog.message()).toMatch(/Discard this session|捨棄這次練習/);
    await dialog.accept();
  });
}
