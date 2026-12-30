// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, test, expect, vi } from "vitest";
import { App } from "../../app/App";
import { createWorkspace } from "../../app/workspace";
import { usePreferences } from "../../app/preferences";
import { Database, LocalLibrary } from "../../infrastructure/database";
import * as files from "../../infrastructure/files";

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, "storage");
  Reflect.deleteProperty(navigator, "serviceWorker");
  vi.restoreAllMocks();
  usePreferences.setState(usePreferences.getInitialState());
  history.replaceState(null, "", "/");
});

async function setup(path = "#/settings") {
  const db = new Database();
  const library = new LocalLibrary(db);
  const workspace = createWorkspace(library);
  await workspace.load();
  history.replaceState(null, "", path);
  render(<App initialWorkspace={workspace} />);
  return { db, library, workspace, user: userEvent.setup() };
}
const button = (name: string) => screen.getByRole("button", { name });

test("storage usage and low quota are visible and the browser can refuse then grant persistence", async () => {
  const persist = vi
    .fn()
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true);
  Object.defineProperty(navigator, "storage", {
    configurable: true,
    value: {
      estimate: async () => ({ usage: 95 * 1000 ** 2, quota: 100 * 1000 ** 2 }),
      persisted: async () => false,
      persist,
    },
  });
  const { user } = await setup();
  await screen.findByText(/95 MB.*100 MB/);
  expect(screen.getByText(/space is low/i)).toBeTruthy();
  expect(screen.getByText(location.origin)).toBeTruthy();
  expect(persist).not.toHaveBeenCalled();
  await user.click(button("Request persistent storage"));
  await screen.findByText(/not granted/);
  await user.click(button("Request persistent storage"));
  await screen.findByText("Persistent");
  expect(
    screen.queryByRole("button", { name: "Request persistent storage" }),
  ).toBeNull();
});

test("a failed or unconfirmed file download cannot reset the 30 day reminder", async () => {
  const { user, library } = await setup();
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  const download = vi
    .spyOn(files, "downloadJson")
    .mockImplementation(() => {})
    .mockImplementationOnce(() => {
      throw new Error("unavailable");
    });
  await user.click(button("Download backup"));
  await screen.findByRole("alert");
  expect((await library.backupSchedule()).lastExport).toBeNull();
  expect(screen.queryByText("I saved the file")).toBeNull();
  await user.click(button("Download backup"));
  await screen.findByText("I saved the file");
  expect((await library.backupSchedule()).lastExport).toBeNull();
  await user.click(button("I saved the file"));
  await waitFor(async () =>
    expect((await library.backupSchedule()).lastExport).toEqual(
      expect.any(Number),
    ),
  );
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(download).toHaveBeenCalledTimes(2);
  const control = screen.getByRole("checkbox", { name: /every 30 days/ });
  expect(control).toHaveProperty("checked", true);
  await user.click(control);
  await waitFor(async () =>
    expect((await library.backupSchedule()).enabled).toBe(false),
  );
});

test("show a backup link before activating a waiting application upgrade independently of periodic reminders", async () => {
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      getRegistration: async () =>
        Object.assign(new EventTarget(), { waiting: {} }),
    },
  });
  const { user } = await setup("#/library");
  await user.click(
    await screen.findByRole("link", { name: "Back up before updating" }),
  );
  await screen.findByRole("button", { name: "Download backup" });
});

test("an unsaved paste can be rescued offline even after the storage write fails", async () => {
  const { library, user } = await setup("#/library");
  vi.spyOn(library, "create").mockRejectedValueOnce(
    new DOMException("quota", "QuotaExceededError"),
  );
  const rescue = vi.spyOn(files, "downloadJson").mockImplementation(() => {});
  vi.spyOn(window, "confirm").mockReturnValue(true);
  await user.type(screen.getByRole("textbox"), "Unwritten");
  await user.click(button("Save note"));
  await screen.findByRole("alert");
  await user.click(button("Export unsaved changes"));
  expect(JSON.parse(rescue.mock.calls[0]![0])).toMatchObject({
    draft: "Unwritten",
  });
  expect((await library.backupSchedule()).lastExport).toBeNull();
  await user.click(button("Try again"));
  await screen.findByRole("button", { name: "Open Unwritten" });
});
