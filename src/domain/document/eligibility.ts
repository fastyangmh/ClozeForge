import type { Nodes, Root } from "mdast";

export const defaultEligibility = {
  paragraph: true,
  list: true,
  quote: true,
  cell: true,
  heading: false,
  code: false,
  plain: true,
  emphasis: true,
  inlineCode: false,
  link: false,
  deleted: false,
};
export type Eligibility = typeof defaultEligibility;
export type TextSpan = { nodeOffset: number; start: number; end: number };
type Run = { text: string; parts: (TextSpan & { runStart: number })[] };

// Keep positions in decoded text relative to the mdast leaf that owns them.
// Only adjacent, permitted leaves in the same block share a run.
export function eligibleRuns(tree: Root, settings: Eligibility): Run[] {
  const runs: Run[] = [];
  let current: Run | undefined;

  function append(
    node: Extract<Nodes, { type: "text" | "code" | "inlineCode" }>,
  ) {
    const nodeOffset = node.position?.start.offset;
    if (nodeOffset === undefined) return;
    if (!current) {
      current = { text: "", parts: [] };
      runs.push(current);
    }
    current.parts.push({
      nodeOffset,
      runStart: current.text.length,
      start: 0,
      end: node.value.length,
    });
    current.text += node.value;
  }

  function visit(node: Nodes, container = false, styled = false): void {
    switch (node.type) {
      case "root":
      case "listItem":
      case "table":
      case "tableRow":
        for (const child of node.children) visit(child, container);
        return;
      case "list":
      case "blockquote":
        if (node.type === "list" ? settings.list : settings.quote)
          for (const child of node.children) visit(child, true);
        return;
      case "paragraph":
      case "heading":
      case "tableCell": {
        current = undefined;
        const allowed =
          node.type === "paragraph"
            ? container || settings.paragraph
            : node.type === "heading"
              ? settings.heading
              : settings.cell;
        if (allowed) for (const child of node.children) visit(child);
        current = undefined;
        return;
      }
      case "emphasis":
      case "strong":
      case "delete":
      case "link":
      case "linkReference": {
        const allowed =
          node.type === "delete"
            ? settings.deleted
            : node.type === "strong" || node.type === "emphasis"
              ? settings.emphasis
              : settings.link;
        if (allowed)
          for (const child of node.children) visit(child, false, true);
        else current = undefined;
        return;
      }
      case "code":
      case "inlineCode":
        current = undefined;
        if (settings[node.type]) append(node);
        current = undefined;
        return;
      case "text":
        if (styled || settings.plain) append(node);
        else current = undefined;
        return;
      default:
        current = undefined;
    }
  }

  visit(tree);
  return runs.flatMap(withoutDestinations);
}

function sliceRun(run: Run, from: number, to: number): Run {
  const parts: Run["parts"] = [];
  for (const part of run.parts) {
    if (part.runStart >= to) break;
    const start = part.start + Math.max(0, from - part.runStart);
    const end = Math.min(part.end, part.start + to - part.runStart);
    if (start < end)
      parts.push({
        nodeOffset: part.nodeOffset,
        start,
        end,
        runStart: Math.max(0, part.runStart - from),
      });
  }
  return { text: run.text.slice(from, to), parts };
}

function withoutDestinations(run: Run) {
  const destinations =
    /(?:[a-z][a-z\d+.-]{0,30}:\/\/|\/\/|www\.|mailto:|data:|javascript:)[^\s<>]+|[\w.%+-]{1,64}@[\w.-]+/gi;
  let start = 0;
  const result: Run[] = [];
  for (const match of run.text.matchAll(destinations)) {
    if (match.index > start) result.push(sliceRun(run, start, match.index));
    start = match.index + match[0].length;
  }
  if (!start) return [run];
  if (start < run.text.length)
    result.push(sliceRun(run, start, run.text.length));
  return result;
}

export function mapOccurrence(run: Run, from: number, to: number) {
  const spans = sliceRun(run, from, to).parts.map(
    ({ nodeOffset, start, end }) => ({ nodeOffset, start, end }),
  );
  return { spans };
}
