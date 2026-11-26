type StorageBackend = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Keep this session playable when a WebView blocks storage or its quota is full. */
export function createSafeStorage(getBackend: () => StorageBackend) {
  const memory = new Map<string, string | null>();
  const pending = new Set<string>();
  const listeners = new Set<() => void>();
  let persistent = true;

  function markUnavailable() {
    if (!persistent) return;
    persistent = false;
    // A read may happen during React rendering. Notify after that render completes.
    Promise.resolve().then(() => listeners.forEach((listener) => listener()));
  }

  return {
    getItem(key: string): string | null {
      if (pending.has(key)) return memory.get(key) ?? null;
      try {
        const value = getBackend().getItem(key);
        memory.set(key, value);
        return value;
      } catch {
        markUnavailable();
        return memory.get(key) ?? null;
      }
    },
    setItem(key: string, value: string): boolean {
      memory.set(key, value);
      try {
        getBackend().setItem(key, value);
        pending.delete(key);
        return true;
      } catch {
        pending.add(key);
        markUnavailable();
        return false;
      }
    },
    removeItem(key: string): boolean {
      memory.set(key, null);
      try {
        getBackend().removeItem(key);
        pending.delete(key);
        return true;
      } catch {
        pending.add(key);
        markUnavailable();
        return false;
      }
    },
    isPersistent: () => persistent,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

// Accessing the property itself can throw; it must stay inside the guarded call.
export const safeStorage = createSafeStorage(() => window.localStorage);
