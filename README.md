# ClozeForge

[繁體中文](README.zh-TW.md) · [Product requirements](https://github.com/fastyangmh/ClozeForge/issues/1) · [Glossary](GLOSSARY.md) · [Architecture decisions](docs/adr/) · [MIT](LICENSE)

**Turn Markdown notes into active recall practice.** ClozeForge is a planned local-first web app for people who keep technical notes. Practice directly in the document, ask for a clue when you get stuck, then revisit the terms you had trouble recalling.

> **Project status — design complete, implementation pending.** This repository contains the product plan and architecture decisions. The first runnable build, installation instructions and Docker image are still ahead. Start with [the application foundation](https://github.com/fastyangmh/ClozeForge/issues/2).

## What a session will look like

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

## Where your data will live

The planned app runs entirely in the browser. It will copy imported notes into IndexedDB and keep practice history there. It will require no account, collect no telemetry and never upload notes or results. Each remote image requires your permission to load. Application resources come from the host and will be cached for offline use after setup.

**Back up before changing browsers, profiles, devices or deployment origins.** Changing the scheme, host or port can open a different library. Clearing site data can remove it. The MVP will export a complete, readable JSON backup and one original Markdown file at a time. Keep backups private. Restoring a backup replaces the destination library after confirmation. Automatic synchronization and encrypted export are later work.

## Delivery plan

The [Core MVP specification and child issues](https://github.com/fastyangmh/ClozeForge/issues/1) contain acceptance criteria and prerequisites. Version names below are targets.

| Target | Planned capability | First issue |
|---|---|---|
| M0–M1 · 0.1 alpha | Application shell and first Word exercise | [#2](https://github.com/fastyangmh/ClozeForge/issues/2) |
| M2 · 0.2 alpha | Hints, self-assessment, report and retry | [#10](https://github.com/fastyangmh/ClozeForge/issues/10) |
| M3 · 0.3 alpha | Local library, resume and initial backup | [#14](https://github.com/fastyangmh/ClozeForge/issues/14) |
| M4 · 0.4 alpha | Sentence and Custom exercises, regex and background analysis | [#18](https://github.com/fastyangmh/ClozeForge/issues/18) |
| M5 · 0.5 alpha | Explainable Weakness Review | [#24](https://github.com/fastyangmh/ClozeForge/issues/24) |
| M6 · 0.6 beta | Revision history, recovery and data integrity | [#27](https://github.com/fastyangmh/ClozeForge/issues/27) |
| M7 · 0.7 beta | Offline use, accessibility, privacy and deployment checks | [#33](https://github.com/fastyangmh/ClozeForge/issues/33) |
| 1.0 candidate | Review release gates and a private 14-day trial | [#38](https://github.com/fastyangmh/ClozeForge/issues/38) |

After the MVP, priorities include reusable presets, cross-document review and spaced repetition. See the PRD for the P1–P3 boundaries.

## Development and deployment plan

The planned stack uses React, strict TypeScript, Vite and pnpm. Tailwind CSS, shadcn/ui, Lucide and Zustand support the interface. A framework-independent core uses unified/remark and `Intl.Segmenter`. Web Workers isolate expensive analysis and regex. Dexie manages IndexedDB. The test plan uses Vitest, Testing Library, Playwright and GitHub Actions.

M0 will introduce the local development commands. M7 will document serving the same static build locally, on a static host or through Docker Compose. Offline startup requires initial caching on HTTPS or localhost. A container will serve application files while the browser owns each library.

For contributions, read the [shared terminology](GLOSSARY.md) and [relevant decisions](docs/adr/) first, then pick an issue whose blockers are closed. Use the issue’s examples as behavior tests. Keep personal notes out of fixtures and public reports.

## License

[MIT](LICENSE) © 2026 fastyangmh. Bundled skills retain separate license notices for [Matt Pocock’s skills](.agents/skills/LICENSE.mattpocock-skills) and [Frontend Slides](.agents/skills/frontend-slides/LICENSE).
