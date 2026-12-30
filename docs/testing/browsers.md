# Browser and accessibility evidence

Recorded 2026-12-31 in Taipei for [#35](https://github.com/fastyangmh/ClozeForge/issues/35).
All runs used the production build, synthetic notes, isolated profiles and a
local static server. The target is WCAG 2.2 AA. Automated checks cover part of
that target. Manual acceptance remains open.

## Repeat the engine checks

After the [local prerequisites](../../README.md#local-development), run
`pnpm check`. To isolate this matrix, run `pnpm build` and then
`pnpm test:e2e accessibility`. For one project, append `--project=webkit`.
Install all three browsers and their system libraries again when changing
Playwright versions.

Playwright 1.66.1 ran headlessly on x86-64 Ubuntu 24.04.3 under WSL2.
The browser and device names below describe the test projects. WebKit ran
with additional Ubuntu libraries extracted locally for the test session.
On a normal Linux install use Playwright’s `--with-deps` setup.

| Project    | Tested engine              | Input and viewport        | Result   |
| ---------- | -------------------------- | ------------------------- | -------- |
| desktop    | Chromium 161.0.8219.4      | Keyboard and pointer      | 7 passed |
| mobile     | Chromium 161.0.8219.4      | Pixel 7 touch emulation   | 7 passed |
| firefox    | Playwright Firefox 162.0.1 | Keyboard and pointer      | 7 passed |
| webkit     | WebKit 27.2                | Desktop viewport          | 7 passed |
| ios-webkit | WebKit 27.2                | iPhone 13 touch emulation | 7 passed |

The Chromium projects also run the rest of the browser suite, including
synthetic Chinese composition via the DevTools Protocol. Every project runs
[e2e/accessibility.spec.ts](../../e2e/accessibility.spec.ts). The two bilingual
flows each run in English and Traditional Chinese with opposite color schemes,
so both themes are covered in each locale. A fifth scenario applies 200% CSS
zoom. It checks keyboard focus, hint availability, reflow and completion.
Viewport resizing to 320 CSS pixels and a simulated 380-pixel visual viewport
exercise occlusion separately from zoom. The final two scenarios change zoom
after incorrect feedback and keep a simulated keyboard open through Tab,
floating navigation, automatic advance and the last blank. Each check measures
the answer against the visible viewport and toolbar and hit-tests the field.

The scenarios check visible focus, logical focus movement, error text and
labels, reduced motion, document scrolling, hint and reveal, multiline submit,
pause, draft recovery and settlement. axe-core 4.14.1 checks WCAG A and AA
rules through 2.2 in Library, Document, Practice, Report and Settings. No
violations were reported in the tested states. The tests caught an
unfocusable scrolling preview, a clipped header at 200%, an answer obscured
by feedback after resizing, and Firefox dropping a Chinese word. Regression
checks for all four passed after fixes.

## Separate desktop release checks

Ran both UI languages using English with light theme and Traditional Chinese
with dark theme. Each of the six installed or downloaded releases passed the
following headless scenario with no page or console errors.

1. Start a new library. Enter `Redis`, a blank line, then `快取`. Select all
   items and start a Word session. Confirm both blanks appear.
2. Type `Re`, move forward with Tab, then back with Shift+Tab. Check that
   each move changes the focused item and that the partial answer remains.
3. Submit the partial answer, check for an invalid field, type `dis` and
   confirm focus advances. Reveal the Chinese answer with Alt+R.
4. Finish, wait for the weak answer in the report, reload and verify it again.

| Desktop browser | Builds exercised                                                                                                                                                                                                 | Test host and method                                                                                                                 |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Chrome          | [158.0.8127.108](https://chromereleases.googleblog.com/2026/12/stable-channel-update-for-desktop.html), [159.0.8154.113](https://chromereleases.googleblog.com/2026/12/)                                         | Windows build 26200, 1280px, Playwright with explicit local executables                                                              |
| Edge            | [158.0.4370.61](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-relnote-archive-stable-channel), [159.0.4402.78](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-relnote-stable-channel) | Windows build 26200, 1280px, Playwright with explicit local executables                                                              |
| Firefox         | [161.0.1 and 162.0.2](https://product-details.mozilla.org/1.0/firefox_history_stability_releases.json)                                                                                                           | Ubuntu 24.04.3, 800px, Mozilla binaries verified against release checksums and driven with a temporary Puppeteer Core 26.3.0 harness |

The version links identify release lines. The results above come from local
runs. The separate desktop runs cover the four steps only. They do not install
additional drivers into the project or run as part of `pnpm check`.

## Outstanding device and manual checks

| Target                                                                                                                                                                  | Evidence still required                                                                                                                                                                              |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| macOS Safari, [27.2](https://developer.apple.com/documentation/safari-release-notes/safari-27_2-release-notes) and [27.3](https://support.apple.com/en-us/150293) lines | Repeat the desktop scenario and native zoom with an actual Safari build on macOS. Record the patch version.                                                                                          |
| Android Chrome and iOS Safari                                                                                                                                           | On physical phones repeat import, typing, grading, hint, reveal, pause, reopen, finish and retry in both locales. Check portrait and landscape with the onscreen keyboard open.                      |
| Native input and assistive technology                                                                                                                                   | Complete the [keyboard and IME checklist](keyboard-ime.md) including candidate selection, reverse navigation, multiline submit, floating controls, focus visibility and screen-reader announcements. |

No Apple host, physical phone or native input method was operated for this
record. Record exact hardware, OS, browser, IME, accessibility settings, date
and result for each manual run. Do not include personal notes or screenshots
of private data.

## Browser capabilities and fallbacks

- Use a modern browser with IndexedDB, Web Workers and `Intl.Segmenter`.
  A failed storage write surfaces retry and rescue actions. Word analysis
  keeps Han tokens even when a browser mislabels the segment as non-word.
- Without `field-sizing: content`, multiline inputs measure their scroll
  height. Without the Visual Viewport API the layout viewport and window
  resize events guide positioning.
- Web Locks and BroadcastChannel help coordinate tabs. When unavailable,
  pause and close the first tab before taking over explicitly. IndexedDB
  still enforces ownership.
- HTTPS or localhost and Service Workers enable offline reopening. With
  limited storage APIs, keep external backups. Browser installation support
  varies. See [offline setup](../../README.md#practice-offline).
