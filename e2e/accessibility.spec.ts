import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page, type Locator } from "@playwright/test";
import { answerFields } from "./answers";
import { watchForErrors } from "./errors";

async function checkWidth(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}
async function checkView(page: Page) {
  await checkWidth(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.slice(0, 4).map((n) => [n.target, n.failureSummary]),
    })),
  ).toEqual([]);
}

async function unobstructed(field: Locator) {
  await expect(field).toBeFocused();
  await expect
    .poll(() =>
      field.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const top = visualViewport?.offsetTop ?? 0;
        const bottom = top + (visualViewport?.height ?? innerHeight);
        const footer = document
          .querySelector("footer")!
          .getBoundingClientRect();
        return (
          box.top >= top &&
          box.bottom <= Math.min(bottom, footer.top) &&
          [box.top + 4, box.bottom - 4].every(
            (y) => document.elementFromPoint(box.left + 8, y) === el,
          )
        );
      }),
    )
    .toBe(true);
}

for (const locale of ["en", "zh-TW"]) {
  const t = (en: string, zh: string) => (locale === "en" ? en : zh);
  test(
    "bilingual keyboard, reduced motion, labels, feedback and reflow in " +
      locale,
    async ({ page, browser }) => {
      const errors = watchForErrors(page);
      await page.emulateMedia({
        reducedMotion: "reduce",
        colorScheme: locale === "en" ? "light" : "dark",
      });
      await page.goto("/");
      console.log(
        browser.version(),
        await page.evaluate(() => navigator.userAgent),
      );
      await page.keyboard.press("Tab");
      const menu = page.getByRole("button", { name: "Toggle navigation" });
      await expect(menu).toBeFocused();
      expect(
        await menu.evaluate((el) =>
          parseFloat(getComputedStyle(el).outlineWidth),
        ),
      ).toBeGreaterThanOrEqual(2);
      expect(
        await menu.evaluate((el) => getComputedStyle(el).transitionDuration),
      ).toBe("0s");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      const press = (name: string) =>
        page.getByRole("button", { name, exact: true }).press("Enter");
      await page
        .getByRole("combobox", { name: t("Question amount", "出題數量") })
        .selectOption("all");
      await page
        .getByRole("textbox")
        .fill(
          "Redis\n\n~~~\n" +
            "code\n".repeat(24) +
            "~~~\n\n快取\n\n" +
            "the ".repeat(140),
        );
      await checkView(page);
      await press(t("Start practice", "開始練習"));
      const fields = answerFields(page);
      await expect(fields).toHaveCount(2);
      const first = fields.first();
      await first.focus();
      await page.keyboard.type("Re");
      await page.keyboard.press("Tab");
      await unobstructed(fields.last());
      await page.keyboard.press("Shift+Tab");
      await unobstructed(first);
      await expect(first).toHaveValue("Re");
      await page.keyboard.press("Enter");
      await expect(first).toHaveAttribute("aria-invalid", "true");
      await expect(first).toHaveAccessibleDescription(
        t("Incorrect. Try again.", "答案不正確，請再試一次。"),
      );
      await expect(page.getByRole("status")).toContainText(
        t("Incorrect", "答案不正確"),
      );
      await page.setViewportSize({ width: 320, height: 420 });
      await unobstructed(first);
      await checkView(page);
      await page.keyboard.press("Escape");
      await expect(first).not.toBeFocused();
      await first.fill("Redis");
      await expect(fields).toHaveCount(1);
      await unobstructed(first);
      await page.keyboard.press("Alt+r");
      await expect(fields).toHaveCount(0);
      await press(t("Finish practice", "結束練習"));
      await expect(
        page.getByText("快取", { exact: true }).first(),
      ).toBeVisible();
      await checkView(page);
      expect(errors).toEqual([]);
    },
  );
  test(
    "touch or pointer and multiline submission survive a smaller visual viewport in " +
      locale,
    async ({ page }, info) => {
      const errors = watchForErrors(page);
      const activate = (locator: Locator) =>
        info.project.use.hasTouch ? locator.tap() : locator.click();
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      await page.emulateMedia({
        colorScheme: locale === "en" ? "dark" : "light",
      });
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      await activate(page.getByRole("radio", { name: t("Sentence", "句子") }));
      await page.locator("input[type=file]").setInputFiles({
        name: "Cache.md",
        mimeType: "text/markdown",
        buffer: Buffer.from(
          "# Cache\n\n~~~\n" +
            "line\n".repeat(22) +
            "~~~\n\nRedis 是\n快取。\n\n~~~\n" +
            "line\n".repeat(15) +
            "~~~",
        ),
      });
      await expect(page.getByRole("textbox")).toHaveValue(/Redis/);
      await activate(
        page.getByRole("link", { name: t("Open document", "開啟文件") }),
      );
      await expect(page.locator("pre")).toContainText("Redis");
      const preview = page.getByRole("region", {
        name: t("Document source", "文件原文"),
      });
      await preview.press("End");
      await expect
        .poll(() => preview.evaluate((el) => el.scrollTop))
        .toBeGreaterThan(0);
      await checkView(page);
      await page.goto("/#/library");
      await activate(button(t("Start practice", "開始練習")));
      const field = answerFields(page);
      await activate(field);
      await field.fill("Redis 是");
      await field.press("Enter");
      await expect(field).toHaveValue("Redis 是\n");
      await expect(field).toHaveAttribute("aria-invalid", "false");
      await field.press(locale === "en" ? "Control+Enter" : "Meta+Enter");
      await expect(field).toHaveAttribute("aria-invalid", "true");
      // Reproduce a visual viewport resize without claiming a native keyboard.
      await simulateKeyboard(page);
      await unobstructed(field);
      await field.fill("Redis 是\n" + "快\n".repeat(4));
      await unobstructed(field);
      await field.fill("Redis 是\n");
      await field.press("Control+Enter");
      await unobstructed(field);
      await expect
        .poll(() =>
          page
            .locator("footer")
            .evaluate((el) => el.getBoundingClientRect().bottom),
        )
        .toBeLessThanOrEqual(381);
      await page.evaluate(() => {
        const viewport = window.visualViewport!;
        Reflect.deleteProperty(viewport, "height");
        viewport.dispatchEvent(new Event("resize"));
      });
      await activate(button(t("Hint", "提示")));
      await expect(field).toHaveValue("Redis 是\n");
      await activate(button(t("Pause", "暫停")));
      await page.reload();
      await activate(button(t("Resume", "繼續練習")));
      // A submitted error stays out of storage. A new, unsubmitted draft survives.
      await expect(field).toHaveValue("");
      await field.fill("Redis 是\n快");
      await activate(button(t("Pause", "暫停")));
      await page.reload();
      await activate(button(t("Resume", "繼續練習")));
      await expect(field).toHaveValue("Redis 是\n快");
      await field.fill("Redis 是\n快取");
      await expect(field).toHaveCount(0);
      await activate(button(t("Finish practice", "結束練習")));
      await expect(
        page.getByRole("button", {
          name: t("Fresh draw", "重新抽題"),
          exact: true,
        }),
      ).toBeVisible();
      await page.goto("/#/settings");
      await expect(button(t("Download backup", "下載備份"))).toBeVisible();
      await checkView(page);
      expect(errors).toEqual([]);
    },
  );
}

test("200% zoom leaves answer, hint and finish controls usable with keyboard focus", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 640, height: 800 });
  await page.goto("/");
  await page.getByRole("textbox").fill("Redis");
  await page.evaluate(() => (document.documentElement.style.zoom = "2"));
  const start = page.getByRole("button", {
    name: "Start practice",
    exact: true,
  });
  await start.scrollIntoViewIfNeeded();
  await expect(start).toBeInViewport({ ratio: 1 });
  await start.press("Enter");
  const answer = answerFields(page);
  await answer.focus();
  await answer.press("Alt+h");
  await unobstructed(answer);
  await expect(answer).toHaveAccessibleDescription(/_/);
  await expect(
    page.getByRole("button", { name: "Reveal answer" }),
  ).toBeVisible();
  await checkWidth(page);
  await answer.fill("Redis");
  await expect(answer).toHaveCount(0);
  const finish = page.getByRole("button", {
    name: "Finish practice",
    exact: true,
  });
  await finish.scrollIntoViewIfNeeded();
  await expect(finish).toBeInViewport({ ratio: 1 });
  await finish.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Practice Report" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("changing zoom during an incorrect answer keeps the active field above feedback", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 768, height: 780 });
  await page.goto("/");
  await page
    .getByRole("combobox", { name: "Question amount" })
    .selectOption("all");
  await page
    .getByRole("textbox")
    .fill("Redis\n\n~~~\n" + "code\n".repeat(24) + "~~~\n\n快取");
  await page
    .getByRole("button", { name: "Start practice", exact: true })
    .press("Enter");
  const field = answerFields(page).first();
  await field.fill("Re");
  await field.press("Enter");
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await page.evaluate(() => (document.documentElement.style.zoom = "2"));
  await unobstructed(field);
  await expect(field).toHaveValue("Re");
  expect(errors).toEqual([]);
});

async function simulateKeyboard(page: Page) {
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, "height", {
      configurable: true,
      value: 380,
    });
    viewport.dispatchEvent(new Event("resize"));
  });
}
test("floating controls, Tab and auto-advance stay above a simulated touch keyboard", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 390, height: 890 });
  await page.goto("/");
  await page
    .getByRole("combobox", { name: "Question amount" })
    .selectOption("all");
  const gap = "\n\n~~~\n" + "code\n".repeat(25) + "~~~\n\n";
  await page.getByRole("textbox").fill("Redis" + gap + "快取" + gap + "Kafka");
  await page
    .getByRole("button", { name: "Start practice", exact: true })
    .press("Enter");
  const fields = answerFields(page);
  await fields.first().focus();
  await simulateKeyboard(page);
  await page.keyboard.press("Tab");
  await unobstructed(fields.nth(1));
  const previous = page.locator("footer button").first();
  await previous.focus();
  await expect
    .poll(() => previous.evaluate((el) => el.getBoundingClientRect().bottom))
    .toBeLessThanOrEqual(380);
  await previous.click();
  await unobstructed(fields.first());
  await fields.first().fill("Redis");
  await unobstructed(fields.first());
  await page.keyboard.press("Tab");
  await unobstructed(fields.last());
  expect(errors).toEqual([]);
});
