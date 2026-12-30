import { expect, test } from "@playwright/test";
import { startPractice } from "../src/domain/cloze/practice";
import { answerFields } from "./answers";
import { watchForErrors } from "./errors";

test("bundled Worker matches deterministic core output including entities, and grading needs no worker", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  let workers = 0;
  page.on("worker", () => workers++);
  await page.addInitScript(() => {
    const random = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (values) =>
      values instanceof Uint32Array && values.length === 1
        ? values.fill(0)
        : random(values);
  });
  await page.goto("/");
  const source =
    "# Cache\n\nRe**dis** &amp; Redis 快取 Kafka Node.js UTF-8 Rust Vim Git Java";
  await page.getByRole("textbox").fill(source);
  await page.getByRole("button", { name: "Start practice" }).click();
  const fields = answerFields(page);
  await expect(fields.first()).toBeVisible();
  await expect(page.getByRole("article")).toContainText("&");
  expect(workers).toBe(1);
  const saved = await page.evaluate(async () => {
    const read = <T>(req: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    const db = await read(indexedDB.open("ClozeForge"));
    try {
      const rows = await read(
        db.transaction("plans").objectStore("plans").getAll(),
      );
      return rows[0].plan;
    } finally {
      db.close();
    }
  });
  const reference = startPractice(
    { id: saved.version.documentId, version: { ...saved.version, source } },
    0,
  );
  expect(saved).toEqual(reference);
  await fields.first().fill("Redis");
  await expect(
    page.getByRole("article").getByText("Redis", { exact: true }).first(),
  ).toBeVisible();
  expect(workers).toBe(1);
  expect(errors).toEqual([]);
});

test("cancel heavy analysis while the interface remains interactive, then select only a new Document", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.goto("/");
  const start = page.getByRole("button", { name: "Start practice" });
  const editor = page.getByRole("textbox", { name: "Markdown note" });
  await page.getByLabel("Markdown file").setInputFiles({
    name: "large.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("**Kafka** Redis *Rust* \n\n".repeat(20000)),
  });
  await expect(
    page.getByRole("button", { name: "Open large.md" }),
  ).toBeVisible();
  expect(await page.locator("pre").textContent()).toBe(
    "**Kafka** Redis *Rust* \n\n".repeat(20000),
  );
  const worker = page.waitForEvent("worker");
  await start.click();
  const running = await worker;
  const closed = running.waitForEvent("close");
  await page.getByRole("combobox", { name: "Theme" }).selectOption("dark");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  await page.getByRole("button", { name: "Cancel analysis" }).press("Enter");
  await closed;
  await expect(page.getByRole("article")).toHaveCount(0);
  await page.getByRole("button", { name: "New note" }).press("Enter");
  await editor.fill("MySQL");
  await start.click();
  await expect(answerFields(page)).toHaveCount(1);
  await answerFields(page).fill("MySQL");
  await expect(page.getByRole("article")).toHaveText("MySQL");
  expect(errors).toEqual([]);
});
