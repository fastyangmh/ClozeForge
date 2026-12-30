import { useSyncExternalStore } from "react";

export const routes = [
  "library",
  "document",
  "practice",
  "report",
  "settings",
] as const;

function listenForRouteChange(update: () => void) {
  window.addEventListener("hashchange", update);
  return () => window.removeEventListener("hashchange", update);
}

function currentRoute() {
  return routes.find((route) => location.hash === "#/" + route) ?? "library";
}

export function useRoute() {
  return useSyncExternalStore(listenForRouteChange, currentRoute);
}

function listenForResize(update: () => void) {
  window.addEventListener("resize", update);
  return () => window.removeEventListener("resize", update);
}

export function useCompactLayout() {
  return useSyncExternalStore(listenForResize, () => window.innerWidth < 768);
}
