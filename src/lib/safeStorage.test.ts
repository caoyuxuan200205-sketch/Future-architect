import assert from "node:assert/strict";
import test from "node:test";
import { createSafeStorage } from "./safeStorage.ts";

function backend() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

test("normal storage preserves existing saves across wrapper instances", () => {
  const disk = backend();
  disk.setItem("save", "existing");
  const storage = createSafeStorage(() => disk);
  assert.equal(storage.getItem("save"), "existing");
  assert.equal(storage.setItem("save", "new progress"), true);
  assert.equal(createSafeStorage(() => disk).getItem("save"), "new progress");
  assert.equal(storage.isPersistent(), true);
});

test("throwing storage getter permits temporary saves and reports degraded persistence", async () => {
  const storage = createSafeStorage(() => { throw new DOMException("Denied", "SecurityError"); });
  let notifications = 0;
  storage.subscribe(() => notifications++);
  assert.equal(storage.getItem("save"), null);
  assert.equal(storage.setItem("save", "progress"), false);
  assert.equal(storage.getItem("save"), "progress");
  assert.equal(storage.removeItem("save"), false);
  assert.equal(storage.getItem("save"), null);
  assert.equal(storage.isPersistent(), false);
  await Promise.resolve();
  assert.equal(notifications, 1);
});

test("readable but full storage never replaces temporary progress with a stale disk save", () => {
  const disk = backend();
  disk.setItem("save", "old");
  disk.setItem("other", "keep");
  const storage = createSafeStorage(() => ({
    ...disk,
    setItem: () => { throw new DOMException("Full", "QuotaExceededError"); },
    removeItem: () => { throw new Error("read only"); },
  }));
  assert.equal(storage.setItem("save", "new"), false);
  assert.equal(storage.getItem("save"), "new");
  assert.equal(storage.getItem("other"), "keep");
  storage.removeItem("save");
  assert.equal(storage.getItem("save"), null);
  assert.equal(disk.getItem("save"), "old");
});

test("a read failure after a successful save retains the last known progress", () => {
  const disk = backend();
  let blocked = false;
  const storage = createSafeStorage(() => { if (blocked) throw new Error("blocked"); return disk; });
  storage.setItem("save", "known");
  blocked = true;
  assert.equal(storage.getItem("save"), "known");
  assert.equal(storage.isPersistent(), false);
});
