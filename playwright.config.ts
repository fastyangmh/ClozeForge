import { defineConfig, devices } from "@playwright/test";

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
      testMatch: /accessibility\.spec\.ts$/,
    },
    {
      name: "webkit",
      use: devices["Desktop Safari"],
      testMatch: /accessibility\.spec\.ts$/,
    },
    {
      name: "ios-webkit",
      use: devices["iPhone 13"],
      testMatch: /accessibility\.spec\.ts$/,
    },
  ],
  webServer: {
    command: "pnpm preview --host 127.0.0.1 --port 4173 --strictPort",
    url: baseURL,
    reuseExistingServer: false,
  },
});
