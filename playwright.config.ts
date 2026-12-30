import { defineConfig, devices } from "@playwright/test";

const accessibility = /accessibility\.spec\.ts$/;
const baseURL = "http://127.0.0.1:4173";

export default defineConfig({
  testDir: "./e2e",
  use: { baseURL },
  projects: [
    { name: "desktop", use: devices["Desktop Chrome"] },
    { name: "mobile", use: devices["Pixel 7"] },
    {
      name: "firefox",
      use: devices["Desktop Firefox"],
      testMatch: accessibility,
    },
    {
      name: "webkit",
      use: devices["Desktop Safari"],
      testMatch: accessibility,
    },
    {
      name: "ios-webkit",
      use: devices["iPhone 13"],
      testMatch: accessibility,
    },
  ],
  webServer: {
    command: "pnpm preview --host 127.0.0.1 --port 4173 --strictPort",
    url: baseURL,
    reuseExistingServer: false,
  },
});
