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
  const preview = await workspace.previewRevision(
    first.id,
    "Kafka",
    new AbortController().signal,
  );
  await editor.save(preview);
  expect(editor.state.getState().status).toBe("saveFailed");
  expect(await library.readDraft(first.id)).toBe("Kafka");
  expect(workspace.state.getState().note).toBe("Redis");
  await editor.retry();
  expect(workspace.state.getState().note).toBe("Kafka");
  expect(first.version.source).toBe("Redis");
  expect(await library.readDraft(first.id)).toBeUndefined();
  expect(await db.versions.count()).toBe(2);
});

test("a pagehide flush queues the final edit synchronously even while an earlier write is pending", async () => {
  const library = new LocalLibrary(new Database());
  const doc = await library.create({ name: "Cache", source: "Redis" });
  const workspace = createWorkspace(library);
  const editor = await workspace.editors.open(doc.id);
  const spy = vi.spyOn(library, "writeDraft");
  editor.change("a");
  const first = editor.flush();
  editor.change("b");
  const last = editor.flush();
  const started = spy.mock.calls.length;
  await Promise.all([first, last]);
  expect(started).toBe(2);
  expect(await library.readDraft(doc.id)).toBe("b");
});

test("a retry after refreshing the list failed does not duplicate a confirmed import", async () => {
  const library = new LocalLibrary(new Database());
  await library.create({ name: "Cache", source: "Redis" });
  const workspace = createWorkspace(library);
  await workspace.load();
  await workspace.inspectImport(
    { name: "Other.md", source: "Kafka" },
    new AbortController().signal,
  );
  vi.spyOn(library, "list").mockRejectedValueOnce(new Error("refresh"));
  await workspace.confirmImport();
  expect(workspace.state.getState().failed).toBe(true);
  await workspace.retry();
  expect(await library.list()).toHaveLength(2);
  expect(workspace.state.getState().note).toBe("Kafka");
});

test("a draft conflict blocks only its own import target", async () => {
  const library = new LocalLibrary(new Database());
  const one = await library.create({ name: "A.md", source: "Redis" });
  const two = await library.create({ name: "B.md", source: "Kafka" });
  const workspace = createWorkspace(library);
  await workspace.load();
  const editor = await workspace.editors.open(one.id);
  await library.revise(one.version, undefined, "Other tab");
  editor.change("local changes");
  await editor.flush();
  await workspace.inspectImport(
    { name: "B.md", source: "Updated" },
    new AbortController().signal,
  );
  await workspace.confirmImport(
    workspace.state.getState().entries.find((d) => d.id === two.id),
    await workspace.previewRevision(
      two.id,
      "Updated",
      new AbortController().signal,
    ),
  );
  expect((await library.readDocument(two.id)).version.source).toBe("Updated");
  expect(editor.state.getState()).toMatchObject({
    status: "failed",
    source: "local changes",
  });
});
