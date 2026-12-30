import { expect, test } from "@playwright/test";
import { answerFields } from "./answers";
import { watchForErrors } from "./errors";

for (const locale of ["en", "zh-TW"]) {
  test(
    "confirm the impact, restore, cancel and then confirm permanent deletion in " +
      locale,
    async ({ page }) => {
      const t = (en: string, zh: string) => (locale === "en" ? en : zh);
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      const press = async (name: string) => {
        await expect(button(name)).toBeEnabled();
        await button(name).press("Enter");
      };
      const errors = watchForErrors(page);
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      await page.getByRole("textbox").fill("# Cache\n\nRedis");
      await press(t("Start practice", "開始練習"));
      await answerFields(page).fill("Re");
      await press(t("Pause", "暫停"));
      await page.goto("/#/library");
      const resume = t("Resume", "繼續練習"),
        move = t("Move to trash Cache", "移至垃圾桶 Cache"),
        remove = t("Delete permanently Cache", "永久刪除 Cache");
      const trash = page.getByText(t("Trash (1)", "垃圾桶 (1)"), {
        exact: true,
      });
      const messages: string[] = [];
      let confirm = true;
      page.on("dialog", async (dialog) => {
        messages.push(dialog.message());
        if (confirm) await dialog.accept();
        else await dialog.dismiss();
      });
      await press(move);
      await expect(trash).toBeVisible();
      expect(messages[0]).toContain(t("Unfinished 1", "未完成練習 1"));
      await page.reload();
      await trash.press("Enter");
      await expect(button(resume)).toHaveCount(0);
      await press(t("Restore Cache", "復原 Cache"));
      await press(resume);
      await expect(answerFields(page)).toHaveValue("Re");
      await press(t("Pause", "暫停"));
      await page.goto("/#/library");
      await press(move);
      await trash.press("Enter");
      confirm = false;
      await press(remove);
      await expect(button(remove)).toBeEnabled();
      expect(messages.at(-1)).toContain(t("cannot be undone", "無法復原"));
      await page.reload();
      await trash.press("Enter");
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      confirm = true;
      await press(remove);
      await expect(trash).toHaveCount(0);
      await page.reload();
      await expect(page.getByRole("textbox")).toHaveValue("");
      await expect(button(resume)).toHaveCount(0);
      await expect(button(move)).toHaveCount(0);
      await expect(trash).toHaveCount(0);
      expect(errors).toEqual([]);
    },
  );
}

test("a second tab loses stale Resume and the saved note when another tab trashes it", async ({
  page,
  context,
}) => {
  const errors = watchForErrors(page);
  await page.goto("/");
  await page.getByRole("textbox").fill("# Queue\n\nProducer");
  await page.getByRole("button", { name: "Start practice" }).click();
  await answerFields(page).fill("Pro");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.goto("/#/library");
  const owner = await context.newPage();
  try {
    const otherErrors = watchForErrors(owner);
    await owner.goto("/");
    const resume = page.getByRole("button", { name: "Resume", exact: true });
    await expect(resume).toBeVisible();
    owner.once("dialog", (dialog) => dialog.accept());
    await owner.getByRole("button", { name: "Move to trash Queue" }).click();
    await expect(page.getByText("Trash (1)")).toBeVisible();
    await expect(resume).toHaveCount(0);
    await expect(page.getByRole("textbox")).toHaveValue("");
    await owner.getByText("Trash (1)").click();
    await owner.getByRole("button", { name: "Restore Queue" }).click();
    await expect(
      page.getByRole("button", { name: "Open Queue" }),
    ).toBeVisible();
    expect(errors.concat(otherErrors)).toEqual([]);
  } finally {
    await owner.close();
  }
});
