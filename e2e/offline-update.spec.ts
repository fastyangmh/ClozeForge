import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { answerFields } from "./answers";
import { watchForErrors } from "./errors";

// Serve successive builds in an isolated subdirectory without changing the shared dist/.
async function host() {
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
    close: () => server.close(),
  };
}

test("an update waits for a pause and other tabs, then preserves the draft offline", async ({
  page,
  context,
}) => {
  const site = await host();
  try {
    const errors = watchForErrors(page);
    await page.goto(site.url);
    await page.getByText("Ready offline", { exact: true }).waitFor();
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
    await expect(
      page.getByText("Ready offline", { exact: true }),
    ).toBeVisible();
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
  } finally {
    await context.setOffline(false);
    site.close();
  }
});

test("a partial deployment cannot displace the current offline build", async ({
  page,
  context,
}) => {
  const site = await host();
  try {
    await page.goto(site.url);
    await page.getByText("Ready offline", { exact: true }).waitFor();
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
    await expect(
      page.getByText("Ready offline", { exact: true }),
    ).toBeVisible();
  } finally {
    await context.setOffline(false);
    site.close();
  }
});
