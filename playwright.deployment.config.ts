import { defineConfig, devices } from "@playwright/test";
import browsers from "./playwright.config";
export default defineConfig({
  testDir: "./test/deployment",
  workers: 1,
  use: { actionTimeout: 10000, ...browsers.use, ...devices["Desktop Chrome"] },
  webServer: [
    ...[browsers.webServer!].flat(),
    {
      command: "python3 -m http.server 4185 --bind 127.0.0.1 --directory dist",
      url: "http://127.0.0.1:4185",
      reuseExistingServer: false,
    },
  ],
});
