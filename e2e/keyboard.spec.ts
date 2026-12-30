import { answerFields } from "./answers";
import { expect, test } from "@playwright/test";
import { watchForErrors } from "./errors";

// Supply a reproducible draw while retaining browser input and composition events.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const random = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (values) =>
      values instanceof Uint32Array && values.length === 1
        ? values.fill(0)
        : random(values);
  });
});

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
      const fields = answerFields(page);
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

test("auto-advance keeps the next input visible after many repeated Occurrences collapse", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 320, height: 420 });
  await page.goto("/");
  await page
    .getByRole("textbox")
    .fill(
      "Redis Kafka\n\n" +
        "Redis ".repeat(100) +
        "\n\n快取 MySQL Git Rust Nginx Vim Swift Java\n\n" +
        "the ".repeat(500),
    );
  await page.getByRole("button", { name: "Start practice" }).click();
  await answerFields(page).first().fill("Redis");
  const field = answerFields(page);
  await expect(field).toBeFocused();
  await expect(field).toBeInViewport({ ratio: 1 });
  await page.keyboard.type("wrong");
  await page.keyboard.press("Enter");
  await expect(field).toBeInViewport({ ratio: 1 });
  expect(
    await field.evaluate((node) => {
      const box = node.getBoundingClientRect();
      return document.elementFromPoint(box.left + 4, box.bottom - 2) === node;
    }),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test("expanded error feedback cannot cover a directly focused blank", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 340, height: 667 });
  await page.goto("/");
  await page
    .getByRole("textbox")
    .fill(
      "~~~\n" +
        "example\n".repeat(40) +
        "~~~\n\nRedis Kafka 快取 MySQL Git Rust Nginx Vim Swift Java\n\n" +
        "the ".repeat(300),
    );
  await page.getByRole("button", { name: "Start practice" }).click();
  const field = answerFields(page).first();
  await field.evaluate((input) => {
    const top = document.querySelector("footer")!.getBoundingClientRect().top;
    window.scrollBy(0, input.getBoundingClientRect().bottom - top + 2);
  });
  const point = await field.evaluate((node) => {
    const r = node.getBoundingClientRect();
    return [r.left + 10, r.top + 10] as const;
  });
  await page.mouse.click(...point);
  await page.keyboard.type("Re");
  // Check the same update that adds the error, before the next animation frame.
  await field.evaluate((node) => {
    const observer = new MutationObserver(() => {
      const box = node.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + 4, box.bottom - 2);
      node.dataset.visibleOnError = String(hit === node);
      observer.disconnect();
    });
    observer.observe(node, { attributeFilter: ["aria-invalid"] });
  });
  await page.keyboard.press("Enter");
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toBeFocused();
  expect(await field.getAttribute("data-visible-on-error")).toBe("true");
  expect(
    await field.evaluate((node) => {
      const box = node.getBoundingClientRect();
      return document.elementFromPoint(box.left + 4, box.bottom - 2) === node;
    }),
  ).toBe(true);
  expect(errors).toEqual([]);
});
