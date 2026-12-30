import type { Nodes, Text, Code, InlineCode } from "mdast";
import { Fragment, type ReactNode } from "react";

// Render only known elements. Imported HTML and destinations never become DOM props.
export function renderMarkdown(
  node: Nodes,
  text: (node: Text | Code | InlineCode) => ReactNode,
  taskLabel: string,
): ReactNode {
  const children =
    "children" in node &&
    node.children.map((child, index) => (
      <Fragment key={index}>{renderMarkdown(child, text, taskLabel)}</Fragment>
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
              aria-label={taskLabel}
              checked={node.checked}
              disabled
            />
          )}
          {children}
        </li>
      );
    case "table":
      return (
        <div className="overflow-x-auto">
          <table>
            <tbody>{children}</tbody>
          </table>
        </div>
      );
    case "tableRow":
      return <tr>{children}</tr>;
    case "tableCell":
      return <td className="border border-line px-3">{children}</td>;
    case "code":
      return (
        <pre className="overflow-x-auto rounded-lg bg-background p-3">
          <code>{text(node)}</code>
        </pre>
      );
    case "inlineCode":
      return <code>{text(node)}</code>;
    case "math":
    case "inlineMath":
    case "html":
      return node.value;
    case "image":
    case "imageReference":
      return node.alt;
    default:
      return children;
  }
}
