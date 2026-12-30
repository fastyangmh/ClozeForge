import type { Nodes, Root } from "mdast";

type Destination = Extract<
  Nodes,
  { type: "link" | "linkReference" | "image" | "imageReference" }
>;
export type WebDestination = Pick<URL, "href" | "host" | "protocol">;

// A copied note has no trusted base URL. Never resolve its paths against the app.
export function webDestination(value: string): WebDestination | undefined {
  if (!/^https?:\/\/[^/]/i.test(value) || /[\s\\\p{Cc}\p{Cf}]/u.test(value))
    return;
  try {
    const { username, password, href, host, protocol } = new URL(value);
    // Plain values survive the trip through the analysis worker and IndexedDB.
    if (!username && !password) return { href, host, protocol };
  } catch {
    // Invalid destinations retain the visible Markdown label.
  }
}

export function supportedImage(mime: string) {
  return /^image\/(png|jpeg|webp|gif|avif|bmp|apng)$/i.test(mime);
}

type Index = Map<string, WebDestination | undefined>;
export type DocumentTree = Root & { destinations?: Index };
export function indexDestinations(tree: Root): Index {
  const index: Index = new Map();
  function collect(node: Nodes) {
    if (
      node.type === "definition" ||
      node.type === "link" ||
      node.type === "image"
    ) {
      const key =
        node.type === "definition"
          ? "id:" + node.identifier
          : "url:" + node.url;
      if (!index.has(key)) index.set(key, webDestination(node.url));
    }
    if ("children" in node) node.children.forEach(collect);
  }
  collect(tree);
  return index;
}

export function destinations(tree: DocumentTree) {
  // Saved plans from before the index still use their original, immutable tree.
  let index = tree.destinations instanceof Map ? tree.destinations : undefined;
  return (node: Destination) => {
    index ??= indexDestinations(tree);
    return index.get(
      "url" in node ? "url:" + node.url : "id:" + node.identifier,
    );
  };
}
