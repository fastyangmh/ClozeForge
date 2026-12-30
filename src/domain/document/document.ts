import type { Nodes } from "mdast";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

export type DocumentVersion = Readonly<{
  documentId: string;
  revision: number;
  source: string;
}>;

export function createDocument(id: string, source: string) {
  const version: DocumentVersion = Object.freeze({
    documentId: id,
    revision: 1,
    source,
  });
  return { id, version };
}

export type Document = ReturnType<typeof createDocument>;

const markdown = unified()
  .use(remarkParse)
  .use(remarkFrontmatter)
  .use(remarkGfm)
  .use(remarkMath);

export function parseDocument(version: DocumentVersion) {
  return markdown.parse(version.source);
}

export function* prose(
  node: Nodes,
): Generator<{ nodeOffset: number; text: string }> {
  switch (node.type) {
    case "root":
    case "paragraph":
    case "strong":
    case "emphasis":
    case "list":
    case "listItem":
    case "blockquote":
    case "table":
    case "tableRow":
    case "tableCell":
      for (const child of node.children) yield* prose(child);
      break;
    case "text": {
      const nodeOffset = node.position?.start.offset;
      if (nodeOffset !== undefined) yield { nodeOffset, text: node.value };
    }
  }
}
