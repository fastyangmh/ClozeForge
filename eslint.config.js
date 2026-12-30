import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import hooks from "eslint-plugin-react-hooks";
import ts from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    ".agents/**",
    "coverage/**",
    "dist/**",
    "test-results/**",
    "playwright-report/**",
  ]),
  js.configs.recommended,
  { files: ["**/*.{ts,tsx}"], extends: [ts.configs.recommended] },
  { files: ["src/**/*.{ts,tsx}"], extends: [hooks.configs.flat.recommended] },
  {
    files: ["src/domain/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "react",
                "react/*",
                "react-dom",
                "react-dom/*",
                "zustand",
                "zustand/*",
                "dexie",
                "**/app/**",
                "**/features/**",
                "**/infrastructure/**",
              ],
              message: "Keep domain logic independent of the UI and storage.",
            },
          ],
        },
      ],
    },
  },
);
