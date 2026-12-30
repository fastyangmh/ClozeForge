// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { App } from "../../app/App";
import { drawValues, usePreferences } from "../../app/preferences";
import { createWorkspace } from "../../app/workspace";
import { Database, LocalLibrary } from "../../infrastructure/database";
import { startPractice } from "../../domain/cloze/practice";
import { beginPractice } from "./session";

afterEach(() => {
  cleanup();
  usePreferences.setState(usePreferences.getInitialState());
  history.replaceState(null, "", "/");
});

async function setup(route: "document" | "report", forgotten: number) {
  const storage = new LocalLibrary(new Database());
  const terms = Array.from({ length: 30 }, (_, i) => "Term" + i);
  const source = terms.map((term) => term + " and the.").join(" ");
  const doc = await storage.create(
    { name: "Cache", source },
    {
      ...drawValues(usePreferences.getInitialState()),
      amount: { kind: "count", value: 20 },
    },
  );
  const session = beginPractice(
    startPractice(doc, 7, { amount: { kind: "all" } })!,
  );
  session.items.forEach((item, i) => {
    if (i < forgotten) session.reveal(item);
    else session.check(item, terms[i]!);
  });
  await storage.writePractice({ kind: "complete", report: session.finish()! });
  const workspace = createWorkspace(storage);
  await workspace.load();
  history.replaceState(
    null,
    "",
    route === "report" ? "/#/report" : "/#/document/" + doc.id,
  );
  render(<App initialWorkspace={workspace} />);
  return userEvent.setup();
}

test("Document starts a new Weakness Review using its settings, with five weak and fifteen other Practice Items", async () => {
  const user = await setup("document", 5);
  await user.click(
    await screen.findByRole("button", { name: "Start Weakness Review" }),
  );
  const article = await screen.findByRole("article");
  expect(within(article).getAllByRole("textbox")).toHaveLength(20);
  expect(screen.getByText("Weakness Review · 5 weak · 15 other")).toBeTruthy();
});

test("the Practice Report offers weak-only as a new session separate from the current Forgotten retry", async () => {
  const user = await setup("report", 5);
  expect(
    await screen.findByRole("button", { name: "Retry forgotten items" }),
  ).toBeTruthy();
  await user.click(screen.getByRole("checkbox", { name: "Weak items only" }));
  await user.click(
    screen.getByRole("button", { name: "Start Weakness Review" }),
  );
  const article = await screen.findByRole("article");
  expect(within(article).getAllByRole("textbox")).toHaveLength(5);
  expect(screen.getByText("Weakness Review · 5 weak · 0 other")).toBeTruthy();
  expect(screen.getByText(/fewer eligible items/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Finish practice" })).toBeTruthy();
});

test("when every item is Low, wait for the learner to choose Random and keep the document amount", async () => {
  const user = await setup("report", 0);
  await user.click(
    await screen.findByRole("button", { name: "Start Weakness Review" }),
  );
  const random = await screen.findByRole("button", {
    name: "Start Random practice",
  });
  expect(screen.queryByRole("article")).toBeNull();
  expect(screen.getByRole("alert").textContent).toContain(
    "No eligible High or Medium items",
  );
  await user.click(random);
  const article = await screen.findByRole("article");
  expect(within(article).getAllByRole("textbox")).toHaveLength(20);
  expect(screen.queryByText(/Weakness Review ·/)).toBeNull();
});

test("a review with an invalid saved Include lets the learner disable that rule locally and try again", async () => {
  const storage = new LocalLibrary(new Database());
  const doc = await storage.create(
    { name: "Cache", source: "Redis Redis." },
    {
      ...drawValues(usePreferences.getInitialState()),
      rules: [{ kind: "include", pattern: "[", flags: "u", enabled: true }],
    },
  );
  const session = beginPractice(startPractice(doc, 0)!);
  session.reveal(session.items[0]!);
  await storage.writePractice({ kind: "complete", report: session.finish()! });
  const workspace = createWorkspace(storage);
  await workspace.load();
  history.replaceState(null, "", "/#/report");
  render(<App initialWorkspace={workspace} />);
  const user = userEvent.setup();
  const start = screen.getByRole("button", { name: "Start Weakness Review" });
  await user.click(start);
  await user.click(
    await screen.findByRole("button", { name: "Disable rule 1" }),
  );
  await user.click(start);
  expect(
    await screen.findByText("Weakness Review · 1 weak · 0 other"),
  ).toBeTruthy();
  expect((await storage.readDraw(doc.id))?.rules[0]?.enabled).toBe(true);
});
