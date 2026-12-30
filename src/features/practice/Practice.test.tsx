import { pairedWords } from "../../../test/pairedWords";
// @vitest-environment jsdom
import { Database, LocalLibrary } from "../../infrastructure/database";
import { createWorkspace } from "../../app/workspace";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as random from "../../infrastructure/random";
import { afterEach, expect, test, vi } from "vitest";
import { beginPractice } from "./session";
import { Practice } from "./Practice";
import { createDocument } from "../../domain/document/document";
import { startPractice } from "../../domain/cloze/practice";
import { useLanguage, usePreferences } from "../../app/preferences";
import { App } from "../../app/App";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  usePreferences.setState(usePreferences.getInitialState());
  history.replaceState(null, "", "/");
});

test("an empty or excluded note stays in the Library with no session", async () => {
  const user = userEvent.setup();
  render(<App />);
  const start = screen.getByRole("button", { name: "Start practice" });
  expect(start).toHaveProperty("disabled", true);
  await user.click(screen.getByRole("textbox"));
  await user.paste("# Heading only");
  await user.click(start);
  expect((await screen.findByRole("alert")).textContent).toMatch(
    /no eligible words/i,
  );
  expect(screen.getByRole("heading", { name: "Library" })).toBeTruthy();
});

test("a learner retries a Word in its original Markdown context", async () => {
  const user = userEvent.setup();
  render(<App />);
  const source =
    "# Cache\n\nThe **Redis**.\n\n`6379`\n\n<img src='https://example.invalid/a' onerror='alert()'>";
  await user.click(screen.getByRole("textbox"));
  await user.paste(source);
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  const field = await screen.findByRole("textbox", { name: "Answer" });
  expect(screen.getByRole("heading", { name: "Cache" })).toBeTruthy();
  expect(screen.getByText("6379")).toBeTruthy();
  expect(screen.queryByRole("img")).toBeNull();
  await user.type(field, "red{Enter}");
  expect(screen.getByRole("status").textContent).toMatch(/try again/i);
  await user.clear(field);
  await user.type(field, "Redis{Enter}");
  expect(screen.getByRole("status").textContent).toMatch(/correct/i);
  expect(screen.getByText("Redis")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Toggle navigation" }));
  await user.click(screen.getByRole("link", { name: "Library" }));
  expect(
    await screen.findByRole("textbox", { name: "Markdown note" }),
  ).toHaveProperty("value", source);
});

test("practice keeps Markdown structure and treats links, images and code as inert context", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("textbox"));
  await user.paste(
    [
      "---",
      "title: Metadata",
      "---",
      "> *Redis*  ",
      "> ~~old~~",
      "",
      "- `example`",
      "",
      "1. [Docs](https://example.invalid)",
      "",
      "| The |",
      "| --- |",
      "| $x$ |",
      "",
      "---",
      "",
      "~~~js",
      "alert(1)",
      "~~~",
      "",
      "![local](private.jpg)",
    ].join("\n"),
  );
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  const article = await screen.findByRole("article");
  expect(article.textContent).not.toMatch(/Metadata|Redis/);
  expect(screen.getAllByRole("list")).toHaveLength(2);
  expect(screen.getByRole("table").textContent).toContain("x");
  expect(screen.getByRole("separator")).toBeTruthy();
  expect(screen.getByText("alert(1)")).toBeTruthy();
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.getByRole("textbox", { name: "Answer" })).toBeTruthy();
});

test("returning to the in-memory Practice Session keeps the outcome on its original version", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.type(screen.getByRole("textbox"), "Redis");
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  await user.type(
    await screen.findByRole("textbox", { name: "Answer" }),
    "Redis{Enter}",
  );
  await user.click(screen.getByRole("button", { name: "Toggle navigation" }));
  await user.click(screen.getByRole("link", { name: "Library" }));
  await user.clear(
    await screen.findByRole("textbox", { name: "Markdown note" }),
  );
  await user.type(screen.getByRole("textbox"), "Cache");
  await user.click(screen.getByRole("link", { name: "Practice" }));
  expect((await screen.findByRole("article")).textContent).toBe("Redis");
  expect(screen.getByRole("status").textContent).toBe("Correct!");
});

test("a checked task keeps its marker, protected code and heading while one cross-format Word is hidden", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("textbox"));
  await user.paste("# **Heading**\n\n- [x] Re**dis** `command`");
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  const article = await screen.findByRole("article");
  expect(screen.getByRole("checkbox")).toHaveProperty("checked", true);
  expect(screen.getByRole("checkbox")).toHaveProperty("disabled", true);
  expect(article.textContent).toContain("Heading");
  expect(article.textContent).toContain("command");
  expect(article.textContent).not.toMatch(/Re|dis/);
  await user.type(screen.getByRole("textbox"), "Redis{Enter}");
  expect(article.textContent).toContain("Redis");
});

test("choosing list code excludes the ordinary text in that same list", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("textbox"));
  await user.paste("- **Example** `Redis`\n\n# Protected");
  await user.click(screen.getByText("Markdown selection"));
  await user.click(screen.getByRole("checkbox", { name: "Bold and italic" }));
  await user.click(screen.getByRole("checkbox", { name: "Inline code" }));
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  const article = await screen.findByRole("article");
  expect(article.textContent).toContain("Example");
  expect(article.textContent).toContain("Protected");
  expect(article.textContent).not.toContain("Redis");
  await user.type(screen.getByRole("textbox"), "Redis{Enter}");
  expect(article.textContent).toContain("Redis");
});

test("a GFM table keeps its column headers, alignment and individual cells", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("textbox"));
  await user.paste("| `Field` | `Value` |\n| :--- | ---: |\n| Redis | 6379 |");
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  await screen.findByRole("table");
  expect(screen.getAllByRole("columnheader")).toHaveLength(2);
  expect(screen.getAllByRole("cell")).toHaveLength(2);
  expect(
    screen.getByRole("columnheader", { name: "Value" }).style.textAlign,
  ).toBe("right");
});

test("turning off only the Chinese stop words makes 的 eligible while 'the' stays visible", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.type(screen.getByRole("textbox"), "the 的");
  const start = screen.getByRole("button", { name: "Start practice" });
  await user.click(start);
  expect(await screen.findByRole("alert")).toBeTruthy();
  await user.click(screen.getByText("Word filters"));
  await user.click(
    screen.getByRole("checkbox", { name: "Skip common Chinese words" }),
  );
  await user.click(start);
  const article = await screen.findByRole("article");
  expect(article.textContent).toBe("the ");
  await user.type(screen.getByRole("textbox"), "的{Enter}");
  expect(article.textContent).toBe("the 的");
});

test("one draft and answer resolve every eligible Occurrence while heading and code remain visible", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("textbox"));
  await user.paste("# Kafka\n\nKafka and Kafka. **Kaf**ka.\n\n`Kafka`");
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  const article = await screen.findByRole("article");
  expect(screen.getByText("1 item")).toBeTruthy();
  expect(screen.getByText("3 positions")).toBeTruthy();
  const fields = screen.getAllByRole("textbox");
  expect(fields).toHaveLength(3);
  expect(article.textContent?.match(/Kafka/g)).toHaveLength(2);
  await user.type(fields[1]!, "Ka");
  expect(fields.map((field) => (field as HTMLInputElement).value)).toEqual([
    "Ka",
    "Ka",
    "Ka",
  ]);
  await user.keyboard("fka{Enter}");
  expect(screen.queryAllByRole("textbox")).toHaveLength(0);
  expect(article.textContent?.match(/Kafka/g)).toHaveLength(5);
  expect(article.querySelectorAll("h1 mark,code mark")).toHaveLength(0);
});

test("replay resets drafts on the saved selection and a fresh draw creates a new exercise", async () => {
  vi.spyOn(random, "practiceSeed")
    .mockReturnValueOnce(0)
    .mockReturnValueOnce(1);
  const user = userEvent.setup();
  render(<App />);
  await user.type(
    screen.getByRole("textbox"),
    "Redis Kafka MySQL Postgres Nginx Git Java Swift Scala Rust",
  );
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  const article = await screen.findByRole("article");
  const selected = article.textContent;
  expect(selected).not.toContain("Redis");
  expect(selected).toContain("Kafka");
  const fields = screen.getAllByRole("textbox");
  expect(fields).toHaveLength(2);
  await user.type(fields[1]!, "X");
  expect(fields[0]).toHaveProperty("value", "");
  await user.keyboard("{Enter}");
  expect(fields[0]?.getAttribute("aria-describedby")).toBeNull();
  expect(
    screen.getByRole("textbox", {
      name: "Answer 2",
      description: /try again/i,
    }),
  ).toBe(fields[1]);
  await user.click(fields[0]!);
  expect(
    screen.getByRole("textbox", {
      name: "Answer 2",
      description: /try again/i,
    }),
  ).toBe(fields[1]);
  vi.spyOn(window, "confirm").mockReturnValue(true);
  await user.click(screen.getByRole("button", { name: "Replay selection" }));
  expect(screen.getByRole("article").textContent).toEqual(selected);
  expect(screen.getByRole("textbox", { name: "Answer 2" })).toHaveProperty(
    "value",
    "",
  );
  await user.type(
    screen.getByRole("textbox", { name: "Answer 1" }),
    "new draft",
  );
  await user.click(screen.getByRole("button", { name: "Fresh draw" }));
  expect(screen.getByRole("textbox", { name: "Answer 1" })).toHaveProperty(
    "value",
    "",
  );
  expect(screen.getByText("2 items")).toBeTruthy();
  const fresh = screen.getByRole("article").textContent;
  expect(fresh).toContain("Redis");
  expect(fresh).not.toContain("Kafka");
});

async function twoItems() {
  vi.spyOn(random, "practiceSeed").mockReturnValue(0);
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("textbox"));
  await user.paste(
    "Redis Kafka 快取 MySQL Git Rust Nginx Vim Swift Java\n\nRedis",
  );
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  const [first, second, repeat] = await screen.findAllByRole("textbox", {
    name: /^Answer \d+$/,
  });
  if (!first || !second || !repeat) throw new Error("Missing Occurrence");
  return { user, first, second, repeat };
}

test("accepted input advances to the next pending Practice Item and resolves repeated Occurrences", async () => {
  const { user, first, second, repeat } = await twoItems();
  await user.type(repeat, "Red");
  expect(first).toHaveProperty("value", "Red");
  expect(repeat.getAttribute("aria-invalid")).toBe("false");
  await user.keyboard("is");
  expect(document.activeElement).toBe(second);
  expect(screen.getAllByRole("textbox")).toHaveLength(1);
  expect(screen.getByRole("progressbar")).toHaveProperty("value", 1);
});

test("a Chinese IME can replace a matching candidate and commit it before focus moves", async () => {
  const { user, first, second } = await twoItems();
  await user.click(second);
  fireEvent.compositionStart(second);
  fireEvent.input(second, { target: { value: "快取" }, isComposing: true });
  expect(second.isConnected).toBe(true);
  expect(screen.getByRole("button", { name: "Check answer" })).toHaveProperty(
    "disabled",
    true,
  );
  fireEvent.input(second, { target: { value: "快" }, isComposing: true });
  fireEvent.keyDown(second, { key: "Enter", isComposing: true, keyCode: 229 });
  expect(second.getAttribute("aria-invalid")).toBe("false");
  expect(document.activeElement).toBe(second);
  fireEvent.input(second, { target: { value: "快取" }, isComposing: true });
  fireEvent.compositionEnd(second, { data: "快取" });
  expect(second.isConnected).toBe(false);
  expect(document.activeElement).toBe(first);
});

test("Tab skips repeated Occurrences, Shift+Tab backtracks, and Escape releases focus without checking a draft", async () => {
  const { user, first, second, repeat } = await twoItems();
  await user.type(first, "Re");
  await user.tab();
  expect(document.activeElement).toBe(second);
  await user.tab({ shift: true });
  expect(document.activeElement).toBe(first);
  await user.keyboard("{Escape}");
  expect(document.activeElement).toBe(document.body);
  expect(first.getAttribute("aria-invalid")).toBe("false");
  await user.click(repeat);
  await user.tab();
  expect(document.activeElement).toBe(second);
  expect(repeat).toHaveProperty("value", "Re");
  await user.tab();
  expect(document.activeElement).not.toBe(repeat);
});

test("only explicit checks count errors, repeated retries and floating navigation preserve drafts", async () => {
  const { user, first, second, repeat } = await twoItems();
  await user.type(first, "R");
  expect(screen.queryByText(/incorrect checks/i)).toBeNull();
  await user.keyboard("{Enter}{Enter}");
  await user.click(screen.getByRole("button", { name: "Check answer" }));
  expect(screen.getByText("Incorrect checks 3")).toBeTruthy();
  expect(repeat.getAttribute("aria-invalid")).toBe("true");
  await user.click(screen.getByRole("button", { name: "Next item" }));
  expect(document.activeElement).toBe(second);
  expect(screen.queryByText(/incorrect checks/i)).toBeNull();
  await user.click(screen.getByRole("button", { name: "Previous item" }));
  expect(document.activeElement).toBe(first);
  expect(first).toHaveProperty("value", "R");
  await user.keyboard("edis");
  expect(screen.getByRole("progressbar")).toHaveProperty("value", 1);
  await user.type(second, "快取");
  expect(screen.getByRole("progressbar")).toHaveProperty("value", 2);
  expect(screen.getByRole("status").textContent).toBe("Correct!");
});

test("strict matching overrides tolerances for inline and explicit checks, including replay and fresh draw", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.type(screen.getByRole("textbox"), "Kafka");
  await user.click(screen.getByText("Answer matching"));
  const strict = screen.getByRole("checkbox", { name: "Strict matching" });
  expect(strict).toHaveProperty("checked", false);
  await user.click(strict);
  expect(
    (
      screen.getByRole("checkbox", { name: "Ignore case" }) as HTMLInputElement
    ).matches(":disabled"),
  ).toBe(true);
  vi.spyOn(window, "confirm").mockReturnValue(true);
  for (const action of ["Start practice", "Replay selection", "Fresh draw"]) {
    await user.click(screen.getByRole("button", { name: action }));
    const field = await screen.findByRole("textbox", { name: "Answer" });
    await user.type(field, "kafka{Enter}");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    await user.clear(field);
    await user.type(field, "Kafka");
    expect(screen.getByRole("status").textContent).toBe("Correct!");
  }
});

test("a hint beside a repeated blank keeps focus and the full draft while the keyboard advances only the clue", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.type(screen.getByRole("textbox"), "Consumer Consumer");
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  const [first, second] = await screen.findAllByRole("textbox", {
    name: "Answer",
  });
  const hints = screen.getAllByRole("button", { name: "Hint" });
  await user.type(second!, "Co");
  await user.click(hints[1]!);
  expect(document.activeElement).toBe(second);
  expect(screen.getAllByText("________")).toHaveLength(2);
  await user.keyboard("{Alt>}h{/Alt}");
  expect(screen.getAllByText("C_______")).toHaveLength(2);
  expect(first).toHaveProperty("value", "Co");
  expect(second).toHaveProperty("value", "Co");
  expect(screen.getByRole("progressbar")).toHaveProperty("value", 0);
  expect(screen.getByRole("status").textContent).not.toMatch(/incorrect/i);
  await user.keyboard("nsumer");
  expect(screen.getByRole("status").textContent).toMatch(/assisted/i);
  expect(screen.getByRole("progressbar")).toHaveProperty("value", 1);
  expect(screen.queryByRole("button", { name: "Hint" })).toBeNull();
});

test("a native dead key on the H key and IME composition do not request a hint", async () => {
  const { user, first } = await twoItems();
  await user.click(first);
  expect(
    fireEvent.keyDown(first, { key: "Dead", code: "KeyH", altKey: true }),
  ).toBe(true);
  expect(
    fireEvent.keyDown(first, {
      key: "h",
      code: "KeyH",
      altKey: true,
      isComposing: true,
    }),
  ).toBe(true);
  await user.type(first, "Redis");
  expect(screen.queryByLabelText("Correct! Assisted recall.")).toBeNull();
});

test("a short Word distinguishes the number of Hint Events from the highest level", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.type(screen.getByRole("textbox"), "API");
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  const hint = await screen.findByRole("button", { name: "Hint" });
  for (let n = 0; n < 3; n++) await user.click(hint);
  expect(hint).toHaveProperty("disabled", true);
  expect(screen.getByText("3 characters · Hints 3 · Level 4")).toBeTruthy();
});

test("revealing an unanswered item restores every eligible Occurrence and offers a keyboard assessment", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("textbox"));
  await user.paste("Re**dis** and Redis");
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  const [first] = await screen.findAllByRole("textbox", { name: "Answer" });
  await user.click(first!);
  await user.keyboard("{Alt>}r{/Alt}");
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByRole("article").textContent?.match(/Redis/g)).toHaveLength(
    2,
  );
  expect(screen.getByRole("status").textContent).toBe("Forgotten");
  expect(screen.getByRole("progressbar")).toHaveProperty("value", 1);
  const action = screen.getByRole("button", { name: "Mark my answer correct" });
  expect(document.activeElement).toBe(action);
  await user.keyboard("{Enter}");
  expect(screen.getByRole("status").textContent).toBe("Self-assessed correct");
  expect(
    screen.queryByRole("button", { name: "Mark my answer correct" }),
  ).toBeNull();
  expect(screen.getByRole("progressbar")).toHaveProperty("value", 1);
});

test("leaving Practice while typing stops the item timer and retains the draft", async () => {
  let at = 0;
  const user = userEvent.setup();
  const session = beginPractice(
    startPractice(createDocument("note", "Redis"), 0)!,
    () => at,
  );
  const workspace = createWorkspace();
  function Screen() {
    return (
      <Practice
        references={workspace.references}
        prepareDraw={workspace.prepareDraw}
        session={session}
        t={useLanguage()}
        onStart={vi.fn()}
      />
    );
  }
  const view = render(<Screen />);
  await user.type(screen.getByRole("textbox"), "Re");
  at = 200;
  view.unmount();
  at = 5000;
  render(<Screen />);
  const field = screen.getByRole("textbox");
  expect(field).toHaveProperty("value", "Re");
  await user.click(field);
  at += 300;
  await user.keyboard("dis");
  expect(session.items[0]!.progress.getState().durationMs).toBe(500);
});

async function startWithDraft(user: ReturnType<typeof userEvent.setup>) {
  render(<App />);
  await user.type(screen.getByRole("textbox"), "Redis");
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  await user.type(await screen.findByRole("textbox", { name: "Answer" }), "Re");
}

test("pausing keeps a draft and cancelling discard protects it before a confirmed discard clears it", async () => {
  const user = userEvent.setup();
  const confirm = vi
    .spyOn(window, "confirm")
    .mockReturnValueOnce(false)
    .mockReturnValueOnce(true);
  await startWithDraft(user);
  await user.click(screen.getByRole("button", { name: "Pause" }));
  expect(screen.queryByRole("textbox")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Discard" }));
  await user.click(screen.getByRole("button", { name: "Resume" }));
  expect(screen.getByRole("textbox")).toHaveProperty("value", "Re");
  await user.click(screen.getByRole("button", { name: "Discard" }));
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(
    await screen.findByRole("textbox", { name: "Markdown note" }),
  ).toHaveProperty("value", "Redis");
  await user.click(screen.getByRole("link", { name: "Practice Report" }));
  expect(
    await screen.findByText("Finish a practice session to see your report."),
  ).toBeTruthy();
});

test("starting over asks before replacing an ongoing Practice Session", async () => {
  const user = userEvent.setup();
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  await startWithDraft(user);
  await user.click(screen.getByRole("button", { name: "Replay selection" }));
  expect(confirm).toHaveBeenCalledOnce();
  expect(screen.getByRole("textbox")).toHaveProperty("value", "Re");
});

test("early finish reports Forgotten separately from Unanswered and excludes unfinished hints", async () => {
  const { user, first, second } = await twoItems();
  await user.click(first);
  await user.keyboard("{Alt>}r{/Alt}");
  await user.click(second);
  await user.keyboard("{Alt>}h{/Alt}");
  await user.click(screen.getByRole("button", { name: "Finish practice" }));
  await screen.findByRole("heading", { name: "Practice Report" });
  expect(await screen.findByText("50%")).toBeTruthy();
  expect(screen.getByText("Unanswered 1")).toBeTruthy();
  expect(screen.getByText("Redis")).toBeTruthy();
  expect(screen.getByText("Forgetting count 1")).toBeTruthy();
  expect(screen.getByText("Hint usage").nextElementSibling?.textContent).toBe(
    "0%",
  );
  expect(
    screen.getByText("Forgotten", { selector: "dt" }).nextElementSibling
      ?.textContent,
  ).toBe("100%");
  expect(
    screen.getByText("Independent recall").nextElementSibling?.textContent,
  ).toBe("0%");
});

test("discarding an old version leaves the current Library note unchanged", async () => {
  const user = userEvent.setup();
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<App />);
  await user.type(screen.getByRole("textbox"), "Redis");
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  await screen.findByRole("article");
  await user.click(screen.getByRole("button", { name: "Toggle navigation" }));
  await user.click(screen.getByRole("link", { name: "Library" }));
  const field = await screen.findByRole("textbox", { name: "Markdown note" });
  await user.clear(field);
  await user.type(field, "Kafka");
  await user.click(screen.getByRole("link", { name: "Practice" }));
  await user.click(await screen.findByRole("button", { name: "Discard" }));
  expect(
    await screen.findByRole("textbox", { name: "Markdown note" }),
  ).toHaveProperty("value", "Kafka");
  expect(confirm).toHaveBeenCalledWith(
    expect.stringContaining("current Library note"),
  );
});

test("a corrected self-assessment and an unanswered item do not offer a Retry Round", async () => {
  const { user, first } = await twoItems();
  await user.click(first);
  await user.keyboard("{Alt>}r{/Alt}{Enter}");
  await user.click(screen.getByRole("button", { name: "Finish practice" }));
  await screen.findByRole("heading", { name: "Practice Report" });
  expect(await screen.findByText("First-pass forgotten 0")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Retry/ })).toBeNull();
});

test("revisiting the report keeps the open Retry Round and discarding it returns to the first pass", async () => {
  const user = userEvent.setup();
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  await startWithDraft(user);
  await user.keyboard("{Alt>}r{/Alt}");
  const press = async (name: string) =>
    user.click(await screen.findByRole("button", { name }));
  await press("Finish practice");
  await press("Retry forgotten items");
  await user.type(
    await screen.findByRole("textbox", { name: "Answer" }),
    "Red",
  );
  await press("Toggle navigation");
  await user.click(screen.getByRole("link", { name: "Practice Report" }));
  await press("Continue retry round");
  expect(await screen.findByRole("textbox", { name: "Answer" })).toHaveProperty(
    "value",
    "Red",
  );
  expect(confirm).not.toHaveBeenCalled();
  await press("Discard");
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining("retry round"));
  expect(await screen.findByText("Retry rounds 0")).toBeTruthy();
  expect(screen.getByText("Forgetting count 1")).toBeTruthy();
});

test("Document history shows the selected Document's cumulative forgetting even after a recovery", async () => {
  const user = userEvent.setup();
  await startWithDraft(user);
  await user.keyboard("{Alt>}r{/Alt}");
  const press = async (name: string) =>
    user.click(await screen.findByRole("button", { name }));
  await press("Finish practice");
  await press("Retry forgotten items");
  await user.type(
    await screen.findByRole("textbox", { name: "Answer" }),
    "Redis",
  );
  await press("Finish round");
  await user.click(
    await screen.findByRole("link", { name: "Document history" }),
  );
  const history = await screen.findByRole("region", {
    name: "Practice history",
  });
  expect(history.textContent).toContain("Retry rounds 1");
  expect(history.textContent).toContain("Recovered 1");
  expect(history.textContent).toContain("Independent recall 0%");
  expect(screen.getByText("Forgetting count 1")).toBeTruthy();
});

test("a failed settlement keeps its recovery notice without hiding a later committed report", async () => {
  const db = new Database("report-recovery");
  const storage = new LocalLibrary(db);
  const workspace = createWorkspace(storage);
  const doc = await storage.create({ name: "a", source: "Redis" });
  const plan = startPractice(doc, 0)!;
  const first = workspace.practice.start(plan);
  await workspace.practice.saved();
  vi.spyOn(storage, "writePractice").mockRejectedValueOnce(new Error("full"));
  first.finish();
  await workspace.practice.saved();
  const second = workspace.practice.start(plan);
  second.reveal(second.items[0]!);
  second.finish();
  await workspace.practice.saved();
  history.replaceState(null, "", "#/report");
  render(<App initialWorkspace={workspace} />);
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Retry forgotten items" }),
  ).toBeTruthy();
  await db.delete();
});
test("Custom Only hides eligible delimiters, preserves literal code and resolves every marked Occurrence in place", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("radio", { name: "Custom only" }));
  await user.click(screen.getByRole("textbox"));
  await user.paste(
    "A {{  **data** base }} or {{data base}}. `{{code}}` {{the}}",
  );
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  const article = await screen.findByRole("article");
  expect(article.textContent).toBe("A  or . {{code}} ");
  expect(screen.getByText("2 items")).toBeTruthy();
  expect(screen.getByText("3 positions")).toBeTruthy();
  const first = screen.getAllByRole("textbox", { name: "Answer 1" })[0]!;
  await user.type(first, "data base");
  expect(article.textContent).toBe("A data base or data base. {{code}} ");
  expect(article.querySelector("strong")?.textContent).toBe("data");
  await user.keyboard("the");
  expect(article.textContent).toBe("A data base or data base. {{code}} the");
});

test("turning off template parsing keeps literal braces in Mixed practice", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("radio", { name: "Mixed" }));
  await user.click(screen.getByRole("checkbox", { name: /Recognize/ }));
  await user.click(screen.getByRole("textbox"));
  await user.paste("{{Redis}}");
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  const article = await screen.findByRole("article");
  expect(article.textContent).toBe("{{}}");
  await user.type(screen.getByRole("textbox"), "Redis");
  expect(article.textContent).toBe("{{Redis}}");
});

test("Mixed keyboard guidance follows the focused Custom or Word input", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("radio", { name: "Mixed" }));
  await user.click(screen.getByRole("textbox"));
  await user.paste(
    "{{key phrase}} Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota",
  );
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  const first = await screen.findByRole("textbox", { name: "Answer 1" });
  await user.click(first);
  expect(screen.getByText(/Enter adds a line/)).toBeTruthy();
  await user.tab();
  expect(screen.getByRole("textbox", { name: "Answer 2" })).toBe(
    document.activeElement,
  );
  expect(screen.queryByText(/Enter adds a line/)).toBeNull();
  expect(screen.getByText("Enter checks your answer.")).toBeTruthy();
});
test("a learner requesting 50 items sees why 37 fit and can start a new Practice Session with All", async () => {
  const user = userEvent.setup();
  render(<App />);
  const note = pairedWords;
  await user.click(screen.getByRole("textbox"));
  await user.paste(note);
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Question amount" }),
    "count",
  );
  const value = screen.getByRole("spinbutton", { name: "Item count" });
  await user.clear(value);
  await user.type(value, "50");
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  expect(await screen.findByText("37 items")).toBeTruthy();
  expect(screen.getByText(/37 of 50 items/).textContent).toMatch(/context/i);
  expect(screen.getAllByRole("textbox")).toHaveLength(37);
  vi.spyOn(window, "confirm").mockReturnValue(true);
  await user.click(screen.getByRole("button", { name: "Discard" }));
  await user.selectOptions(
    await screen.findByRole("combobox", { name: "Question amount" }),
    "all",
  );
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  expect(await screen.findByText("74 items")).toBeTruthy();
  expect(screen.getAllByRole("textbox")).toHaveLength(74);
});

test("invalid amounts cannot start a Practice Session", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.type(screen.getByRole("textbox"), "Postgres");
  const value = screen.getByRole("spinbutton", { name: "Percentage" });
  for (const invalid of ["0", "101", "7.5"]) {
    await user.clear(value);
    await user.type(value, invalid);
    expect(
      screen.getByRole("button", { name: "Start practice" }),
    ).toHaveProperty("disabled", true);
  }
  await user.clear(value);
  await user.type(value, "1");
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  expect(await screen.findByRole("article")).toBeTruthy();
});

test("safe destinations keep context and wait for a learner decision per reference", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("textbox"));
  await user.paste(
    [
      "Redis",
      "![Diagram][figure] ![Copy][figure]",
      "[**Guide**][read]",
      "[Unsafe](javascript:void) ![Unsupported](data:,text)",
      "[Relative](/local) ![Private](file:///local.jpg)",
      "",
      "[figure]: https://images.example.invalid/cache.png",
      "[read]: https://docs.example.invalid/guide",
    ].join("\n"),
  );
  await user.click(screen.getByRole("button", { name: "Start practice" }));
  const article = await screen.findByRole("article");
  expect(article.querySelector("a,img,script,iframe,object")).toBeNull();
  expect(article.textContent).toMatch(/Unsafe.*Unsupported/);
  expect(screen.getAllByRole("button", { name: /Load image/ })).toHaveLength(2);
  const image = screen.getByRole("button", {
    name: /Load image · images\.example\.invalid.*Diagram/,
  });
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  const fetchImage = vi.spyOn(globalThis, "fetch");
  await user.click(image);
  expect(confirm.mock.calls[0]?.[0]).toContain(
    "https://images.example.invalid/cache.png",
  );
  expect(fetchImage).not.toHaveBeenCalled();
  const external = screen.getByRole("button", {
    name: /Open link.*docs\.example\.invalid/,
  });
  expect(screen.getAllByRole("button", { name: /Open link/ })).toHaveLength(1);
  await user.click(external);
  expect(open).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);
  await user.click(external);
  expect(confirm.mock.calls.at(-1)?.[0]).toContain(
    "https://docs.example.invalid/guide",
  );
  expect(open).toHaveBeenCalledExactlyOnceWith(
    "https://docs.example.invalid/guide",
    "_blank",
    "noopener,noreferrer",
  );
});

test("private paste and editing fields turn off automatic spellchecking and form completion", async () => {
  const user = userEvent.setup();
  render(<App />);
  const paste = screen.getByRole("textbox");
  await user.type(paste, "Redis");
  await user.click(screen.getByRole("button", { name: "Save note" }));
  await user.click(await screen.findByRole("link", { name: "Open document" }));
  await user.click(
    await screen.findByRole("button", { name: "Edit Markdown" }),
  );
  for (const field of [
    paste,
    await screen.findByRole("textbox", { name: "Document source" }),
  ]) {
    expect(field.getAttribute("spellcheck")).toBe("false");
    expect(field.getAttribute("autocomplete")).toBe("off");
  }
});
