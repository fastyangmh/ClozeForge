import { defineConfig, devices } from "@playwright/test";
import browsers from "./playwright.config";

export default defineConfig({
  testDir: "./test/performance",
  workers: 1,
  use: { ...browsers.use, ...devices["Desktop Chrome"] },
  webServer: browsers.webServer!,
});
