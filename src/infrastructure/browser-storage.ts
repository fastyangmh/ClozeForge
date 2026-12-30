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

// A waiting build is the last opportunity to export with the current app.
function watchUpdate(next: (waiting: boolean) => void) {
  let active = true;
  let stop: (() => void) | undefined;
  async function connect() {
    try {
      const service = navigator.serviceWorker;
      if (!service) return;
      const registration =
        (await service.getRegistration()) ?? (await service.ready);
      if (!active || !registration) return;
      let installing: ServiceWorker | null = null;
      function inspect() {
        next(Boolean(registration.waiting));
        installing?.removeEventListener("statechange", inspect);
        installing = registration.installing;
        installing?.addEventListener("statechange", inspect);
      }
      inspect();
      registration.addEventListener("updatefound", inspect);
      stop = () => {
        registration.removeEventListener("updatefound", inspect);
        installing?.removeEventListener("statechange", inspect);
      };
    } catch {
      // Offline installation may be disabled for this origin or profile.
    }
  }
  void connect();
  return () => {
    active = false;
    stop?.();
  };
}

export const browserStorage = {
  watchEstimate,
  watchUpdate,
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
