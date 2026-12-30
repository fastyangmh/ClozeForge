import type { Workspace } from "../../app/workspace";
import type { Nodes, Text, Code, InlineCode } from "mdast";
import { Fragment, type ReactNode } from "react";

import type { Labels } from "../../app/preferences";
import {
  destinations,
  type DocumentTree,
} from "../../domain/document/destinations";
import { ExternalReference, ReferenceImage } from "./Reference";

// Render only known elements. Imported HTML remains text.
export function renderMarkdown(
  tree: DocumentTree,
  text: (node: Text | Code | InlineCode) => ReactNode,
  t: Labels,
  references: Workspace["references"],
): ReactNode {
  const resolve = destinations(tree);
  return render(tree);
  function render(node: Nodes): ReactNode {
    if (node.type === "table") {
      const rows = node.children.map((row, rowIndex) => {
        const Cell = rowIndex === 0 ? "th" : "td";
        return (
          <tr key={rowIndex}>
            {row.children.map((cell, index) => (
              <Cell
                key={index}
                className="border border-line px-3"
                style={{ textAlign: node.align?.[index] ?? "start" }}
              >
                {render(cell)}
              </Cell>
            ))}
          </tr>
        );
      });
      return (
        <div
          tabIndex={0}
          role="region"
          aria-label={t.cell}
          className="overflow-x-auto"
        >
          <table>
            <thead>{rows[0]}</thead>
            <tbody>{rows.slice(1)}</tbody>
          </table>
        </div>
      );
    }
    const children =
      "children" in node &&
      node.children.map((child, index) => (
        <Fragment key={index}>{render(child)}</Fragment>
      ));
    switch (node.type) {
      case "text":
        return text(node);
      case "paragraph":
        return <p className="in-[li]:first-of-type:inline">{children}</p>;
      case "heading": {
        const Tag = `h${node.depth}` as const;
        return <Tag className="text-xl font-semibold">{children}</Tag>;
      }
      case "strong":
        return <strong>{children}</strong>;
      case "emphasis":
        return <em>{children}</em>;
      case "delete":
        return <del>{children}</del>;
      case "break":
        return <br />;
      case "thematicBreak":
        return <hr />;
      case "blockquote":
        return (
          <blockquote className="border-l-4 border-line pl-4">
            {children}
          </blockquote>
        );
      case "list":
        return node.ordered ? (
          <ol start={node.start ?? 1} className="list-decimal pl-6">
            {children}
          </ol>
        ) : (
          <ul className="list-disc pl-6">{children}</ul>
        );
      case "listItem":
        return (
          <li className={node.checked != null ? "list-none" : undefined}>
            {node.checked != null && (
              <input
                className="mr-2"
                type="checkbox"
                aria-label={t.task}
                checked={node.checked}
                disabled
              />
            )}
            {children}
          </li>
        );
      case "code":
        return (
          <pre
            tabIndex={0}
            role="region"
            aria-label={t.code}
            className="overflow-x-auto rounded-lg bg-background p-3"
          >
            <code>{text(node)}</code>
          </pre>
        );
      case "inlineCode":
        return <code>{text(node)}</code>;
      case "math":
      case "inlineMath":
      case "html":
        return node.value;
      case "link":
      case "linkReference": {
        const url = resolve(node);
        return (
          <>
            {children}
            {url && (
              <ExternalReference
                references={references}
                url={url}
                t={t.reference}
              />
            )}
          </>
        );
      }
      case "image":
      case "imageReference": {
        const url = resolve(node);
        const alt = node.alt?.trim() || t.reference.image;
        return url ? (
          <ReferenceImage
            references={references}
            key={url.href}
            url={url}
            alt={alt}
            t={t.reference}
          />
        ) : (
          <span className="text-muted">
            [{alt} · {t.reference.blocked}]
          </span>
        );
      }
      default:
        return children;
    }
  }
}
