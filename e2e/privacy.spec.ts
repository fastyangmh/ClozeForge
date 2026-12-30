import {
  expect,
  test,
  type BrowserContext,
  type Request,
  type Page,
} from "@playwright/test";
import { answerFields } from "./answers";
import { watchForErrors } from "./errors";

const image = "https://cdn.example.invalid/cache.png";
const docs = "https://docs.example.invalid/guide";
const source = [
  "# SyntheticNote847",
  "",
  "Redis",
  "",
  "![Diagram](" + image + ") ![Copy][diagram] ![](" + image + ")",
  "",
  "[Guide][read] [Unsafe](javascript:void) [Local](/SyntheticNote847)",
  "",
  "<img src='https://third.example.invalid/SyntheticNote847'>",
  "",
  "<script>document.title='Raw markup ran'</script>",
  "",
  "[diagram]: " + image,
  "[read]: " + docs,
].join("\n");

// Intercept every off-origin request locally, including new tabs. Observe
// browser-context traffic too, because service worker requests can bypass routes.
async function observe(context: BrowserContext, origin: string) {
  const remote: Request[] = [];
  const local: Request[] = [];
  const sockets: string[] = [];
  const watchSockets = (page: Page) =>
    page.on("websocket", (socket) => sockets.push(socket.url()));
  context.pages().forEach(watchSockets);
  context.on("page", watchSockets);
  context.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol === "blob:" || url.protocol === "data:") return;
    (url.origin === origin ? local : remote).push(request);
  });
  let valid = true;
  await context.route("**/*", async (route) => {
    const url = route.request().url();
    if (new URL(url).origin === origin) return route.continue();
    if (url === image) {
      const headers = {
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-store",
      };
      if (!valid)
        return route.fulfill({
          headers,
          contentType: "text/html",
          body: "No image",
        });
      return route.fulfill({
        headers,
        path: "public/icon-192.png",
        contentType: "image/png",
      });
    }
    if (url === docs)
      return route.fulfill({
        contentType: "text/plain",
        body: "Local fixture",
      });
    return route.abort();
  });
  return {
    deny: () => {
      valid = false;
    },
    destinations: () => remote.map((r) => r.url()),
    verify: async () => {
      expect(sockets).toEqual([]);
      expect(local.some((r) => r.url().endsWith(".woff2"))).toBe(true);
      for (const request of local) {
        const url = new URL(request.url());
        expect(url.pathname).toMatch(
          /^\/(?:index\.html|assets\/[\w.-]+\.(?:js|css|woff2)|books\.svg|manifest\.webmanifest|icon-\d+\.png|sw\.js)?$/,
        );
        expect(url.search).toBe("");
      }
      for (const request of [...remote, ...local]) {
        expect(request.method()).toBe("GET");
        expect(request.postData()).toBeNull();
        expect(
          request.url() + JSON.stringify(await request.allHeaders()),
        ).not.toMatch(/SyntheticNote847|Redis|PrivateGuess573/);
      }
      for (const request of remote) {
        const headers = await request.allHeaders();
        expect(headers.referer).toBeUndefined();
        expect(headers.cookie).toBeUndefined();
      }
    },
  };
}
for (const locale of ["en", "zh-TW"]) {
  test(
    "paste, import, preview, edit and settle without sending study data in " +
      locale,
    async ({ page, context, baseURL }) => {
      const t = (en: string, zh: string) => (locale === "en" ? en : zh);
      const errors = watchForErrors(page);
      const traffic = await observe(context, baseURL!);
      const inert = async () => {
        await expect(page).toHaveTitle("ClozeForge");
        await expect(
          page.locator(
            "main script,main iframe,main object,main embed,main img[src*=third]",
          ),
        ).toHaveCount(0);
      };
      const press = (name: string) =>
        page.getByRole("button", { name, exact: true }).press("Enter");
      await page.goto("/");
      await page
        .getByRole("combobox", { name: "Language" })
        .selectOption(locale);
      await page
        .getByText(t("Ready offline", "可離線使用"), { exact: true })
        .waitFor();
      const note = page.getByRole("textbox", {
        name: t("Markdown note", "Markdown 筆記"),
      });
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.evaluate(
        (text) => navigator.clipboard.writeText(text),
        source,
      );
      await note.press("Control+v");
      await expect(note).toHaveValue(source);
      await inert();
      await press(t("Preview count", "預覽題數"));
      await expect(
        page.getByRole("region", { name: t("Draw preview", "出題預覽") }),
      ).toBeVisible();
      await inert();
      await note.fill("");
      await page.locator("input[type=file]").setInputFiles({
        name: "SyntheticNote847.md",
        buffer: Buffer.from(source),
        mimeType: "text/markdown",
      });
      await expect(note).toHaveValue(source);
      await inert();
      await page
        .getByRole("link", { name: t("Open document", "開啟文件") })
        .press("Enter");
      await expect(page.locator("pre")).toContainText("Raw markup ran");
      await inert();
      await press(t("Edit Markdown", "編輯 Markdown"));
      await expect(
        page.getByRole("textbox", { name: t("Document source", "文件原文") }),
      ).toHaveValue(source);
      await inert();
      await page.goto("/#/library");
      await press(t("Start practice", "開始練習"));
      const article = page.getByRole("article");
      await expect(article).toContainText("Raw markup ran");
      await expect(
        article.locator("script,img,iframe,object,embed,a,form,style"),
      ).toHaveCount(0);
      await expect(
        article.getByRole("button", {
          name: new RegExp(t("Load image", "載入圖片")),
        }),
      ).toHaveCount(3);
      await expect(
        article.getByRole("button", {
          name: new RegExp(t("Open link", "開啟連結")),
        }),
      ).toHaveCount(1);
      await inert();
      await answerFields(page).fill("PrivateGuess573");
      await answerFields(page).press("Enter");
      await answerFields(page).press("Alt+r");
      await press(t("Finish practice", "結束練習"));
      await expect(
        page.getByRole("heading", { name: t("Practice Report", "練習報告") }),
      ).toBeVisible();
      await expect(
        page.getByText("Redis", { exact: true }).first(),
      ).toBeVisible();
      await inert();
      await page.evaluate(async () => {
        await (await navigator.serviceWorker.ready).update();
      });
      await page.reload();
      await expect(
        page.getByText("Redis", { exact: true }).first(),
      ).toBeVisible();
      await expect(page).toHaveTitle("ClozeForge");
      expect(traffic.destinations()).toEqual([]);
      await traffic.verify();
      expect(errors).toEqual([]);
    },
  );
}

test("one confirmed image request, independent denial and retry, intentional external navigation", async ({
  page,
  context,
  baseURL,
}) => {
  const errors = watchForErrors(page);
  const traffic = await observe(context, baseURL!);
  await context.addCookies([
    {
      name: "fixture",
      value: "private",
      url: image,
      sameSite: "None",
      secure: true,
    },
  ]);
  await page.goto("/");
  await page.getByRole("textbox").fill(source);
  await page
    .getByRole("button", { name: "Start practice", exact: true })
    .press("Enter");
  const article = page.getByRole("article");
  const diagram = article.getByRole("button", { name: /Load image.*Diagram/ });
  const copy = article.getByRole("button", { name: /Load image.*Copy/ });
  const open = article.getByRole("button", {
    name: /Open link.*docs\.example/,
  });
  await expect(diagram).toBeVisible();
  page.once("dialog", (dialog) => dialog.dismiss());
  await diagram.press("Enter");
  page.once("dialog", (dialog) => dialog.dismiss());
  await open.press("Enter");
  expect(traffic.destinations()).toEqual([]);
  page.on("dialog", (dialog) => dialog.accept());
  await context.setOffline(true);
  await copy.press("Enter");
  await expect(article.getByText(/You are offline/)).toBeVisible();
  await context.setOffline(false);
  expect(traffic.destinations()).toEqual([]);
  await diagram.press("Enter");
  const loaded = article.getByRole("img", { name: "Diagram", exact: true });
  await expect(loaded).toBeVisible();
  expect(
    await loaded.evaluate((el) => (el as HTMLImageElement).naturalWidth),
  ).toBe(192);
  await expect(article.getByRole("img")).toHaveCount(1);
  expect(traffic.destinations()).toEqual([image]);
  traffic.deny();
  await copy.press("Enter");
  await expect(article.getByText(/Could not load image/)).toBeVisible();
  expect(traffic.destinations()).toEqual([image, image]);
  await expect(copy).toBeEnabled();
  const opened = context.waitForEvent("page");
  await open.press("Enter");
  const tab = await opened;
  await tab.waitForLoadState();
  expect(tab.url()).toBe(docs);
  expect(await tab.evaluate(() => window.opener === null)).toBe(true);
  await page.reload();
  await page
    .getByRole("button", { name: "Resume", exact: true })
    .press("Enter");
  await expect(diagram).toBeVisible();
  await expect(article.getByRole("img")).toHaveCount(0);
  expect(traffic.destinations()).toEqual([image, image, docs]);
  await traffic.verify();
  await tab.close();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
