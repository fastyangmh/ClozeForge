import type { Page } from "@playwright/test";

// Exercise the persistence guards even if another page cannot notify this tab.
export function missTabNotifications(page: Page) {
  return page.addInitScript(() => {
    Object.defineProperty(window, "BroadcastChannel", { value: undefined });
  });
}
