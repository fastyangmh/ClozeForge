# ClozeForge

[繁體中文](README.zh-TW.md) · [Product requirements](https://github.com/fastyangmh/ClozeForge/issues/1) · [Glossary](GLOSSARY.md) · [Architecture decisions](docs/adr/) · [MIT](LICENSE)

**Turn Markdown notes into active recall practice.** ClozeForge is a local-first web app for people who keep technical notes. Practice directly in the document, ask for a clue when you get stuck, then revisit the terms you had trouble recalling.

> **Development build on `dev`.** You can practice, review, back up and self-host from source. [Device checks](docs/testing/browsers.md) and the [14-day learning trial](https://github.com/fastyangmh/ClozeForge/issues/38) remain open. Version labels are roadmap targets. No stable release or published container image is provided here.

## Try a session

Imagine importing this note without editing it.

```markdown
## Redis

Redis listens on port 6379.
Use port 6379 for the local example.
```

With a rule selecting port numbers, both occurrences of `6379` become blanks. One correct answer fills both. A hint might show `6___` while you type the full answer. Revealing the answer marks the item as Forgotten unless you mark it correct yourself. The report offers a retry for Forgotten items only. A successful retry records recovery and preserves the first result.

- **Start quickly.** Paste text or import one Markdown file. The default Random draw targets 20% of eligible distinct words and filters out common Chinese and English stop words. Choose sentences, mark `{{answers}}`, filter by Markdown structure or extract spans with regular expressions.
- **Practice in context.** Type in place, navigate by keyboard and get progressive hints. Use normalized grading by default or switch to strict matching.
- **Review from evidence.** See independent recall, hint use and forgetting separately. Start a new review with a target mix of 70% weak items and 30% other material.
- **Keep your notes current.** Resume an interrupted exercise on its original revision. Reimport changes while keeping the history of matching items.

## Where your data lives

The app runs in the browser. It copies imported notes into IndexedDB and keeps practice history there. It requires no account, collects no telemetry and never uploads notes or results. Each remote image requires your permission to load. Application resources come from the host and are cached for offline use after setup.

**Back up before changing browsers, profiles, devices or deployment origins.** Changing the scheme, host or port can open a different library. Clearing site data can remove it. You can export a complete, readable JSON backup and one original Markdown file at a time. Keep backups private. Restoring a backup replaces the destination library after confirmation. Automatic synchronization and encrypted export are later work.

### Links and images in private notes

ClozeForge treats raw HTML as text. During practice, web references show the
destination host. Check the entire address before confirming. An address can
itself contain sensitive information. Opening a link in a separate tab or
requesting a single image reveals that address and your IP to the site.
Opening a link uses your browser’s normal site permissions and cookies.

Image permission applies to one occurrence in the current view. Requests omit
credentials and referrers, and refuse redirects. If a site denies cross-origin
access, a file is unsupported or you’re offline, the alternative text remains
available. The application cache excludes note images. Only absolute HTTP and
HTTPS addresses without embedded credentials can be opened. Relative paths
remain text. Check browser extensions and keyboard settings separately.

## Run a local copy

Install Node.js 24 LTS (see `.nvmrc`) and pnpm 10.34.10
(`npm install --global pnpm@10.34.10`). In a checkout of this branch run

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the printed address. Paste a note in Library, choose **Start practice**
and try typing an answer. The development server is for editing the app.
To test offline use and the production workers, stop it and run

```sh
pnpm build
pnpm preview --host 127.0.0.1 --port 4173 --strictPort
```

Open [the preview](http://127.0.0.1:4173/). Dev and preview normally have
different ports and separate libraries. Stop the preview before running tests.

## Serve the production build

Build once with `pnpm build`. Use the same `dist/` for preview, static hosting
and Docker. The host serves files. Parsing, grading, history and backups run
in the browser. No application server, account or database volume is required.

### Static hosting

1. Copy **the contents of `dist/`** to a dedicated site root or a directory
   with a trailing slash, such as `/learn/`. Publish all files together,
   including `sw.js`, the manifest, icons, `licenses/` and hashed chunks in
   `assets/`. Keep notes, exports and the checkout outside the public directory.
2. Serve `index.html` for that directory. Routes use fragments such as
   `#/practice`, so no SPA rewrite is needed. Serve real file URLs with
   their correct types, including JavaScript for `sw.js` and the analysis
   bundle, CSS for styles and WOFF2 for fonts. Missing assets should return 404. Revalidate `index.html` and `sw.js` on updates.
3. Use HTTPS with a trusted certificate outside loopback. Check **Ready
   offline**, refresh a practice route and retry with the network disconnected.
   A local static smoke test from the repository root is
   `python3 -m http.server 4185 --bind 127.0.0.1 --directory dist`.
   Open [the static copy](http://127.0.0.1:4185/).

### Docker Compose

With Docker Engine and the Compose plugin running locally, use the existing
build from the repository root.

```sh
docker compose up --build --detach --wait
docker compose ps
```

Open [ClozeForge on loopback](http://127.0.0.1:8080/). The Dockerfile copies
the build and Caddy configuration into a pinned Caddy image. The container
serves HTTP as an unprivileged user with a read-only root filesystem. A 1 MiB
in-memory mount at `/data` holds temporary Caddy state. Use a trusted HTTPS reverse proxy on the host for access beyond loopback. There is
no built-in authentication. Only serve the app to its intended audience.

Use `docker compose restart web` to restart and `docker compose down` to stop.
For updates, back up, rebuild `dist/`, repeat the startup command, then follow
the offline update prompt. Set `CLOZEFORGE_PORT` to a fixed unused port before
starting if 8080 is busy. Keep that port and hostname stable. Restarting the
container preserves the library in the same browser profile and origin.

## Move or recover a library

1. Pause practice. In **Settings → Backup and restore**, choose **Download
   backup**. Check the saved file, keep it private and select **I saved the
   file**. This records the backup for the reminder, which defaults to 30 days.
2. At the destination, download a backup of any existing library first.
   Close other tabs for that site. Choose **Choose backup**, select the full
   JSON, review the counts and confirm **Replace library**. Replacement
   overwrites destination data, including drafts and settings.
3. Confirm documents, history and Resume before retiring the old copy. A
   Markdown export preserves source only. There is no automatic sync.

### Troubleshooting

- **Empty library.** Check profile, scheme, hostname and port. `localhost`
  and `127.0.0.1` are different origins. Paths on the same origin share
  IndexedDB. Return to the old address to export before moving.
- **Online only or stale page.** Verify HTTPS or localhost, allow storage,
  check `sw.js` and the hashed files, then reconnect and reload. A missing
  chunk or HTML returned for JavaScript can prevent offline setup.
- **Save or restore failed.** Keep the tab open, check available storage,
  retry or export a recovery copy. Use a supported full JSON backup to
  replace a library. Clearing site data can delete the only copy.
- **Container or test fails to start.** Run `docker compose config` and
  `docker compose logs web`. Check for a running local Docker engine,
  a fresh `dist/index.html` and available ports. The first build may need
  network access to pull the pinned base image.

## Practice offline

Serve the complete production build over HTTPS or on localhost. For a local
trial run `pnpm build`, then `pnpm preview`. Open the app while connected and
wait for **Ready offline** in Library or Settings. Reopen the same address in
the same browser profile. Where available, Settings offers installation or you
can use the browser’s **Install** or **Add to Home Screen** menu. Check the
library in the installed app before disconnecting. Some platforms isolate its
storage.

A Service Worker checks and caches the static files, including the fonts and
workers. IndexedDB stores your library separately. Insecure HTTP on a LAN,
development mode or restricted browser permissions can leave you online only.
You can still practice while connected. If the cache is evicted, reconnect
and reload. Keep an external backup in case the browser removes site data.

When an update is available, pause or finish practice, save changes, back up in
Settings and close other ClozeForge tabs. Choose **Apply update** to reload.
A waiting version can also take over when all tabs close. Updates replace the
application cache and preserve your local library.

## Delivery plan

The [Core MVP specification and child issues](https://github.com/fastyangmh/ClozeForge/issues/1) contain acceptance criteria and prerequisites. Version names below are targets.

| Target            | Planned capability                                           | First issue                                               |
| ----------------- | ------------------------------------------------------------ | --------------------------------------------------------- |
| M0–M1 · 0.1 alpha | Application shell and first Word exercise                    | [#2](https://github.com/fastyangmh/ClozeForge/issues/2)   |
| M2 · 0.2 alpha    | Hints, self-assessment, report and retry                     | [#10](https://github.com/fastyangmh/ClozeForge/issues/10) |
| M3 · 0.3 alpha    | Local library, resume and initial backup                     | [#14](https://github.com/fastyangmh/ClozeForge/issues/14) |
| M4 · 0.4 alpha    | Sentence and Custom exercises, regex and background analysis | [#18](https://github.com/fastyangmh/ClozeForge/issues/18) |
| M5 · 0.5 alpha    | Explainable Weakness Review                                  | [#24](https://github.com/fastyangmh/ClozeForge/issues/24) |
| M6 · 0.6 beta     | Revision history, recovery and data integrity                | [#27](https://github.com/fastyangmh/ClozeForge/issues/27) |
| M7 · 0.7 beta     | Offline use, accessibility, privacy and deployment checks    | [#33](https://github.com/fastyangmh/ClozeForge/issues/33) |
| 1.0 candidate     | Review release gates and a private 14-day trial              | [#38](https://github.com/fastyangmh/ClozeForge/issues/38) |

After the MVP, priorities include reusable presets, cross-document review and spaced repetition. See the PRD for the P1–P3 boundaries.

## Local development

Use Node.js 24 LTS (see `.nvmrc`) and pnpm 10.34.10 (`npm install --global pnpm@10.34.10`).
Once per machine or after a Playwright upgrade, install Chromium, Firefox, WebKit
and their OS libraries with `pnpm exec playwright install --with-deps chromium firefox webkit`
after installing packages. On a system with the libraries, use
`pnpm exec playwright install chromium firefox webkit`.

On WSL, keep the checkout on the Linux filesystem to avoid test worker startup
timeouts when loading dependencies from a mounted Windows drive.

For the full checks, install Python 3.8+ as `python3` and use a running
local Docker Engine with a Unix socket or Windows named pipe. Use a Compose
plugin supporting `build --builder` and `up --wait`.
Reserve local TCP ports 4173, 4185 and 4186. Docker and Python are used only
by the deployment check. From a clean checkout with these prerequisites in place, run

```sh
pnpm install --frozen-lockfile
pnpm check
```

All checks run locally. The first failure returns a nonzero exit code. Run
`pnpm lint`, `pnpm format:check`, `pnpm typecheck` and `pnpm test:coverage` for
individual checks. Vitest runs unit and integration tests with a minimum of
80% for lines, statements, functions and branches. Use `pnpm test` for a faster
run without coverage and `pnpm format` to apply formatting.

Use `pnpm dev` for development. `pnpm build` writes the static app to `dist/`.
Run `pnpm preview` to inspect it or `pnpm test:e2e` to start an isolated preview
and run the full Chromium suite and cross-engine accessibility checks. See the
[browser matrix and pending manual checks](docs/testing/browsers.md).
Leave port 4173 free for tests.
`pnpm check` builds the app before running these tests.

After the browser suite, `pnpm check` runs [performance checks](docs/testing/performance.md)
in a single Chromium worker. To repeat just those checks, run `pnpm build`
followed by `pnpm test:performance`.

Finally, `pnpm test:deployment` compares the build on preview, a Python static
host and a temporary Compose project. It tests offline refresh, worker loading,
cross-origin restore and a container restart on a fixed port. It removes its
own container, network and test image afterwards. Use a local Docker context.
Run `pnpm build` before running this check on its own.

The single package contains the React entry point in `src/app`, workflows in
`src/features`, framework-independent rules in `src/domain` and browser adapters
in `src/infrastructure`.

For contributions, read the [shared terminology](GLOSSARY.md) and [relevant decisions](docs/adr/) first, then pick an issue whose blockers are closed. Use the issue’s examples as behavior tests. Keep personal notes out of fixtures and public reports.

## License

[MIT](LICENSE) © 2026 fastyangmh. The build includes the project license, main and worker dependency notices and the licenses for [Inter](public/licenses/inter.txt) and [shadcn/ui](public/licenses/shadcn.txt) in `dist/licenses/`. Bundled skills retain separate license notices for [Matt Pocock’s skills](.agents/skills/LICENSE.mattpocock-skills) and [Frontend Slides](.agents/skills/frontend-slides/LICENSE).
