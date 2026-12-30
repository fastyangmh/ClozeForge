import { composePort, staticOrigin } from "./origins";
import { transferLibrary } from "./transfer";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { test, expect, type APIRequestContext } from "@playwright/test";

function deployment() {
  const endpoint = execFileSync(
    "docker",
    ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"],
    { encoding: "utf8" },
  ).trim();
  if (!/^(unix|npipe):\/\//.test(endpoint))
    throw new Error("Use a local Docker socket for deployment tests.");
  const project = "clozeforge-check-" + randomUUID();
  const command = (...args: string[]) =>
    execFileSync(
      "docker",
      ["compose", "-f", "compose.yaml", "-p", project, ...args],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          CLOZEFORGE_PORT: String(composePort),
          COMPOSE_DISABLE_ENV_FILE: "1",
        },
        timeout: 120_000,
      },
    ).trim();
  return command;
}

async function sameBuild(request: APIRequestContext, origin: string) {
  const entry = await request.get(origin + "/");
  expect(entry.status()).toBe(200);
  expect((await entry.body()).equals(readFileSync("dist/index.html"))).toBe(
    true,
  );
  for (const file of readdirSync("dist", {
    encoding: "utf8",
    recursive: true,
  })) {
    const path = join("dist", file);
    if (!statSync(path).isFile()) continue;
    const response = await request.get(
      origin + "/" + file.split(sep).join("/"),
    );
    expect(response.status(), file).toBe(200);
    expect((await response.body()).equals(readFileSync(path)), file).toBe(true);
    if (file.endsWith(".js"))
      expect(response.headers()["content-type"]).toMatch(/javascript/);
  }
}

test("preview, static hosting and Compose serve the same production files", async ({
  page,
  baseURL,
  request,
}) => {
  test.setTimeout(180_000);
  expect(readFileSync("dist/licenses/clozeforge.txt", "utf8")).toBe(
    readFileSync("LICENSE", "utf8"),
  );
  for (const name of ["inter.txt", "shadcn.txt"])
    expect(readFileSync("dist/licenses/" + name, "utf8")).toBe(
      readFileSync("public/licenses/" + name, "utf8"),
    );
  expect(readFileSync("dist/licenses/dependencies.md", "utf8")).toContain(
    "react",
  );
  const workerNotices = readFileSync("dist/licenses/analysis.txt", "utf8");
  for (const dependency of [
    "unified",
    "remark-parse",
    "remark-gfm",
    "remark-math",
    "format",
    "zod",
  ])
    expect(workerNotices).toContain(dependency + "@");
  const compose = deployment();
  compose("config", "--quiet");
  try {
    // Use the engine associated with the local context, even when the user
    // has selected a remote Buildx builder for another project.
    const local = execFileSync("docker", ["context", "show"], {
      encoding: "utf8",
    }).trim();
    compose("build", "--builder", local);
    compose("up", "--no-build", "--detach", "--wait");
    const address = compose("port", "web", "8080");
    expect(address).toBe("127.0.0.1:" + composePort);
    const origins = {
      preview: baseURL!,
      staticOrigin,
      container: "http://" + address,
    };
    for (const origin of Object.values(origins))
      await sameBuild(request, origin);
    const missing = await request.get(origins.container + "/assets/missing.js");
    expect(missing.status()).toBe(404);
    expect(compose("logs", "--no-color", "web")).not.toContain(
      '"level":"error"',
    );
    await transferLibrary(page, origins, () => {
      compose("restart", "web");
      expect(compose("port", "web", "8080")).toBe(address);
    });
  } finally {
    compose("down", "--rmi", "local");
  }
});
