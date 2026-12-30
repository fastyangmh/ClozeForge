import type { OfflineAction, OfflineResponse } from "./offline-protocol";
export interface Offline {
  status: "preparing" | "ready" | "unavailable" | "reload";
  waiting: ServiceWorker | null;
}

function ask(worker: ServiceWorker, action: OfflineAction) {
  return new Promise<OfflineResponse>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    function finish(answer: OfflineResponse) {
      clearTimeout(timer);
      port1.close();
      resolve(answer);
    }
    const timer = setTimeout(() => finish("failed"), 15000);
    port1.onmessage = ({ data }: MessageEvent<unknown>) =>
      finish(
        data === "ready" || data === "tabs" || data === "activating"
          ? data
          : "failed",
      );
    try {
      worker.postMessage(action, [port2]);
    } catch {
      finish("failed");
    }
  });
}

export function watchOffline(next: (snapshot: Offline) => void) {
  const controller = new AbortController();
  const { signal } = controller;
  let status: Offline["status"] = "preparing";
  let waiting: ServiceWorker | null = null;
  function publish(value: Offline["status"]) {
    status = value;
    if (!signal.aborted) next({ status, waiting });
  }
  async function connect() {
    try {
      const service = navigator.serviceWorker;
      if (!service || window.isSecureContext === false)
        return publish("unavailable");
      const result = import.meta.env.PROD
        ? await service.register("./sw.js", {
            scope: "./",
            updateViaCache: "none",
          })
        : await service.getRegistration();
      if (signal.aborted || !result) return publish("unavailable");
      const registration = result;
      let installing: ServiceWorker | null = null;
      function inspect() {
        waiting = registration.waiting;
        if (!registration.active && !registration.installing && !waiting)
          publish("unavailable");
        else publish(status);
        if (installing === registration.installing) return;
        installing = registration.installing;
        installing?.addEventListener("statechange", inspect, { signal });
      }
      registration.addEventListener("updatefound", inspect, { signal });
      inspect();
      async function check() {
        const worker = service.controller;
        if (!worker || worker !== registration.active) {
          if (registration.active?.state === "activated") publish("reload");
          return;
        }
        const answer = await ask(worker, "check");
        if (worker === service.controller)
          publish(answer === "ready" ? "ready" : "unavailable");
      }
      if (import.meta.env.PROD) {
        service.addEventListener("controllerchange", check, { signal });
        window.addEventListener("online", check, { signal });
        window.addEventListener("focus", check, { signal });
        await check();
      } else publish("unavailable");
    } catch {
      publish("unavailable");
    }
  }
  void connect();
  return () => controller.abort();
}

// Reload only the tab that requested the update and only once it has control.
export function applyUpdate(worker: ServiceWorker) {
  const service = navigator.serviceWorker;
  return new Promise<"failed" | "tabs">((resolve) => {
    function finish(reason: "failed" | "tabs") {
      clearTimeout(timer);
      service.removeEventListener("controllerchange", changed);
      resolve(reason);
    }
    function changed() {
      if (service.controller === worker) location.reload();
    }
    const timer = setTimeout(() => finish("failed"), 20000);
    service.addEventListener("controllerchange", changed);
    void ask(worker, "activate").then(
      (result) => {
        if (result !== "activating")
          finish(result === "tabs" ? "tabs" : "failed");
      },
      () => finish("failed"),
    );
  });
}

export type InstallOffer = Event & { prompt(): Promise<unknown> };
export function watchInstall(next: (offer: InstallOffer | null) => void) {
  function offer(event: Event) {
    if (!("prompt" in event) || typeof event.prompt !== "function") return;
    event.preventDefault();
    next(event as InstallOffer);
  }
  const installed = () => next(null);
  window.addEventListener("beforeinstallprompt", offer);
  window.addEventListener("appinstalled", installed);
  return () => {
    window.removeEventListener("beforeinstallprompt", offer);
    window.removeEventListener("appinstalled", installed);
  };
}
