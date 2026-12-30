import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { expect, test as base, type Page } from "@playwright/test";
import { answerFields } from "./answers";
import { watchForErrors } from "./errors";

// Serve successive builds in an isolated subdirectory without changing the shared dist/.
async function host() {
  let denyRead = false;
  const index = await readFile("dist/index.html", "utf8");
  const worker = await readFile("dist/sw.js", "utf8");
  const next = index.replace("<title>ClozeForge", "<title>ClozeForge updated");
  const digest = (value: string) =>
    createHash("sha256").update(value).digest("base64");
  let version: "current" | "incomplete" | "updated" = "current";
  const server = createServer(async (req, res) => {
    if (!req.url?.startsWith("/app/")) {
      res.writeHead(404).end();
      return;
    }
    const file = req.url.slice(5) || "index.html";
    res.setHeader("Cache-Control", "no-store");
    if (file === "sw.js") {
      res.setHeader("Content-Type", "text/javascript");
      if (denyRead)
        res.write("caches.match=()=>Promise.reject(new Error('blocked'));\n");
      res.end(
        version === "current"
          ? worker
          : worker
              .replace(digest(index), digest(next))
              .replace('"version":"', '"version":"updated-'),
      );
    } else if (file === "index.html") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(version === "updated" ? next : index);
    } else if (/^(assets\/)?[\w.-]+$/.test(file)) {
      try {
        const data = await readFile("dist/" + file);
        const types: Record<string, string> = {
          js: "text/javascript",
          css: "text/css",
          woff2: "font/woff2",
          png: "image/png",
          svg: "image/svg+xml",
          webmanifest: "application/manifest+json",
        };
        const mime =
          types[file.slice(file.lastIndexOf(".") + 1)] ??
          "application/octet-stream";
        res.writeHead(200, { "Content-Type": mime }).end(data);
      } catch {
        res.writeHead(404).end();
      }
    } else res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Missing local server");
  return {
    url: "http://127.0.0.1:" + address.port + "/app/",
    publish: (build: "incomplete" | "updated") => {
      version = build;
    },
    denyRead: () => {
      denyRead = true;
    },
    close: () => server.close(),
  };
}

async function expectReady(page: Page) {
  await expect(page.getByText("Ready offline", { exact: true })).toBeVisible();
}
const test = base.extend<{
  site: Awaited<ReturnType<typeof host>>;
  errors: string[];
}>({
  errors: async ({ page }, use) => {
    await use(watchForErrors(page));
  },
  site: async ({ page, context }, use) => {
    const site = await host();
    try {
      await page.goto(site.url);
      await expectReady(page);
      await use(site);
    } finally {
      await context.setOffline(false);
      site.close();
    }
  },
});
test("an update waits for a pause and other tabs, then preserves the draft offline", async ({
  page,
  context,
  errors,
  site,
}) => {
  await page.evaluate(() => caches.open("other-app").then(() => {}));
  const before = await page.evaluate(() => caches.keys());
  await page.getByRole("textbox").fill("Redis");
  const press = (name: string) =>
    page.getByRole("button", { name, exact: true }).press("Enter");
  await press("Start practice");
  const answer = answerFields(page);
  await answer.fill("Re");
  site.publish("updated");
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.ready).update();
  });
  const link = page.getByRole("link", { name: "Back up before updating" });
  await expect(link).toBeVisible();
  await expect(answer).toBeFocused();
  await expect(answer).toHaveValue("Re");
  await link.press("Enter");
  const update = page.getByRole("button", { name: "Apply update" });
  await expect(update).toBeDisabled();
  await page.goto(site.url + "#/practice");
  await press("Pause");
  await link.press("Enter");
  const other = await context.newPage();
  await other.goto(site.url);
  await other.getByText("Ready offline", { exact: true }).waitFor();
  page.on("dialog", (dialog) => dialog.accept());
  await update.press("Enter");
  await expect(page.getByText(/Close other ClozeForge tabs/)).toBeVisible();
  await other.close();
  await context.setOffline(true);
  await update.press("Enter");
  await expect(page).toHaveTitle("ClozeForge updated");
  await expectReady(page);
  const after = await page.evaluate(() => caches.keys());
  expect(after).toContain("other-app");
  expect(after).toHaveLength(2);
  expect(after).not.toContain(before.find((key) => key !== "other-app"));
  await page.goto(site.url + "#/library");
  await press("Resume");
  await expect(answer).toHaveValue("Re");
  await answer.fill("Redis");
  await press("Finish practice");
  await expect(
    page.getByRole("heading", { name: "Practice Report" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("a partial deployment cannot displace the current offline build", async ({
  page,
  context,
  site,
}) => {
  site.publish("incomplete");
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    await registration.update();
    const worker = registration.installing;
    if (!worker) throw new Error("Update not detected");
    await new Promise<void>((resolve) =>
      worker.addEventListener("statechange", () => {
        if (worker.state === "redundant" || worker.state === "installed")
          resolve();
      }),
    );
  });
  await expect(
    page.getByRole("link", { name: "Back up before updating" }),
  ).toHaveCount(0);
  await context.setOffline(true);
  await page.reload();
  await expect(page).toHaveTitle("ClozeForge");
  await expectReady(page);
});

async function evictWaitingEntry(page: Page, old: string[]) {
  const removed = await page.evaluate(async (names) => {
    const key = (await caches.keys()).find((name) => !names.includes(name));
    return key && (await caches.open(key)).delete("index.html");
  }, old);
  expect(removed).toBe(true);
}
test("evicting a waiting build offline leaves the usable version in control", async ({
  site,
  page,
  context,
}) => {
  const before = await page.evaluate(() => caches.keys());
  site.publish("updated");
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.ready).update();
  });
  await page
    .getByRole("link", { name: "Back up before updating" })
    .press("Enter");
  await context.setOffline(true);
  await evictWaitingEntry(page, before);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Apply update" }).press("Enter");
  await expect(page.getByText(/Could not update/)).toBeVisible();
  await page.reload();
  await expect(page).toHaveTitle("ClozeForge");
  await expectReady(page);
});

test("cache read errors still allow reopening and practicing online", async ({
  site,
  page,
}) => {
  site.denyRead();
  site.publish("updated");
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.ready).update();
  });
  await page
    .getByRole("link", { name: "Back up before updating" })
    .press("Enter");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Apply update" }).press("Enter");
  await expect(page).toHaveTitle("ClozeForge updated");
  await expect(page.getByText(/Online only/)).toBeVisible();
  await page.goto(site.url + "#/library");
  await page.getByRole("textbox").fill("Redis");
  await page
    .getByRole("button", { name: "Start practice", exact: true })
    .press("Enter");
  await expect(answerFields(page)).toBeVisible();
});

test("closing all tabs during cache eviction still leaves the previous entry point offline", async ({
  site,
  page,
  context,
}) => {
  const before = await page.evaluate(() => caches.keys());
  site.publish("updated");
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.ready).update();
  });
  await expect(
    page.getByRole("link", { name: "Back up before updating" }),
  ).toBeVisible();
  await context.setOffline(true);
  await evictWaitingEntry(page, before);
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto(site.url);
  await expect(reopened).toHaveTitle("ClozeForge");
  await expect(
    reopened.getByRole("button", { name: "Start practice", exact: true }),
  ).toBeVisible();
});
