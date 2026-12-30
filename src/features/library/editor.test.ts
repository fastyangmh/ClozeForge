import { expect, test, vi } from "vitest";
import { Database, LocalLibrary } from "../../infrastructure/database";
import { createWorkspace } from "../../app/workspace";

test("typing resets the one second draft timer, navigation flushes early and a failed write remains exportable", async () => {
  const db = new Database();
  const library = new LocalLibrary(db);
  const first = await library.create({ name: "Cache", source: "Redis" });
  const workspace = createWorkspace(library);
  const editor = await workspace.editors.open(first.id);
  const save = vi.spyOn(library, "writeDraft");
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    editor.change("a");
    vi.advanceTimersByTime(950);
    editor.change("b");
    vi.advanceTimersByTime(999);
    expect(save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(save).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
  await editor.flush();
  expect(await library.readDraft(first.id)).toBe("b");
  editor.change("c");
  await editor.flush();
  expect(await library.readDraft(first.id)).toBe("c");
  save.mockRejectedValueOnce(new Error("quota"));
  editor.change("d");
  await editor.flush();
  expect(editor.state.getState()).toMatchObject({
    status: "failed",
    source: "d",
  });
  await expect(workspace.exportBackup()).rejects.toThrow();
  const reopened = await workspace.editors.open(first.id);
  expect(reopened.state.getState().source).toBe("d");
  await reopened.flush();
  expect(await library.readDraft(first.id)).toBe("d");
  expect(await db.versions.count()).toBe(1);
});

test("an explicit save can recover after a failed transaction and keeps the previous version", async () => {
  const db = new Database();
  const library = new LocalLibrary(db);
  const first = await library.create({ name: "Cache", source: "Redis" });
  const workspace = createWorkspace(library);
  await workspace.open(first.id);
  const editor = await workspace.editors.open(first.id);
  editor.change("Kafka");
  vi.spyOn(library, "revise").mockRejectedValueOnce(new Error("quota"));
  await editor.save();
  expect(editor.state.getState().status).toBe("saveFailed");
  expect(await library.readDraft(first.id)).toBe("Kafka");
  expect(workspace.state.getState().note).toBe("Redis");
  await editor.save();
  expect(workspace.state.getState().note).toBe("Kafka");
  expect(first.version.source).toBe("Redis");
  expect(await library.readDraft(first.id)).toBeUndefined();
  expect(await db.versions.count()).toBe(2);
});
