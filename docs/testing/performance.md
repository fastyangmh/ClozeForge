# Practice performance

For [#36](https://github.com/fastyangmh/ClozeForge/issues/36), run the
[local setup](../../README.md#local-development) and close busy applications.
`pnpm check` runs the five performance cases once after the browser suite.
To repeat the measurement without other suites, run

```sh
pnpm build
pnpm test:performance --repeat-each=3
```

The command starts a local production preview on port 4173. One Playwright
worker runs desktop Chromium with isolated profiles. Lines beginning with
`PERF` give browser measurements in milliseconds. Failure of a timing or
correctness assertion fails the command. When investigating a regression,
save the values, device, browser, load and fixture size with the result.

## Measurements on 2026-12-31

Intel Core i9-13980HX, Ubuntu 24.04.3 x86-64 under WSL2, 32 logical CPUs,
31 GiB available to the VM, Node.js 24.24.0, Playwright 1.66.1 and headless
Chromium 161.0.8219.4 at 1280 × 720. No CPU throttling. Three runs per
fixture, all 15 cases passed. Each cell gives the median and maximum in ms.

| UTF-8 size | Distinct candidates | Items / positions |      Analysis |    Start to field |     Input |     Grading |        Resume |
| ---------- | ------------------: | ----------------: | ------------: | ----------------: | --------: | ----------: | ------------: |
| 100 KB     |               1,016 |          20 / 519 | 138.5 / 572.1 |     796.9 / 833.0 | 1.2 / 1.2 |   5.9 / 6.0 | 162.1 / 176.7 |
| 500 KB     |               5,016 |           20 / 20 | 495.3 / 510.0 |     738.0 / 747.4 | 1.4 / 1.6 |   8.4 / 9.5 | 204.3 / 222.1 |
| 1 MB       |              10,016 |         500 / 500 | 888.7 / 908.3 | 1,442.3 / 1,467.4 | 1.6 / 1.9 | 16.9 / 17.7 | 474.6 / 489.4 |

The [generator](../../test/performance/technicalNote.ts) builds 1,000-byte
sections from bilingual technical prose, Markdown headings, emphasis, inline
and fenced code, ten distinct service names and repeated terms. Newlines
complete each section. All runs import the generated file and choose a fixed
Word count with seed zero. The first answer is `gateway-0`. Timings from the
[production browser tests](../../test/performance/notes.spec.ts) use the
page's monotonic clock.

- Analysis includes worker creation, parsing, segmentation, selection and
  delivery of the plan. Limits are 1,000 ms for 100 KB and 3,000 ms for
  500 KB. The 1 MB case measures stress without a separate analysis target.
- Start includes the click on Start practice through the first animation frame
  with a laid-out input, after import. Resume measures the same interval from
  the Library's Resume button after pause and navigation to a fresh page.
  The test checks the restored draft and enforces 1,000 ms for resume.
- Input is the slowest of eight draft input events per run, from capture to
  bubbling. Grading includes the final input through the DOM change marking
  the answer correct. Both checks enforce 50 ms. Measurements exclude display
  refresh, OS input scheduling and completion of asynchronous disk writes.
- The [slow extraction check](../../test/performance/rules.spec.ts) uses a real
  expression on bounded synthetic input inside a disposable worker. From the
  rule start message to termination, Cancel took 8.7–11.1 ms and editing took
  11.6–26.0 ms. The parent stopped an uninterrupted rule in 1,500.3–1,500.5 ms.
  The editor kept the new text and no partial practice opened.

## Observed limits

The same draft at 1,500 Occurrences took up to 92.7 ms per event before
the change. Updating only the field text, leaving the active selection in
place, reduced the largest observed time to 10.8 ms. The 500-copy case
peaked at 2.3 ms. Both cases check the other end of the document and enforce
the same 50 ms limit. Resolving all copies, layout and painting can still
cost more than editing a draft. Results depend on the number of positions,
hardware and browser load. The 100 KB sample had the largest variation in
start time. All measured targets passed on this host.

A separate Chromium probe using Playwright's `keyboard.insertText` with
1,500 paragraphs and 3,000 newlines took about 11 s in the note editor and
9 s in an empty HTML textarea. This probe measures bulk text insertion.
Native clipboard and mobile timings remain unmeasured. Use Markdown file
import for notes with thousands of lines. The performance suite uses
file import and excludes that initial step from the analysis figures.
