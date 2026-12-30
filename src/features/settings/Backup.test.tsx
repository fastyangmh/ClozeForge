// @vitest-environment jsdom
import { render, screen, cleanup, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, test, expect, vi } from "vitest";
import { App } from "../../app/App";
import { createWorkspace } from "../../app/workspace";
import { usePreferences } from "../../app/preferences";
import { Database, LocalLibrary } from "../../infrastructure/database";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  usePreferences.setState(usePreferences.getInitialState());
  history.replaceState(null, "", "/");
});

test("Settings previews an incoming library and offers a current backup before explicit Replace, allowing cancellation", async () => {
  const user = userEvent.setup();
  const storage = new LocalLibrary(new Database("local"));
  const workspace = createWorkspace(storage);
  const imported = new LocalLibrary(new Database("imported"));
  await imported.create({ name: "New", source: "New text" });
  await imported.create({ name: "Second", source: "Other" });
  await storage.create({ name: "Keep", source: "Local text" });
  await workspace.load();
  history.replaceState(null, "", "#/settings");
  render(<App initialWorkspace={workspace} />);
  expect(screen.getByText(/plaintext/i)).toBeTruthy();
  const upload = screen.getByLabelText("JSON backup");
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  await user.upload(
    upload,
    new File([await imported.exportBackup()], "example.json", {
      type: "application/json",
    }),
  );
  const preview = await screen.findByRole("region", {
    name: "Restore preview",
  });
  expect(within(preview).getAllByText("2")[0]).toBeTruthy();
  expect(
    within(preview).getByRole("button", { name: "Download current backup" }),
  ).toBeTruthy();
  const replace = within(preview).getByRole("button", {
    name: "Replace library",
  });
  await user.click(replace);
  expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/replace/i));
  expect((await storage.list()).map((d) => d.name)).toEqual(["Keep"]);
  confirm.mockReturnValue(true);
  await user.click(replace);
  await screen.findByText("Backup restored.");
  expect(await storage.list()).toEqual(await imported.list());
  await user.click(screen.getByRole("link", { name: "Library" }));
  expect(await screen.findByRole("button", { name: "Open New" })).toBeTruthy();
});
