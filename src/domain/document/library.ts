import type { DrawSettings } from "../cloze/practice";
import type { Document } from "./document";

export type DocumentSummary = {
  id: string;
  versionId: string;
  name: string;
  favorite: boolean;
  createdAt: number;
  openedAt: number;
  sourceLength: number;
  excerpt: string;
  archivedKeys?: string[] | undefined;
  ignoredKeys?: string[] | undefined;
  draw?: DrawSettings | undefined;
};

export type TrashedDocument = DocumentSummary & { trashedAt: number };
export function describeDocument(entry: DocumentSummary) {
  return [entry.name, entry.excerpt, entry.id.slice(-6)].join(" · ");
}
export type DocumentCopy = { name: string; source: string };
export type ImportMatch =
  { kind: "exact"; id: string } | { kind: "name" | "source" | "new" | "both" };
export function importMatch({
  exactId,
  sameName,
  sameSource,
}: {
  exactId: string | undefined;
  sameName: boolean;
  sameSource: boolean;
}): ImportMatch {
  if (exactId) return { kind: "exact", id: exactId };
  if (sameName && sameSource) return { kind: "both" };
  if (sameName) return { kind: "name" };
  return { kind: sameSource ? "source" : "new" };
}

export interface LibraryStorage {
  match(copy: DocumentCopy): Promise<ImportMatch>;
  create(copy: DocumentCopy, draw?: DrawSettings): Promise<Document>;
  readDocument(id: string): Promise<Document>;
  open(id: string): Promise<Document>;
  list(): Promise<DocumentSummary[]>;
  rename(id: string, name: string): Promise<void>;
  setIgnored(id: string, key: string, ignored: boolean): Promise<void>;
  readIgnored(id: string): Promise<string[]>;
  favorite(id: string, value: boolean): Promise<void>;
}

export function pastedName(source: string) {
  return (
    source
      .trim()
      .split(/\r?\n/, 1)[0]!
      .replace(/^#{1,6}\s+/, "")
      .trim()
      .slice(0, 64) ||
    source.trim().slice(0, 64) ||
    "Markdown"
  );
}

export function sourceSummary(source: string) {
  return {
    sourceLength: source.length,
    excerpt: source.trim().slice(0, 48).replace(/\s+/g, " "),
  };
}
