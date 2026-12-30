import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { normalizePath, transformWithOxc, type Plugin } from "vite";
import { defaultClientConditions } from "vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "./",
  worker: { plugins: () => [workerNotices()] },
  // Use the DOM-free character decoder in both the dev and bundled Markdown worker.
  resolve: { conditions: ["worker", ...defaultClientConditions] },
  // Preserve light-dark() so the runtime theme can override the OS preference.
  build: {
    license: { fileName: "licenses/dependencies.md" },
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "analysis", test: /analysis\.worker\.ts\?worker/ },
            { name: "indexeddb", test: /node_modules[\\/]dexie[\\/]/ },
          ],
        },
      },
    },
    cssTarget: ["chrome123", "firefox120", "safari17.5"],
  },
  plugins: [react(), tailwindcss(), staticBuild()],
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

// Include lazy chunks and inline worker bundles, plus only the public UI assets.
function staticBuild(): Plugin {
  return {
    name: "clozeforge-offline",
    apply: "build",
    async generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "licenses/clozeforge.txt",
        source: await readFile("LICENSE"),
      });
    },
    async writeBundle({ dir }, bundle) {
      if (!dir) throw new Error("Missing build directory");
      const path = "src/infrastructure/service-worker.ts";
      const { code } = await transformWithOxc(
        await readFile(path, "utf8"),
        path,
      );
      const files = new Set([
        ...Object.keys(bundle).filter((file) => !file.startsWith("licenses/")),
        "index.html",
        "books.svg",
        "manifest.webmanifest",
        "icon-180.png",
        "icon-192.png",
        "icon-512.png",
      ]);
      const assets = await Promise.all(
        [...files].sort().map(async (file) => {
          const hash = createHash("sha256")
            .update(await readFile(join(dir, file)))
            .digest("base64");
          return [file, "sha256-" + hash];
        }),
      );
      const version = createHash("sha256")
        .update(code)
        .update(JSON.stringify(assets))
        .digest("hex");
      await writeFile(
        join(dir, "sw.js"),
        "const build = " + JSON.stringify({ version, assets }) + ";\n" + code,
      );
    },
  };
}

// Vite's license list covers the main bundle. The inline analysis worker
// has its own module graph, including the Markdown and backup parsers.
function workerNotices(): Plugin {
  return {
    name: "clozeforge-worker-notices",
    async generateBundle(_, bundle) {
      const packages = new Set<string>();
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk") continue;
        for (const id of chunk.moduleIds) {
          if (id.startsWith("\0")) continue;
          const root = normalizePath(id).match(
            /^.*\/node_modules\/(?:@[^/]+\/)?[^/]+/,
          )?.[0];
          if (root) packages.add(root);
        }
      }
      const entries = await Promise.all([...packages].map(packageNotice));
      this.emitFile({
        type: "asset",
        fileName: "licenses/analysis.txt",
        source: entries.sort().join("\n\n"),
      });
    },
  };
}

async function packageNotice(dir: string) {
  const { name, version } = JSON.parse(
    await readFile(join(dir, "package.json"), "utf8"),
  );
  const contents = await readdir(dir);
  const files = contents
    .filter((file) => /^(?:licen[cs]e|notice)(?:\.(txt|md))?$/i.test(file))
    .sort();
  const texts = await Promise.all(
    files.map((file) => readFile(join(dir, file), "utf8")),
  );
  // format and remark-math ship the MIT attribution in the README only.
  if (!texts.length) {
    const readme = contents.find((file) => /^readme\.md$/i.test(file));
    const notice =
      readme &&
      (await readFile(join(dir, readme), "utf8"))
        .split(/^(?:## )?License\r?\n(?:=+\r?\n)?/im)[1]
        ?.split("<!--")[0]
        ?.trim();
    if (!notice || !notice.includes("MIT"))
      throw new Error("Missing worker license for " + name);
    const terms = (await readFile("LICENSE", "utf8"))
      .split(/\r?\n\r?\n/)
      .slice(2);
    texts.push(notice, ...terms);
  }
  return name + "@" + version + "\n" + texts.join("\n\n");
}
