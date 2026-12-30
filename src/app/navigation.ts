import { useSyncExternalStore } from "react";

export const routes = [
  "library",
  "document",
  "practice",
  "report",
  "settings",
] as const;
export type Route = (typeof routes)[number];

function listenForRouteChange(update: () => void) {
  window.addEventListener("hashchange", update);
  return () => window.removeEventListener("hashchange", update);
}

export function useRoute() {
  const hash = useSyncExternalStore(listenForRouteChange, () => location.hash);
  const documentId = hash.match(/^#\/document\/([A-Za-z0-9_-]+)$/)?.[1];
  const route = documentId
    ? "document"
    : (routes.find((route) => hash === "#/" + route) ?? "library");
  return { route, documentId };
}

function listenForResize(update: () => void) {
  window.addEventListener("resize", update);
  return () => window.removeEventListener("resize", update);
}

export function useCompactLayout() {
  return useSyncExternalStore(listenForResize, () => window.innerWidth < 768);
}
