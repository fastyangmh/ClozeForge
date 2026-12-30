// @vitest-environment jsdom
import { useLanguage } from "../../app/preferences";
import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  renderHook,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../../app/App";
import { createWorkspace } from "../../app/workspace";
import { Database, LocalLibrary } from "../../infrastructure/database";
import { startPractice } from "../../domain/cloze/practice";
import { beginPractice } from "../practice/session";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  history.replaceState(null, "", "/");
});

test("confirm the impact before trash, restore a Document with a paused Practice Session or cancel permanent deletion", async () => {
  const library = new LocalLibrary(new Database());
  const doc = await library.create({ name: "Cache", source: "Redis" });
  const session = beginPractice(startPractice(doc, 1)!);
  session.pause();
  await library.writePractice({ kind: "save", ...session.snapshot()! });
  const workspace = createWorkspace(library);
  await workspace.load();
  await workspace.open(doc.id);
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  const view = render(<App initialWorkspace={workspace} />);
  const user = userEvent.setup();
  const press = async (name: string) => {
    // The list can refresh before the related practice history finishes loading.
    const button = () => screen.getByRole("button", { name });
    await waitFor(() => expect(button()).toHaveProperty("disabled", false));
    await user.click(button());
  };
  await press("Move to trash Cache");
  await screen.findByText("Trash (1)");
  expect(confirm.mock.calls[0]?.[0]).toMatch(
    /Documents 1.*Versions 1.*Completed 0.*Unfinished 1.*Editor drafts 0.*Cache/s,
  );
  expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();
  expect(screen.getByLabelText("Markdown note")).toHaveProperty("value", "");
  await user.click(screen.getByText("Trash (1)"));
  await press("Restore Cache");
  await screen.findByRole("button", { name: "Resume" });
  expect(workspace.practice.current.getState()?.id).toBe(session.id);
  await press("Move to trash Cache");
  await user.click(await screen.findByText("Trash (1)"));
  confirm.mockReturnValue(false);
  await press("Delete permanently Cache");
  await waitFor(() => expect(confirm).toHaveBeenCalledTimes(3));
  expect(await library.listTrash()).toHaveLength(1);
  const copy = new LocalLibrary(new Database("cancelled-delete"));
  await (await copy.previewBackup(await library.exportBackup())).replace();
  expect(await copy.listTrash()).toMatchObject([{ id: doc.id }]);
  await copy.restoreDocument(doc.id);
  expect((await copy.readPractice())?.progress.id).toBe(session.id);
  confirm.mockReturnValue(true);
  await press("Empty trash");
  await waitFor(() => expect(screen.queryByText("Trash (1)")).toBeNull());
  expect(await library.listTrash()).toHaveLength(0);
  view.unmount();
  history.replaceState(null, "", "/#/document/" + doc.id);
  const next = createWorkspace(library);
  await next.load();
  render(<App initialWorkspace={next} />);
  expect(
    screen.queryByRole("button", { name: "Start Weakness Review" }),
  ).toBeNull();
});

test("empty trash must not confirm a different batch with identical counts", async () => {
  const library = new LocalLibrary(new Database());
  const a = await library.create({ name: "A", source: "Producer" });
  const b = await library.create({ name: "B", source: "Producer" });
  await (await library.previewRemoval({ kind: "trash", id: a.id })).confirm();
  const workspace = createWorkspace(library);
  await workspace.load();
  await library.restoreDocument(a.id);
  await (await library.previewRemoval({ kind: "trash", id: b.id })).confirm();
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  await workspace.remove(
    { kind: "empty" },
    renderHook(useLanguage).result.current,
  );
  expect(confirm).not.toHaveBeenCalled();
  expect(await library.listTrash()).toMatchObject([{ id: b.id }]);
  expect(workspace.state.getState().trash).toMatchObject([{ id: b.id }]);
});

test("restoring an unfinished practice after completing a different Document offers Resume", async () => {
  const library = new LocalLibrary(new Database());
  const a = await library.create({ name: "A", source: "Producer" });
  const b = await library.create({ name: "B", source: "Producer" });
  const workspace = createWorkspace(library);
  await workspace.load();
  const session = workspace.practice.start(startPractice(a, 1)!);
  session.pause();
  await workspace.practice.saved();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  await workspace.remove(
    { kind: "trash", id: a.id },
    renderHook(useLanguage).result.current,
  );
  const another = workspace.practice.start(startPractice(b, 1)!);
  another.finish();
  await workspace.practice.saved();
  await workspace.restoreDocument(a.id);
  expect(workspace.practice.current.getState()?.id).toBe(session.id);
});

test("restored report opens its own paused Retry Round even with a different retry open", async () => {
  const library = new LocalLibrary(new Database());
  const workspace = createWorkspace(library);
  const a = await library.create({ name: "A", source: "Producer" });
  const b = await library.create({ name: "B", source: "Redis" });
  await workspace.load();
  for (const doc of [b, a]) {
    const session = workspace.practice.start(startPractice(doc, 1)!);
    session.reveal(session.items[0]!);
    session.finish();
    await workspace.practice.saved();
  }
  const retry = workspace.practice.startRetry()!;
  retry.check(retry.items[0]!, "Pro");
  retry.pause();
  await workspace.practice.saved();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  await workspace.remove(
    { kind: "trash", id: a.id },
    renderHook(useLanguage).result.current,
  );
  const other = workspace.practice.startRetry()!;
  other.pause();
  await workspace.practice.saved();
  await workspace.restoreDocument(a.id);
  history.replaceState(null, "", "/#/report");
  render(<App initialWorkspace={workspace} />);
  await userEvent.click(screen.getByRole("button", { name: /retry/i }));
  await waitFor(() =>
    expect(workspace.practice.current.getState()?.id).toBe(retry.id),
  );
  expect(
    workspace.practice.current.getState()?.items[0]?.progress.getState().draft,
  ).toBe("Pro");
});
