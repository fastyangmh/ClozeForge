import { test, expect } from "vitest";
import { Database, LocalLibrary } from "./database";
import { startPractice } from "../domain/cloze/practice";
import { beginPractice, restorePractice } from "../features/practice/session";

test("one writer per Practice Session blocks stale progress, discard and settlement without locking other sessions", async () => {
  const db = new Database(),
    first = new LocalLibrary(db),
    other = new LocalLibrary(db);
  const doc = await first.create({ name: "Cache", source: "Redis" });
  const session = beginPractice(startPractice(doc, 1)!);
  const independent = beginPractice(startPractice(doc, 2)!);
  const stale = { kind: "save" as const, ...session.snapshot()! };
  await first.writePractice(stale);
  expect(await other.readPractice()).toEqual({
    plan: stale.plan,
    progress: stale.progress,
  });
  await expect(other.writePractice(stale)).rejects.toThrow();
  await other.writePractice({ kind: "save", ...independent.snapshot()! });
  session.check(session.items[0]!, "Re");
  await first.writePractice({ kind: "save", ...session.snapshot()! });
  const access = await other.openPractice(session.id);
  expect(access?.writable).toBe(false);
  session.check(session.items[0]!, "Red");
  await first.writePractice({ kind: "save", ...session.snapshot()! });
  const takeover = await other.openPractice(session.id, true);
  expect(takeover?.writable).toBe(true);
  expect(takeover?.saved.progress.items[0]?.progress.draft).toBe("Red");
  await expect(first.writePractice(stale)).rejects.toThrow();
  await expect(
    first.writePractice({ kind: "discard", id: session.id }),
  ).rejects.toThrow();
  session.reveal(session.items[0]!);
  const old = { kind: "complete" as const, report: session.finish()! };
  await expect(first.writePractice(old)).rejects.toThrow();
  const resumed = restorePractice(takeover!.saved);
  resumed.resume();
  resumed.check(resumed.items[0]!, "Redis");
  await other.writePractice({ kind: "complete", report: resumed.finish()! });
  await first.writePractice(old);
  expect((await first.readHistory()).latest?.results[0]?.outcome).toBe(
    "recalled",
  );
  expect((await first.readHistory()).records).toHaveLength(1);
  expect((await first.readPractice())?.progress.id).toBe(independent.id);
});

test("a reader can take over from the last saved draft, and the old page can still practice a different session", async () => {
  const db = new Database(),
    a = new LocalLibrary(db),
    b = new LocalLibrary(db);
  const { createWorkspace } = await import("../app/workspace");
  const doc = await a.create({ name: "Cache", source: "Redis" });
  const first = createWorkspace(a),
    other = createWorkspace(b);
  await first.load();
  const session = first.practice.start(startPractice(doc, 2)!);
  session.check(session.items[0]!, "R");
  session.pause();
  await first.practice.saved();
  await other.load();
  expect(other.practice.current.getState()).toBeNull();
  expect(other.practice.locked.getState()?.id).toBe(session.id);
  await other.practice.takeOver();
  const next = other.practice.current.getState()!;
  expect(next.items[0]!.progress.getState().draft).toBe("R");
  next.resume();
  next.check(next.items[0]!, "Red");
  next.pause();
  await other.practice.saved();
  session.resume();
  await first.practice.saved();
  expect((await a.readPractice())?.progress.items[0]?.progress.draft).toBe(
    "Red",
  );
  const parallel = first.practice.start(startPractice(doc, 3)!);
  await first.practice.saved();
  expect(await db.progress.count()).toBe(2);
  expect((await b.readPractice(parallel.id))?.progress.id).toBe(parallel.id);
});

test("discard fences old progress while explicit retries can start over without inheriting a draft", async () => {
  const db = new Database(),
    a = new LocalLibrary(db),
    b = new LocalLibrary(db);
  const doc = await a.create({ name: "A", source: "Redis" });
  const session = beginPractice(startPractice(doc, 2)!);
  session.reveal(session.items[0]!);
  await a.writePractice({ kind: "complete", report: session.finish()! });
  const { beginRetry } = await import("../features/practice/session");
  const round = beginRetry(session.history)!;
  round.check(round.items[0]!, "Red");
  const old = { kind: "save" as const, ...round.snapshot()! };
  await a.writePractice(old);
  await b.openPractice(round.id, true);
  await b.writePractice({ kind: "discard", id: round.id });
  await expect(a.writePractice(old)).rejects.toThrow();
  expect(await a.readPractice()).toBeNull();
  await b.openRetry(round.id, 0);
  const fresh = beginRetry(session.history)!;
  await b.writePractice({ kind: "save", ...fresh.snapshot()! });
  expect((await b.readPractice())?.progress.items[0]?.progress.draft).toBe("");
});
