// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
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

test("confirm the impact before trash, restore a paused document or cancel permanent deletion", async () => {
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
  const press = async (name: string) =>
    user.click(await screen.findByRole("button", { name }));
  await press("Move to trash Cache");
  await screen.findByText("Trash (1)");
  expect(confirm.mock.calls[0]?.[0]).toMatch(
    /Cache.*Documents 1.*Versions 1.*Completed 0.*Unfinished 1.*Editor drafts 0/s,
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
