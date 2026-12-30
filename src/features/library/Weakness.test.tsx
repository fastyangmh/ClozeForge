// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  within,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { App } from "../../app/App";
import { drawValues, usePreferences } from "../../app/preferences";
import { createWorkspace } from "../../app/workspace";
import { Database, LocalLibrary } from "../../infrastructure/database";
import { startPractice } from "../../domain/cloze/practice";
import { beginPractice, beginRetry } from "../practice/session";

afterEach(() => {
  cleanup();
  usePreferences.setState(usePreferences.getInitialState());
  history.replaceState(null, "", "/");
});

test("Document history rebuilds ranked reasons after transfer, excluding paused work, discarded sessions and retry recovery", async () => {
  const storage = new LocalLibrary(new Database());
  const doc = await storage.create({
    name: "Example",
    source: "Redis Kafka Node.js SQLite",
  });
  const plan = startPractice(doc, 0, { amount: { kind: "all" } })!;
  const first = beginPractice(plan, () => 500);
  first.reveal(first.items[0]!);
  first.requestHint(first.items[1]!, 500);
  first.check(first.items[1]!, "Kafka");
  first.reveal(first.items[2]!);
  first.assessCorrect(first.items[2]!);
  await storage.writePractice({ kind: "complete", report: first.finish()! });
  const retry = beginRetry(first.history, () => 600)!;
  retry.check(retry.items[0]!, "Redis");
  await storage.writePractice({ kind: "complete", report: retry.finish()! });
  const discarded = beginPractice(plan, () => 700);
  discarded.reveal(discarded.items[3]!);
  await storage.writePractice({ kind: "save", ...discarded.snapshot()! });
  discarded.discard();
  await storage.writePractice({ kind: "discard", id: discarded.id });
  const paused = beginPractice(plan, () => 800);
  paused.reveal(paused.items[3]!);
  paused.pause();
  await storage.writePractice({ kind: "save", ...paused.snapshot()! });
  const copy = new LocalLibrary(new Database("copy"));
  await (await copy.previewBackup(await storage.exportBackup())).replace();
  const workspace = createWorkspace(copy);
  await workspace.load();
  history.replaceState(null, "", "/#/document/" + doc.id);
  render(<App initialWorkspace={workspace} />);
  const section = within(
    await screen.findByRole("region", { name: "Weakness levels" }),
  );
  const rows = section.getAllByRole("listitem");
  expect(rows).toHaveLength(4);
  expect(rows[0]?.textContent).toMatch(
    /Redis.*High.*Latest answer was Forgotten/,
  );
  expect(rows[0]?.textContent).toContain("Forgetting count 1");
  expect(rows[0]?.textContent).toContain("Lifetime independent recall 0%");
  expect(section.getByText("Kafka").closest("li")?.textContent).toContain(
    "Low",
  );
  expect(section.getByText("Node.js").closest("li")?.textContent).toContain(
    "Self-assessed correct",
  );
  expect(rows.at(-1)?.textContent).toMatch(
    /SQLite.*New.*No answered first pass/,
  );
  expect(rows.at(-1)?.textContent).toContain("Lifetime independent recall —");
});

test("a saved Document can show eligible New Practice Items on request without starting a session", async () => {
  const storage = new LocalLibrary(new Database());
  const doc = await storage.create({
    name: "Example",
    source:
      "# Heading\n\nRedis and Kafka Redis " +
      String.fromCharCode(96) +
      "code" +
      String.fromCharCode(96),
  });
  const workspace = createWorkspace(storage);
  await workspace.load();
  history.replaceState(null, "", "/#/document/" + doc.id);
  render(<App initialWorkspace={workspace} />);
  const user = userEvent.setup();
  const section = within(
    await screen.findByRole("region", { name: "Weakness levels" }),
  );
  await user.click(section.getByRole("button", { name: "Include new items" }));
  expect(await section.findAllByText("New")).toHaveLength(2);
  expect(section.getByText("Redis")).toBeTruthy();
  expect(section.getByText("Kafka")).toBeTruthy();
  expect(await storage.readPractice()).toBeNull();
});

test("fixing an invalid rule while finding New items keeps the temporary edit and the saved settings separate", async () => {
  const storage = new LocalLibrary(new Database());
  const workspace = createWorkspace(storage);
  await workspace.load();
  const doc = await storage.create(
    { name: "Rules", source: "Redis Kafka" },
    {
      ...drawValues(usePreferences.getInitialState()),
      rules: [{ kind: "include", pattern: "[", enabled: true, flags: "u" }],
    },
  );
  history.replaceState(null, "", "/#/document/" + doc.id);
  render(<App initialWorkspace={workspace} />);
  const user = userEvent.setup();
  const run = await screen.findByRole("button", { name: "Include new items" });
  await user.click(run);
  await user.click(await screen.findByRole("button", { name: "Edit rule 1" }));
  const input = screen.getByRole("textbox", { name: "Pattern 1" });
  await user.clear(input);
  await user.type(input, "Redis");
  await user.click(run);
  expect(await screen.findByText("New")).toBeTruthy();
  expect(screen.queryByText("Kafka")).toBeNull();
  expect((await storage.readDraw(doc.id))?.rules[0]?.pattern).toBe("[");
});
test("Mixed lists both eligible Sentences and Words as New, while mandatory marks retain priority", async () => {
  const storage = new LocalLibrary(new Database());
  const doc = await storage.create(
    { name: "Mixed", source: "{{Redis}}. Kafka stores." },
    {
      ...drawValues(usePreferences.getInitialState()),
      clozeType: "mixed",
      mixedTypes: "both",
    },
  );
  const workspace = createWorkspace(storage);
  await workspace.load();
  history.replaceState(null, "", "/#/document/" + doc.id);
  render(<App initialWorkspace={workspace} />);
  const user = userEvent.setup();
  const section = within(
    await screen.findByRole("region", { name: "Weakness levels" }),
  );
  await user.click(section.getByRole("button", { name: "Include new items" }));
  expect(await section.findAllByText("New")).toHaveLength(4);
  expect(section.getByText("Kafka stores")).toBeTruthy();
  expect(section.getByText("Kafka")).toBeTruthy();
  expect(section.getAllByText("Redis")).toHaveLength(1);
});

test("a learner can find and undo an ignored New Word after reopening a Document without re-running its rules", async () => {
  const storage = new LocalLibrary(new Database());
  const doc = await storage.create({
    name: "Cache",
    source: "Redis Redis Kafka",
  });
  const workspace = createWorkspace(storage);
  await workspace.load();
  history.replaceState(null, "", "/#/document/" + doc.id);
  const view = render(<App initialWorkspace={workspace} />);
  const user = userEvent.setup();
  const press = async (name: RegExp) =>
    user.click(await screen.findByRole("button", { name }));
  await press(/^Include new items$/);
  await press(/^Ignore Redis/);
  expect(await screen.findByText("Ignored")).toBeTruthy();
  view.unmount();
  const reopened = createWorkspace(storage);
  await reopened.load();
  render(<App initialWorkspace={reopened} />);
  await press(/^Ignored items/);
  expect(await screen.findByText("Redis")).toBeTruthy();
  expect(screen.queryByText("Kafka")).toBeNull();
  await press(/^Undo ignore Redis/);
  expect(await screen.findByText("No ignored items")).toBeTruthy();
  expect(await storage.readIgnored(doc.id)).toEqual([]);
});

test("Fresh draw from a report reads today's Ignored Items while replay retains both original Occurrences", async () => {
  const storage = new LocalLibrary(new Database());
  const doc = await storage.create({
    name: "Cache",
    source: "Redis Redis Kafka",
  });
  const plan = startPractice(doc, 1, { amount: { kind: "all" } })!;
  const first = beginPractice(plan);
  first.reveal(first.items[0]!);
  await storage.writePractice({ kind: "complete", report: first.finish()! });
  const workspace = createWorkspace(storage);
  await workspace.load();
  await storage.setIgnored(doc.id, plan.items[0]!.key, true);
  history.replaceState(null, "", "/#/report");
  render(<App initialWorkspace={workspace} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Fresh draw" }));
  const article = await screen.findByRole("article");
  expect(within(article).getAllByRole("textbox")).toHaveLength(1);
  expect(article.textContent).toContain("Redis Redis");
  expect(plan.items[0]?.occurrences).toHaveLength(2);
});

test("preview and start from the same pasted Document exclude an ignored repeated Word even with a matching Include", async () => {
  const storage = new LocalLibrary(new Database());
  const source = "# Cache\n\nRedis Redis Kafka";
  const doc = await storage.create(
    { name: "Cache", source },
    {
      ...drawValues(usePreferences.getInitialState()),
      amount: { kind: "all" },
      rules: [
        { kind: "include", enabled: true, pattern: "Redis|Kafka", flags: "" },
      ],
    },
  );
  const plan = startPractice(doc, 1, { amount: { kind: "all" } })!;
  await storage.setIgnored(doc.id, plan.items[0]!.key, true);
  const workspace = createWorkspace(storage);
  await workspace.load();
  workspace.edit(source);
  render(<App initialWorkspace={workspace} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Preview count" }));
  const preview = await screen.findByRole("region", { name: "Draw preview" });
  expect(preview.textContent).toContain("1 position");
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  const article = await screen.findByRole("article");
  expect(within(article).getAllByRole("textbox")).toHaveLength(1);
  expect(article.textContent).toContain("Redis Redis");
});

test("the Ignored Items link from an empty Fresh draw shows the current list even if another tab changed it after load", async () => {
  const storage = new LocalLibrary(new Database());
  const doc = await storage.create({ name: "Cache", source: "Redis Redis" });
  const plan = startPractice(doc, 1)!;
  const first = beginPractice(plan);
  first.reveal(first.items[0]!);
  await storage.writePractice({ kind: "complete", report: first.finish()! });
  const workspace = createWorkspace(storage);
  await workspace.load();
  const other = new LocalLibrary(new Database());
  const key = plan.items[0]!.key;
  await other.setIgnored(doc.id, key, true);
  history.replaceState(null, "", "/#/report");
  render(<App initialWorkspace={workspace} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Fresh draw" }));
  await user.click(await screen.findByRole("link", { name: "Ignored items" }));
  await user.click(
    await screen.findByRole("button", { name: "Ignored items (1)" }),
  );
  expect(
    await screen.findByRole("button", { name: /^Undo ignore Redis/ }),
  ).toBeTruthy();
  await other.setIgnored(doc.id, key, false);
  expect(await screen.findByText("No ignored items")).toBeTruthy();
});

test("ignoring a Mixed manual mark makes its competing Word available to ignore without losing undo", async () => {
  const storage = new LocalLibrary(new Database());
  const doc = await storage.create(
    { name: "Cache", source: "{{Redis}}." },
    { ...drawValues(usePreferences.getInitialState()), clozeType: "mixed" },
  );
  const workspace = createWorkspace(storage);
  await workspace.load();
  history.replaceState(null, "", "/#/document/" + doc.id);
  render(<App initialWorkspace={workspace} />);
  const user = userEvent.setup();
  const click = async (name: string) =>
    user.click(await screen.findByRole("button", { name }));
  await click("Include new items");
  await click("Ignore Redis (Custom)");
  expect(
    await screen.findByRole("button", { name: "Ignore Redis (Word)" }),
  ).toBeTruthy();
  await click("Undo ignore Redis (Custom)");
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "Ignore Redis (Word)" }),
    ).toBeNull(),
  );
});
