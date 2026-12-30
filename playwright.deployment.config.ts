import { staticOrigin, staticPort } from "./test/deployment/origins";
import { defineConfig, devices } from "@playwright/test";
import browsers from "./playwright.config";
export default defineConfig({
  testDir: "./test/deployment",
  workers: 1,
  use: { actionTimeout: 10000, ...browsers.use, ...devices["Desktop Chrome"] },
  webServer: [
    ...[browsers.webServer!].flat(),
    {
      command:
        "python3 -m http.server " +
        staticPort +
        " --bind 127.0.0.1 --directory dist",
      url: staticOrigin,
      reuseExistingServer: false,
    },
  ],
});
