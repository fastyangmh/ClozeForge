import type { Nodes } from "mdast";

type Destination = Extract<
  Nodes,
  { type: "link" | "linkReference" | "image" | "imageReference" }
>;

// A copied note has no trusted base URL. Never resolve its paths against the app.
export function destinations(tree: Nodes) {
  const definitions = new Map<string, string>();
  function collect(node: Nodes) {
    if (node.type === "definition" && !definitions.has(node.identifier))
      definitions.set(node.identifier, node.url);
    if ("children" in node) node.children.forEach(collect);
  }
  collect(tree);
  return (node: Destination) => {
    const value = "url" in node ? node.url : definitions.get(node.identifier);
    if (
      !value ||
      !/^https?:\/\/[^/]/i.test(value) ||
      /[\s\\\p{Cc}\p{Cf}]/u.test(value)
    )
      return;
    try {
      const url = new URL(value);
      if (!url.username && !url.password) return url;
    } catch {
      // Invalid destinations retain the visible Markdown label.
    }
  };
}
