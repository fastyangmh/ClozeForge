// @vitest-environment jsdom
import { beginPractice } from "../practice/session";
import { startPractice } from "../../domain/cloze/practice";
import { Database, LocalLibrary } from "../../infrastructure/database";
import { createWorkspace } from "../../app/workspace";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { drawValues, usePreferences } from "../../app/preferences";
import { App } from "../../app/App";

afterEach(() => {
  cleanup();
  usePreferences.setState(usePreferences.getInitialState());
  history.replaceState(null, "", "/");
  vi.restoreAllMocks();
});

test("a local Markdown file can be opened as plain text without executing markup", async () => {
  const user = userEvent.setup();
  render(<App />);
  const text = "# Redis\n<script>private()</script>";
  const file = new File([text], "note.md", { type: "text/markdown" });
  await user.upload(screen.getByLabelText("Markdown file"), file);
  expect(
    await screen.findByDisplayValue(text, { normalizer: (value) => value }),
  ).toBeTruthy();
  await user.click(screen.getByRole("link", { name: "Open document" }));
  await screen.findByRole("heading", { name: "Document" });
  await screen.findByText(/private\(\)/);
  expect(screen.getByRole("main").textContent).toContain(
    "<script>private()</script>",
  );
});

test("canceling a replacement keeps pasted content", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.type(screen.getByRole("textbox"), "Original");
  vi.spyOn(window, "confirm").mockReturnValue(false);
  await user.upload(
    screen.getByLabelText("Markdown file"),
    new File(["Replacement"], "new.md"),
  );
  expect(screen.getByRole("textbox")).toHaveProperty("value", "Original");
});

function delayFile(text: string, respectAbort = false) {
  let finish: () => void;
  vi.spyOn(FileReader.prototype, "readAsArrayBuffer").mockImplementationOnce(
    function (this: FileReader) {
      finish = () => {
        Object.defineProperty(this, "result", {
          value: new TextEncoder().encode(text).buffer,
        });
        this.dispatchEvent(new ProgressEvent("load"));
        this.dispatchEvent(new ProgressEvent("loadend"));
      };
    },
  );
  if (respectAbort)
    vi.spyOn(FileReader.prototype, "abort").mockImplementation(() => {
      finish = () => {};
    });
  return () => finish();
}

test("an earlier import cannot replace a new draft after leaving the Library", async () => {
  const user = userEvent.setup();
  const finish = delayFile("Stale");
  render(<App />);
  await user.upload(
    screen.getByLabelText("Markdown file"),
    new File(["Stale"], "old.md"),
  );
  await user.click(screen.getByRole("link", { name: "Settings" }));
  await screen.findByRole("heading", { name: "Settings" });
  await user.click(screen.getByRole("link", { name: "Library" }));
  await user.type(await screen.findByRole("textbox"), "New draft");
  act(() => finish());
  expect(screen.getByRole("textbox")).toHaveProperty("value", "New draft");
});

test("changing language while reading a file does not cancel the import or leave the editor locked", async () => {
  const user = userEvent.setup();
  const finish = delayFile("Cache", true);
  render(<App />);
  await user.upload(
    screen.getByLabelText("Markdown file"),
    new File(["Cache"], "cache.md"),
  );
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Language" }),
    "zh-TW",
  );
  act(() => finish());
  expect(await screen.findByDisplayValue("Cache")).toHaveProperty(
    "readOnly",
    false,
  );
  expect(screen.getByRole("button", { name: "開啟 cache.md" })).toBeTruthy();
});

test("a failed Document write leaves the paste in place and retry saves exactly one copy", async () => {
  const user = userEvent.setup();
  const storage = new LocalLibrary(new Database());
  const workspace = createWorkspace(storage);
  vi.spyOn(storage, "create").mockRejectedValueOnce(new Error("quota"));
  render(<App initialWorkspace={workspace} />);
  await user.type(screen.getByRole("textbox"), "Redis");
  await user.click(screen.getByRole("button", { name: "Save note" }));
  await screen.findByRole("alert");
  expect(await storage.list()).toHaveLength(0);
  expect(screen.getByRole("textbox")).toHaveProperty("value", "Redis");
  await user.click(screen.getByRole("button", { name: "Try again" }));
  expect(
    await screen.findByRole("button", { name: "Open Redis" }),
  ).toBeTruthy();
  expect(await storage.list()).toHaveLength(1);
});

test("opening a pasted draft for reading does not silently add a Document Version", async () => {
  const storage = new LocalLibrary(new Database());
  const user = userEvent.setup();
  render(<App initialWorkspace={createWorkspace(storage)} />);
  await user.type(screen.getByRole("textbox"), "Preview");
  await user.click(screen.getByRole("link", { name: "Open document" }));
  await screen.findByRole("heading", { name: "Document" });
  expect(await storage.list()).toEqual([]);
});

test("rename, sort and reopen a favorite without replacing an unsaved draft on cancellation", async () => {
  const storage = new LocalLibrary(new Database());
  const workspace = createWorkspace(storage);
  await storage.create({ name: "Zulu", source: "Kafka" });
  await storage.create({ name: "Alpha", source: "Redis" });
  await workspace.load();
  const user = userEvent.setup();
  render(<App initialWorkspace={workspace} />);
  await user.click(screen.getByRole("button", { name: "Rename Zulu" }));
  const field = screen.getByLabelText("Document name");
  await user.clear(field);
  await user.type(field, "Cache{Enter}");
  await user.click(
    await screen.findByRole("button", { name: "Favorite Cache" }),
  );
  await screen.findByRole("button", { name: "Unfavorite Cache" });
  await user.selectOptions(screen.getByLabelText("Sort documents"), "byName");
  expect(screen.getAllByRole("listitem")[0]?.textContent).toContain("Alpha");
  await user.click(screen.getByRole("button", { name: "Favorites" }));
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  await user.type(screen.getByRole("searchbox"), "NONE");
  expect(screen.getByText("No matching documents.")).toBeTruthy();
  await user.clear(screen.getByRole("searchbox"));
  await user.type(screen.getByRole("textbox"), "Draft");
  vi.spyOn(window, "confirm")
    .mockReturnValueOnce(false)
    .mockReturnValueOnce(true);
  await user.click(screen.getByRole("button", { name: "Open Cache" }));
  expect(screen.getByRole("textbox")).toHaveProperty("value", "Draft");
  await user.click(screen.getByRole("button", { name: "Open Cache" }));
  expect(await screen.findByDisplayValue("Kafka")).toBeTruthy();
});

test("same-name copies with equal lengths offer distinct names for opening, renaming and favoriting", async () => {
  const storage = new LocalLibrary(new Database());
  const workspace = createWorkspace(storage);
  await storage.create({ name: "sample.md", source: "Redis" });
  await storage.create({ name: "sample.md", source: "Kafka" });
  await workspace.load();
  render(<App initialWorkspace={workspace} />);
  for (const command of ["Open", "Rename", "Favorite"]) {
    for (const answer of ["Redis", "Kafka"])
      expect(
        screen.getByRole("button", {
          name: new RegExp(command + " sample.md.*" + answer),
        }),
      ).toBeTruthy();
  }
});

test("Document draw preferences override global defaults after reopening and survive a complete backup", async () => {
  const storage = new LocalLibrary(new Database());
  const first = await storage.create({
    name: "One",
    source: "One cache. One root.",
  });
  const second = await storage.create({
    name: "Two",
    source: "Two cache. Two root.",
  });
  const workspace = createWorkspace(storage);
  await workspace.load();
  const user = userEvent.setup();
  const app = render(<App initialWorkspace={workspace} />);
  const button = (name: string) => screen.getByRole("button", { name });
  const amount = () =>
    screen.getByRole("combobox", { name: "Question amount" });
  const mode = () => screen.getByRole("combobox", { name: "Practice mode" });
  await user.selectOptions(amount(), "count");
  await user.click(button("Open One"));
  await screen.findByDisplayValue(first.version.source);
  expect(amount()).toHaveProperty("value", "count");
  await user.selectOptions(amount(), "all");
  await user.click(button("Open Two"));
  await screen.findByDisplayValue(second.version.source);
  expect(amount()).toHaveProperty("value", "count");
  await user.selectOptions(mode(), "custom");
  await user.click(screen.getByRole("radio", { name: "Sentence" }));
  await user.selectOptions(amount(), "percent");
  const backup = await workspace.exportBackup();
  app.unmount();
  const copy = new LocalLibrary(new Database("restored"));
  await (await copy.previewBackup(backup)).replace();
  const reopened = createWorkspace(copy);
  await reopened.load();
  render(<App initialWorkspace={reopened} />);
  expect(amount()).toHaveProperty("value", "count");
  await user.click(button("Open Two"));
  await screen.findByDisplayValue(second.version.source);
  expect(mode()).toHaveProperty("value", "custom");
  expect(screen.getByRole("radio", { name: "Sentence" })).toHaveProperty(
    "checked",
    true,
  );
  expect(amount()).toHaveProperty("value", "percent");
  await user.click(button("Open One"));
  await screen.findByDisplayValue(first.version.source);
  expect(mode()).toHaveProperty("value", "random");
  expect(amount()).toHaveProperty("value", "all");
  expect(screen.getByRole("radio", { name: "Word" })).toHaveProperty(
    "checked",
    true,
  );
});

test("an invalid amount stays with its editor and does not block a different document", async () => {
  const storage = new LocalLibrary(new Database());
  const workspace = createWorkspace(storage);
  await storage.create({ name: "Other", source: "Other" });
  await workspace.load();
  const user = userEvent.setup();
  render(<App initialWorkspace={workspace} />);
  await user.clear(screen.getByLabelText("Percentage"));
  await user.click(screen.getByRole("button", { name: "Open Other" }));
  await screen.findByDisplayValue("Other");
  expect(screen.getByRole("button", { name: "Start practice" })).toHaveProperty(
    "disabled",
    false,
  );
  expect(screen.getByLabelText("Percentage")).toHaveProperty("value", "20");
});

test("a quick reversal while a Document preference write is pending persists the latest mode", async () => {
  const storage = new LocalLibrary(new Database());
  const item = await storage.create({ name: "Test", source: "Redis" });
  const workspace = createWorkspace(storage);
  await workspace.load();
  await workspace.open(item.id);
  let signal!: () => void;
  const entered = new Promise<void>((resolve) => {
    signal = resolve;
  });
  let allow!: () => void;
  const resume = new Promise<void>((resolve) => {
    allow = resolve;
  });
  const save = storage.savePreferences.bind(storage);
  vi.spyOn(storage, "savePreferences").mockImplementationOnce(
    async (...args) => {
      signal();
      await resume;
      return save(...args);
    },
  );
  usePreferences.getState().setMode("custom");
  const first = workspace.savePreferences();
  await entered;
  usePreferences.getState().setMode("random");
  const second = workspace.savePreferences();
  allow();
  await Promise.all([first, second]);
  await workspace.open(item.id);
  expect(usePreferences.getState().mode).toBe("random");
});

test("pasting an exact copy previews its stored settings, then persists current edits over them", async () => {
  const storage = new LocalLibrary(new Database());
  const workspace = createWorkspace(storage);
  const source = "# Copy\n\nRedis Kafka";
  await storage.create(
    { name: "Copy", source },
    {
      ...drawValues(usePreferences.getInitialState()),
      mode: "custom",
      amount: { kind: "all" },
    },
  );
  await workspace.load();
  const user = userEvent.setup();
  render(<App initialWorkspace={workspace} />);
  await user.click(screen.getByRole("textbox"));
  await user.paste(source);
  const button = (name: string) => screen.getByRole("button", { name });
  await user.click(button("Preview count"));
  expect(
    (await screen.findByRole("region", { name: "Draw preview" })).textContent,
  ).toContain("2 selected");
  expect(
    screen.getByRole("combobox", { name: "Practice mode" }),
  ).toHaveProperty("value", "custom");
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Question amount" }),
    "count",
  );
  await user.click(button("Save note"));
  await screen.findByText("Saved");
  await workspace.exportBackup();
  const entries = await storage.list();
  expect(entries).toHaveLength(1);
  expect(entries[0]?.draw).toMatchObject({
    mode: "custom",
    amount: { kind: "count", value: 10 },
  });
  await user.clear(screen.getByRole("textbox"));
  await user.click(button("Open Copy"));
  await screen.findByText("Saved");
  await user.click(screen.getByRole("textbox"));
  await user.keyboard("{Control>}a{/Control}");
  await user.paste(" ");
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Theme" }),
    "dark",
  );
  await workspace.exportBackup();
  expect((await storage.loadPreferences())?.mode).toBe("random");
});

test("reimport suggests updating the matching name, supports a chosen target, and protects both drafts and other copies", async () => {
  const db = new Database();
  const library = new LocalLibrary(db);
  const one = await library.create({ name: "README.md", source: "Redis" });
  const two = await library.create({ name: "Design.md", source: "Kafka" });
  const workspace = createWorkspace(library);
  await workspace.load();
  render(<App initialWorkspace={workspace} />);
  const user = userEvent.setup();
  const upload = (name: string, source: string) =>
    user.upload(
      screen.getByLabelText("Markdown file"),
      new File([source], name),
    );
  await upload("README.md", "New");
  const target = await screen.findByLabelText("Import as");
  expect(target).toHaveProperty("value", one.id);
  await user.selectOptions(target, two.id);
  await user.click(screen.getByRole("button", { name: "Preview changes" }));
  await user.click(
    await screen.findByRole("button", { name: "Update document" }),
  );
  await screen.findByDisplayValue("New");
  expect((await library.readDocument(two.id)).version).toMatchObject({
    revision: 2,
    source: "New",
  });
  expect(await library.readDocument(one.id)).toEqual(one);
  await upload("Renamed.md", "Redis");
  expect(await screen.findByText(/another name/)).toBeTruthy();
  await user.selectOptions(screen.getByLabelText("Import as"), one.id);
  await user.click(screen.getByRole("button", { name: "Preview changes" }));
  await user.click(
    await screen.findByRole("button", { name: "Update document" }),
  );
  await screen.findByRole("button", { name: "Open Renamed.md" });
  expect(await library.readDocument(one.id)).toEqual(one);
  await upload("Other.md", "Delta");
  expect(await screen.findByLabelText("Import as")).toHaveProperty("value", "");
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(await db.versions.count()).toBe(3);
  expect(await library.list()).toHaveLength(2);
  expect(screen.getByLabelText("Markdown note")).toHaveProperty(
    "value",
    "Redis",
  );
});

test("a rejected draft flush after navigation exposes recovery without returning to the editor", async () => {
  const library = new LocalLibrary(new Database());
  const doc = await library.create({ name: "Cache", source: "Redis" });
  const workspace = createWorkspace(library);
  await workspace.load();
  history.replaceState(null, "", "/#/document/" + doc.id);
  render(<App initialWorkspace={workspace} />);
  const user = userEvent.setup();
  await user.click(
    await screen.findByRole("button", { name: "Edit Markdown" }),
  );
  const field = screen.getByLabelText("Document source");
  await user.type(field, " copy");
  vi.spyOn(library, "writeDraft").mockRejectedValueOnce(new Error("quota"));
  await user.click(screen.getByRole("link", { name: "Settings" }));
  await screen.findByRole("heading", { name: "Settings" });
  expect((await screen.findByRole("alert")).textContent).toContain("Cache");
  expect(screen.getByRole("button", { name: "Export draft" })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Try again" }));
  expect(await library.readDraft(doc.id)).toBe("Redis copy");
});

test("a UTF-16 file identified by its BOM opens and local edits preserve untouched line endings", async () => {
  const library = new LocalLibrary(new Database());
  const workspace = createWorkspace(library);
  render(<App initialWorkspace={workspace} />);
  const user = userEvent.setup();
  const source = "# 文件\r\nB\nC\rD";
  const bytes = new Uint16Array([
    0xfeff,
    ...Array.from(source, (c) => c.charCodeAt(0)),
  ]);
  await user.upload(
    screen.getByLabelText("Markdown file"),
    new File([bytes.buffer], "note.md"),
  );
  await user.click(await screen.findByRole("link", { name: "Open document" }));
  await user.click(
    await screen.findByRole("button", { name: "Edit Markdown" }),
  );
  const field = screen.getByLabelText("Document source");
  await user.type(field, "!");
  await user.click(screen.getByRole("button", { name: "Preview changes" }));
  await user.click(await screen.findByRole("button", { name: "Save changes" }));
  await screen.findByText("Revision 2");
  expect(workspace.state.getState().note).toBe(source + "!");
});

test("preview reports distinct changes before committing, archives a studied Word and matches an exact return after backup", async () => {
  const library = new LocalLibrary(new Database());
  const first = await library.create({
    name: "Study",
    source: "# Old\n\nProducer Kafka Redis",
  });
  const session = beginPractice(
    startPractice(first, 1, { amount: { kind: "all" } })!,
  );
  session.reveal(session.items.find((item) => item.answer === "Kafka")!);
  await library.writePractice({ kind: "complete", report: session.finish()! });
  const workspace = createWorkspace(library);
  await workspace.load();
  history.replaceState(null, "", "/#/document/" + first.id);
  const view = render(<App initialWorkspace={workspace} />);
  const user = userEvent.setup();
  const press = async (name: string) =>
    user.click(await screen.findByRole("button", { name }));
  await press("Edit Markdown");
  const editor = screen.getByLabelText("Document source");
  await user.clear(editor);
  await user.paste("# New\n\n**Producer** Queue redis");
  await press("Preview changes");
  const preview = await screen.findByRole("region", {
    name: "Revision preview",
  });
  for (const count of ["Retained 1", "Added 1", "Removed 2", "Uncertain 1"])
    expect(preview.textContent).toContain(count);
  expect(await library.readDocument(first.id)).toEqual(first);
  await press("Save changes");
  await screen.findByText("Revision 2");
  await waitFor(() =>
    expect(screen.getByText("Kafka").closest("li")?.textContent).toContain(
      "Archived",
    ),
  );
  view.unmount();
  const copy = new LocalLibrary(new Database("copy"));
  await (await copy.previewBackup(await workspace.exportBackup())).replace();
  const restored = createWorkspace(copy);
  await restored.load();
  render(<App initialWorkspace={restored} />);
  await waitFor(() =>
    expect(screen.getByText("Kafka").closest("li")?.textContent).toContain(
      "Archived",
    ),
  );
  await press("Edit Markdown");
  const field = screen.getByLabelText("Document source");
  await user.clear(field);
  await user.paste("Kafka");
  await press("Preview changes");
  expect(
    (await screen.findByRole("region", { name: "Revision preview" }))
      .textContent,
  ).toContain("Retained 1");
  await press("Save changes");
  await screen.findByText("Revision 3");
  expect(await screen.findByText("Forgetting count 1")).toBeTruthy();
  await waitFor(() =>
    expect(
      screen.getByText("Kafka", { selector: "strong" }).closest("li")
        ?.textContent,
    ).not.toContain("Archived"),
  );
});

test("a failed revision rule identifies the expression and can be disabled for a new preview", async () => {
  const library = new LocalLibrary(new Database());
  const doc = await library.create(
    { name: "Study", source: "Producer" },
    {
      ...drawValues(usePreferences.getInitialState()),
      rules: [{ kind: "include", pattern: "(", enabled: true, flags: "" }],
    },
  );
  const workspace = createWorkspace(library);
  await workspace.load();
  history.replaceState(null, "", "/#/document/" + doc.id);
  render(<App initialWorkspace={workspace} />);
  const user = userEvent.setup();
  const press = async (name: string) =>
    user.click(await screen.findByRole("button", { name }));
  await press("Edit Markdown");
  await user.type(screen.getByLabelText("Document source"), " Kafka");
  await press("Preview changes");
  expect((await screen.findByRole("alert")).textContent).toContain("1");
  await press("Disable rule 1");
  await screen.findByRole("region", { name: "Revision preview" });
  expect(await library.readDocument(doc.id)).toEqual(doc);
});
