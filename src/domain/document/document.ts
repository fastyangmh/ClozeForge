import type { Nodes } from "mdast";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

export type DocumentVersion = Readonly<{
  id: string;
  documentId: string;
  revision: number;
  source: string;
}>;

export function createDocument(
  id: string,
  source: string,
  versionId = id + "@1",
) {
  const version: DocumentVersion = Object.freeze({
    id: versionId,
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
  const tree = markdown.parse(version.source);
  normalizeTables(tree);
  return tree;
}

// remark retains ragged rows. GFM renders exactly as many cells as the header declares.
function normalizeTables(node: Nodes) {
  if (node.type === "table") {
    const width = node.children[0]?.children.length ?? 0;
    for (const row of node.children) {
      row.children = row.children.slice(0, width);
      while (row.children.length < width)
        row.children.push({ type: "tableCell", children: [] });
    }
  } else if ("children" in node) node.children.forEach(normalizeTables);
}
