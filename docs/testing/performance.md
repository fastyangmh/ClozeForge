# Practice performance

For [#36](https://github.com/fastyangmh/ClozeForge/issues/36), run the
[local setup](../../README.md#local-development) and close busy applications.
`pnpm check` runs eight performance cases after the browser suite.
To repeat the measurement without other suites, run

```sh
pnpm build
pnpm test:performance
```

The command starts a local production preview on port 4173. One Playwright
worker runs desktop Chromium with isolated profiles. Lines beginning with
`PERF` give measurements in milliseconds. Failure of a timing or
correctness assertion fails the command. When investigating a regression,
save the values, device, browser, load and fixture size with the result.

## Measurements on 2026-12-31

Intel Core i9-13980HX, Ubuntu 24.04.3 x86-64 under WSL2, 32 logical CPUs,
31 GiB available to the VM, Node.js 24.24.0, Playwright 1.66.1 and headless
Chromium 161.0.8219.4 at 1280 × 720. No CPU throttling. Each size uses three
separate browser contexts. Each table cell with timings gives the median
and maximum in ms. The size tests use the median for the analysis, grading
and resume targets and check correctness and input handling on every run.
The bulk insertion, repeated Word and three rule cases each run once.
All eight cases passed.

| UTF-8 size | Distinct candidates | Items / positions |      Analysis |    Start to field |     Input |     Grading |   Full resume |
| ---------- | ------------------: | ----------------: | ------------: | ----------------: | --------: | ----------: | ------------: |
| 100 KB     |               1,016 |          20 / 519 | 541.6 / 542.2 |     792.1 / 799.9 | 1.1 / 1.1 |   5.8 / 5.9 | 322.1 / 339.0 |
| 500 KB     |               5,016 |           20 / 20 | 466.8 / 488.1 |     709.1 / 728.8 | 1.4 / 1.6 |  9.1 / 19.7 | 472.8 / 481.7 |
| 1 MB       |              10,016 |         500 / 500 | 849.4 / 918.2 | 1,396.9 / 1,451.3 | 1.7 / 2.1 | 18.4 / 18.7 | 754.0 / 764.1 |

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
  with a laid-out input, after import. Full resume starts at fresh navigation after
  pausing. It includes app startup, the IndexedDB read, automatically clicking
  Resume as soon as available and laying out the first answer. In the 1 MB
  case the medians were 278.7 ms to the click and 463.5 ms from there to the
  field. The test verifies a new page, the restored draft, the remaining
  fields and a 1,000 ms overall target.
- Input is the slowest of eight draft input events per run, from capture to
  bubbling. Grading includes the final input through the DOM change marking
  the answer correct. Both checks enforce 50 ms. Measurements exclude display
  refresh, OS input scheduling and completion of asynchronous disk writes.
- The [slow extraction check](../../test/performance/rules.spec.ts) uses a real
  expression in a disposable worker on a 100 KB note with a 45-byte prefix.
  From the rule start message to termination, Cancel took 20.9 ms and editing
  took 36.4 ms. The parent stopped an uninterrupted rule in 1,500.5 ms.
  The editor kept the new text and no partial practice opened.

## Observed limits

The same draft at 1,500 Occurrences took up to 92.7 ms per event before
the change. Updating only the field text, leaving the active selection in
place, reduced the largest observed time to 10.2 ms. The 500-copy case
peaked at 2.3 ms. Both cases check the other end of the document and enforce
the same 50 ms limit. Resolving all copies, layout and painting can still
cost more than editing a draft. Results depend on the number of positions,
hardware and browser load. The 100 KB sample had the largest variation in
start time. All measured targets passed on this host.

Run `pnpm test:performance bulk` to isolate the [bulk insertion probe](../../test/performance/bulk.spec.ts).
Using Playwright's `keyboard.insertText` with
1,500 paragraphs and 3,000 newlines took 11.1 s in the note editor and
8.7 s in an empty HTML textarea. This probe times the Playwright command
from the test process and checks text integrity and the next keystroke.
Native clipboard and mobile timings remain unmeasured. Use Markdown file
import for notes with thousands of lines. The three size tests use
file import and excludes that initial step from the analysis figures.
