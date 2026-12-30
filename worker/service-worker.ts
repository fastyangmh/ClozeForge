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
  if (!urls.has(key)) return;
  event.respondWith(
    caches.match(key, { cacheName }).then((hit) => hit ?? fetch(request)),
  );
});

async function check() {
  const cache = await caches.open(cacheName);
  const keys = new Set((await cache.keys()).map((request) => request.url));
  if (files.some((file) => !keys.has(file.url))) await install();
}

async function reply(event: ExtendableMessageEvent) {
  const port = event.ports[0];
  if (!port) return;
  try {
    if (event.data === "check") {
      await check();
      port.postMessage("ready");
    } else if (event.data === "activate") {
      const windows = await sw.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      if (windows.filter((client) => client.url.startsWith(scope)).length > 1) {
        port.postMessage("tabs");
        return;
      }
      await sw.skipWaiting();
      port.postMessage("activating");
    }
  } catch {
    port.postMessage("failed");
  }
}
sw.addEventListener("message", (event) => event.waitUntil(reply(event)));
