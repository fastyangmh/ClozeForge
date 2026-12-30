type OfflineAction = import("./offline-protocol").OfflineAction;
type OfflineResponse = import("./offline-protocol").OfflineResponse;
// The static build supplies this list. Never collect runtime requests or learner data.
declare const build: { version: string; assets: [string, string][] };
const sw = globalThis as unknown as ServiceWorkerGlobalScope;
const scope = sw.registration.scope;
const prefix = "clozeforge@" + encodeURIComponent(scope) + ":";
const cacheName = prefix + build.version;
const files = build.assets.map(
  ([path, integrity]) =>
    new Request(new URL(path, scope), {
      cache: "reload",
      integrity,
      redirect: "error",
    }),
);
const urls = new Set(files.map((file) => file.url));
const index = new URL("index.html", scope).href;

async function install() {
  const cache = await caches.open(cacheName);
  // Atomic, including integrity checks for hosts that return index.html for missing files.
  await cache.addAll(files);
}
sw.addEventListener("install", (event) => event.waitUntil(install()));
sw.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      // The browser can also activate a waiting worker after the last tab closes.
      // Keep previous assets as a fallback if this installation was evicted.
      try {
        await check();
      } catch {
        return;
      }
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== cacheName)
          await caches.delete(key);
      }
      await sw.clients.claim();
    })(),
  ),
);

sw.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  url.hash = "";
  if (request.mode === "navigate") url.search = "";
  const key = url.href === scope ? index : url.href;
  if (!urls.has(key) && !key.startsWith(scope + "assets/")) return;
  event.respondWith(fromCache(key).then((hit) => hit ?? fetch(request)));
});

async function fromCache(key: string) {
  try {
    const hit = await caches.match(key, { cacheName });
    if (hit || sw.registration.waiting || sw.registration.installing)
      return hit;
    // Only caches of this application and scope can supply a missing asset.
    for (const name of await caches.keys()) {
      if (!name.startsWith(prefix) || name === cacheName) continue;
      const previous = await caches.match(key, { cacheName: name });
      if (previous) return previous;
    }
  } catch {
    // A browser can revoke access to Cache Storage between visits.
  }
  return undefined;
}

async function check() {
  const cache = await caches.open(cacheName);
  const keys = new Set((await cache.keys()).map((request) => request.url));
  if (files.some((file) => !keys.has(file.url))) await install();
}

async function reply(event: ExtendableMessageEvent) {
  const port = event.ports[0];
  if (!port) return;
  const data: unknown = event.data;
  if (data !== "check" && data !== "activate") return;
  const action: OfflineAction = data;
  const respond = (result: OfflineResponse) => port.postMessage(result);
  try {
    if (action === "check") {
      await check();
      respond((await caches.match(index, { cacheName })) ? "ready" : "failed");
    } else {
      const windows = await sw.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      if (windows.filter((client) => client.url.startsWith(scope)).length > 1) {
        respond("tabs");
        return;
      }
      await check();
      await sw.skipWaiting();
      respond("activating");
    }
  } catch {
    respond("failed");
  }
}
sw.addEventListener("message", (event) => event.waitUntil(reply(event)));
