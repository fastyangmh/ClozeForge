import { watchOffline, watchInstall, applyUpdate } from "./offline";
function manager() {
  try {
    return navigator.storage;
  } catch {
    return undefined;
  }
}

function watchEstimate(next: (value: StorageEstimate | undefined) => void) {
  let active = true;
  async function refresh() {
    try {
      const estimate = await manager()?.estimate?.();
      if (active) next(estimate);
    } catch {
      if (active) next(undefined);
    }
  }
  void refresh();
  window.addEventListener("focus", refresh);
  return () => {
    active = false;
    window.removeEventListener("focus", refresh);
  };
}

export const browserStorage = {
  watchOffline,
  watchInstall,
  applyUpdate,
  watchEstimate,
  canRequest: () => typeof manager()?.persist === "function",
  async persisted() {
    try {
      return await manager()?.persisted?.();
    } catch {
      return undefined;
    }
  },
  async persist() {
    return (await manager()?.persist?.()) ?? false;
  },
};
