# Keyboard and Chinese IME checks

Run `pnpm build` and `pnpm preview`. Open the local preview with a real
Traditional Chinese input method enabled. Use only synthetic notes.

## Manual IME check

1. Paste `快取 和 快取` and start Word practice with the default filters.
   Check for one Practice Item and two Occurrences, with no answer length.
2. Focus the second blank and compose 快取 using a native IME, such as
   Microsoft Bopomofo or macOS Zhuyin. Keep the candidate window open and
   change a candidate. Neither blank should resolve or report an error.
   The input must keep focus. Use Escape to cancel the composition.
3. Compose 快取 again. Use the IME's Enter key to select and commit a
   candidate. Only the committed answer should be checked. Both blanks
   should resolve together, and progress should increase once.
4. Replay the selection. Commit 快, then press Enter outside composition.
   Confirm one incorrect check. Continue typing 取 to resolve both blanks.
5. Repeat on a phone with the onscreen keyboard, then switch UI language.
   Check focus, input visibility above the keyboard and feedback placement.

## Navigation check

Paste the following ten distinct Words. There should be two Practice Items.
Compare the note and the exercise to identify the selected terms.

```text
快取 資料 系統 Redis Kafka MySQL Git Rust Nginx Java
```

Use Tab, Shift+Tab, Escape and the previous and next controls. Confirm partial
drafts survive navigation, Escape releases focus outside composition, and the
first correct answer advances to the remaining item without a mouse. Verify
the icons for pending, editing, incorrect and correct states.

## Evidence

Record the date, operating system, device, browser version, IME, UI language,
observed focus and error count, and pass or fail for each step. Report any
unexpected text transfer to the next field. Do not include private notes.

Real-device results are pending. The automated checks exercise synthetic DOM
events and Chromium composition via the DevTools Protocol. They cannot verify
native candidate windows or physical and onscreen keyboard behavior.

## Manual multiline, zoom and floating controls

1. Import a synthetic two-line paragraph containing `Redis 是` followed by
   `快取。`. Choose Sentence and start. Confirm Enter inserts a line break.
   Submit an incomplete answer with Ctrl+Enter or Cmd+Enter outside composition.
   Verify audible and visible error feedback, one recorded error and no loss
   of focus. Request a hint, then enter the entire sentence.
2. At normal and 200% browser zoom, navigate using only the keyboard. Test
   the first and last field, Tab, reverse Tab, Escape, hint, reveal, assessment,
   pause, resume, finish and retry. Check for a visible outline, no focus
   trap, announcements of the field name and outcome, and no page overflow.
3. On each phone, use a long note with blanks near both ends. Open the
   keyboard, expand and collapse the candidate row, rotate the screen, then
   move between blanks with the floating controls. The caret and current
   answer must remain above the keyboard and feedback. Verify each control
   can be tapped without inadvertently submitting another answer.
4. Run both locales, light and dark themes and reduced motion. Record the
   observations separately from the [automated matrix](browsers.md).

| Date    | Device, OS, browser | IME or screen reader | Locale, theme, zoom | Scenario | Observed focus and outcome | Result |
| ------- | ------------------- | -------------------- | ------------------- | -------- | -------------------------- | ------ |
| Pending |                     |                      |                     |          |                            |        |
