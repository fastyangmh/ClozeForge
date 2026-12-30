import { expect, test } from "@playwright/test";
import { watchForErrors } from "./errors";

for (const locale of ["en", "zh-TW"]) {
  test(
    "keyboard navigation and Chinese composition in " + locale,
    async ({ page, context }) => {
      const errors = watchForErrors(page);
      const zh = locale === "zh-TW";
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      // Supply a reproducible draw while retaining actual input and composition events.
      await page.evaluate(() => {
        const random = crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues = (values) =>
          values instanceof Uint32Array && values.length === 1
            ? values.fill(0)
            : random(values);
      });
      await page
        .getByRole("textbox")
        .fill(
          "Redis Kafka\n\n~~~\n" +
            "example\n".repeat(50) +
            "~~~\n\n快取 MySQL Git Rust Nginx Vim Swift Java\n\nRedis",
        );
      await page
        .getByRole("button", { name: zh ? "開始練習" : "Start practice" })
        .press("Enter");
      await expect(page.getByRole("navigation")).toBeHidden();
      const fields = page.getByRole("textbox");
      await expect(fields).toHaveCount(3);
      const first = fields.first(),
        second = fields.nth(1);
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await expect(first).toBeFocused();
      await first.pressSequentially("Red");
      await page.keyboard.press("Tab");
      await expect(second).toBeFocused();
      await expect(second).toBeInViewport({ ratio: 1 });
      expect(
        await second.evaluate((node) => {
          const r = node.getBoundingClientRect();
          return document.elementFromPoint(r.left + 4, r.bottom - 3) === node;
        }),
      ).toBe(true);
      await page.keyboard.press("Shift+Tab");
      await expect(first).toBeFocused();
      await expect(first).toHaveValue("Red");
      await first.press("Escape");
      await expect(first).not.toBeFocused();
      await second.focus();
      const client = await context.newCDPSession(page);
      await client.send("Input.imeSetComposition", {
        text: "快取",
        selectionStart: 2,
        selectionEnd: 2,
      });
      await expect(fields).toHaveCount(3);
      await expect(second).toBeFocused();
      await client.send("Input.insertText", { text: "快取" });
      await client.detach();
      await expect(first).toBeFocused();
      await expect(fields).toHaveCount(2);
      await page.keyboard.type("is");
      await expect(fields).toHaveCount(0);
      await expect(page.getByRole("progressbar")).toHaveAttribute("value", "2");
      await expect(page.getByRole("status")).toHaveText(
        zh ? "答對了！" : "Correct!",
      );
      expect(errors).toEqual([]);
    },
  );
}
