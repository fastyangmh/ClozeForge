import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import fixture from "../test/library-v2.json" with { type: "json" };
import { answerFields } from "./answers";
import { watchForErrors } from "./errors";

test("upgrade an old profile, restore a pending Retry Round elsewhere and replay the original token", async ({
  page,
  browser,
  baseURL,
}) => {
  const errors = watchForErrors(page);
  // Seed IndexedDB before the application starts. Dexie schema 2 uses native version 20.
  await page.goto("/books.svg");
  await page.evaluate(
    (data) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("ClozeForge", 20);
        request.onerror = () => reject(request.error);
        request.onupgradeneeded = () => {
          const db = request.result;
          db.createObjectStore("preferences").put(data.preferences, "defaults");
          const docs = db.createObjectStore("documents", { keyPath: "id" });
          for (const index of ["name", "openedAt", "sourceLength"])
            docs.createIndex(index, index);
          docs.add(data.documents);
          const versions = db.createObjectStore("versions", { keyPath: "id" });
          versions.createIndex("documentId", "documentId");
          versions.createIndex(
            "[documentId+revision]",
            ["documentId", "revision"],
            { unique: true },
          );
          versions.add(data.versions);
          const plans = db.createObjectStore("plans", { keyPath: "id" });
          plans.add(data.plans);
          plans.add({ ...data.plans, id: data.earlier.id });
          const progress = db.createObjectStore("progress", { keyPath: "id" });
          progress.createIndex("updatedAt", "updatedAt");
          progress.add(data.progress);
          progress.add(data.earlier);
        };
        request.onsuccess = () => {
          request.result.close();
          resolve();
        };
      }),
    fixture,
  );
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Resume", exact: true }),
  ).toBeVisible();
  await page.goto("/#/settings");
  page.once("dialog", (dialog) => dialog.accept());
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download backup" }).press("Enter");
  const file = await (await download).path();
  const raw = await readFile(file, "utf8");
  expect(raw).not.toContain("old guess");
  expect(JSON.parse(raw)).toMatchObject({
    formatVersion: 2,
    plans: expect.arrayContaining([
      expect.objectContaining({
        engineVersion: 1,
        items: fixture.plans.plan.items,
      }),
    ]),
    progress: [
      { id: "earlier", items: [{ progress: { draft: "", errors: 1 } }] },
      { id: "session", items: [{ progress: { draft: "No" } }] },
    ],
  });
  const copy = await browser.newPage({ viewport: page.viewportSize() });
  const secondErrors = watchForErrors(copy);
  try {
    await copy.goto(baseURL + "/#/settings");
    const invalid = JSON.parse(raw);
    invalid.plans[0].rules = [
      { kind: "extract", pattern: "[", flags: "", enabled: true },
    ];
    await copy.getByLabel("JSON backup").setInputFiles({
      name: "invalid.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(invalid)),
    });
    await expect(copy.getByRole("alert")).toContainText("Check rule 1");
    await expect(copy.getByRole("table")).toHaveCount(0);
    await copy.getByLabel("JSON backup").setInputFiles(file);
    await expect(copy.getByText("Backup format v2")).toBeVisible();
    for (const name of ["Documents", "Completed", "Unfinished"])
      await expect(
        copy
          .getByRole("row", { name: new RegExp("^" + name) })
          .getByRole("cell"),
      ).toHaveText(["0", name === "Unfinished" ? "2" : "1"]);
    copy.once("dialog", (dialog) => dialog.accept());
    await copy.getByRole("button", { name: "Replace library" }).press("Enter");
    await expect(copy.getByRole("status")).toHaveText("Backup restored.");
    await copy.goto(baseURL + "/");
    await copy.reload();
    await copy
      .getByRole("button", { name: "Resume", exact: true })
      .press("Enter");
    const input = answerFields(copy);
    await expect(input).toHaveValue("No");
    await expect(copy.getByRole("article")).toContainText(".js");
    await input.fill("Node");
    await copy.getByRole("button", { name: "Finish round" }).press("Enter");
    await expect(copy.getByText("Recovered 1")).toBeVisible();
    await expect(copy.getByText("Forgetting count 1")).toBeVisible();
    await copy.getByRole("button", { name: "Replay selection" }).press("Enter");
    await expect(input).toHaveValue("");
    await expect(copy.getByRole("article")).toContainText(".js");
    expect(errors.concat(secondErrors)).toEqual([]);
  } finally {
    await copy.close();
  }
});
