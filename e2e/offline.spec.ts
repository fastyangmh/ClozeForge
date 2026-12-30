import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { answerFields } from "./answers";
import { watchForErrors } from "./errors";

for (const locale of ["en", "zh-TW"]) {
  test(
    "reopen production offline, import, settle, review, back up and recover in " +
      locale,
    async ({ page, context }) => {
      const t = (en: string, zh: string) => (locale === "en" ? en : zh);
      const press = async (p: Page, name: string) => {
        const control = p.getByRole("button", { name, exact: true });
        await expect(control).toBeEnabled();
        await control.press("Enter");
      };
      const errors = watchForErrors(page);
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      const ready = t("Ready offline", "可離線使用");
      await expect(page.getByText(ready, { exact: true })).toBeVisible();
      await page.close();
      await context.setOffline(true);
      const offline = await context.newPage();
      const more = watchForErrors(offline);
      try {
        const navigation = await offline.goto("/");
        expect(navigation?.fromServiceWorker()).toBe(true);
        await expect(offline.getByText(ready, { exact: true })).toBeVisible();
        const source = "# Local\n\nRedis";
        await offline.locator("input[type=file]").setInputFiles({
          name: "Local.md",
          mimeType: "text/markdown",
          buffer: Buffer.from(source),
        });
        await expect(offline.getByRole("textbox")).toHaveValue(source);
        await press(offline, t("Start practice", "開始練習"));
        const field = answerFields(offline);
        await field.fill("wrong");
        await field.press("Enter");
        await expect(offline.getByRole("status")).toHaveText(
          t("Incorrect. Try again.", "答案不正確，請再試一次。"),
        );
        await field.press("Alt+r");
        await press(offline, t("Finish practice", "結束練習"));
        await press(offline, t("Start Weakness Review", "開始弱點複習"));
        await field.fill("Re");
        await press(offline, t("Pause", "暫停"));
        await offline.goto("/#/settings");
        await offline.reload();
        await expect(offline.getByText(ready, { exact: true })).toBeVisible();
        const download = offline.waitForEvent("download");
        offline.once("dialog", (d) => d.accept());
        await press(offline, t("Download backup", "下載備份"));
        const file = await (await download).path();
        const json = JSON.parse(await readFile(file, "utf8"));
        expect(json.history).toHaveLength(1);
        expect(json.progress[0].items[0].progress.draft).toBe("Re");
        await offline
          .getByLabel(t("JSON backup", "JSON 備份"))
          .setInputFiles(file);
        await expect(offline.getByRole("table")).toBeVisible();
        offline.once("dialog", (d) => d.accept());
        await press(offline, t("Replace library", "取代文件庫"));
        await expect(offline.getByRole("status")).toContainText(
          t("Backup restored.", "已還原備份。"),
        );
        await offline.goto("/#/library");
        await offline.reload();
        await press(offline, t("Resume", "繼續練習"));
        await expect(field).toHaveValue("Re");
        await field.fill("Redis");
        await press(offline, t("Finish practice", "結束練習"));
        await expect(
          offline.getByRole("heading", {
            name: t("Practice Report", "練習報告"),
            exact: true,
          }),
        ).toBeVisible();
        expect(
          await offline.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        expect(errors.concat(more)).toEqual([]);
      } finally {
        await context.setOffline(false);
        await offline.close();
      }
    },
  );
}

test("an insecure LAN origin explains the limitation and still supports practice", async ({
  page,
  baseURL,
}) => {
  const errors = watchForErrors(page);
  // Simulate HTTP LAN addressing while serving every byte from loopback.
  await page.route("http://clozeforge.test/**", async (route) => {
    const response = await route.fetch({
      url: new URL(new URL(route.request().url()).pathname, baseURL).href,
    });
    await route.fulfill({ response });
  });
  await page.goto("http://clozeforge.test/");
  expect(await page.evaluate(() => isSecureContext)).toBe(false);
  await expect(page.getByText(/Online only.*HTTPS or localhost/)).toBeVisible();
  await page.getByRole("textbox").fill("Redis");
  await page
    .getByRole("button", { name: "Start practice", exact: true })
    .press("Enter");
  await answerFields(page).fill("Redis");
  await page
    .getByRole("button", { name: "Finish practice", exact: true })
    .press("Enter");
  await expect(
    page.getByRole("heading", { name: "Practice Report" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("cache includes the install assets, fonts and lazy chunks, and detects eviction", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.getByText("Ready offline", { exact: true }).waitFor();
  const files = await page.evaluate(async () => {
    const [name] = await caches.keys();
    const cache = await caches.open(name!);
    const paths = (await cache.keys()).map((r) => new URL(r.url).pathname);
    await cache.delete("icon-192.png");
    return paths;
  });
  for (const file of [
    "/manifest.webmanifest",
    "/index.html",
    "/icon-192.png",
    "/icon-512.png",
    "/icon-180.png",
    "/books.svg",
  ])
    expect(files).toContain(file);
  for (const asset of [
    /\.css$/,
    /\.woff2$/,
    /\/backup-.*\.js$/,
    /\/analysis-.*\.js$/,
  ])
    expect(files.some((path) => asset.test(path))).toBe(true);
  await context.setOffline(true);
  try {
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByText(/Online only/)).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
  await expect(page.getByText("Ready offline", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(async () => (await caches.match("icon-192.png"))?.ok),
  ).toBe(true);
});

test("a force reload bypassing an active worker explains how to resume offline use", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByText("Ready offline", { exact: true }).waitFor();
  await page.addInitScript(() =>
    Object.defineProperty(navigator.serviceWorker, "controller", {
      value: null,
    }),
  );
  await page.reload();
  await expect(page.getByText(/Reload.*offline/)).toBeVisible();
});
