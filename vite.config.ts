import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "./",
  // Preserve light-dark() so the runtime theme can override the OS preference.
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: "indexeddb", test: /node_modules[\\/]dexie[\\/]/ }],
        },
      },
    },
    cssTarget: ["chrome123", "firefox120", "safari17.5"],
  },
  plugins: [react(), tailwindcss()],
  test: {
    setupFiles: ["test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.test.{ts,tsx}", "src/**/*.d.ts"],
      reporter: ["text", "html"],
      thresholds: { lines: 80, functions: 80, statements: 80, branches: 80 },
    },
  },
});
