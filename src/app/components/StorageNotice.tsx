import { useSyncExternalStore } from "react";
import { safeStorage } from "../../lib/safeStorage";

export function StorageNotice() {
  const persistent = useSyncExternalStore(safeStorage.subscribe, safeStorage.isPersistent);
  if (persistent) return null;
  return (
    <div role="status" className="sticky top-0 z-[100] bg-amber-100 px-4 py-2 text-center text-xs text-amber-950">
      当前环境无法可靠保存进度。你仍可继续游玩，但刷新或退出后，本次未保存的进度可能丢失。
    </div>
  );
}
