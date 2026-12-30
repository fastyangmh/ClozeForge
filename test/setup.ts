import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach } from "vitest";
import { Dexie } from "dexie";

// Each rendered app starts with a fresh browser profile.
beforeEach(() => {
  Dexie.dependencies.indexedDB = new IDBFactory();
});
