import type { Document } from "./document";

export type DocumentSummary = {
  id: string;
  versionId: string;
  name: string;
  favorite: boolean;
  createdAt: number;
  openedAt: number;
  sourceLength: number;
};

export type ImportMatch =
  { kind: "exact"; id: string } | { kind: "name" | "source" | "new" };
export interface LibraryStorage {
  match(name: string, source: string): Promise<ImportMatch>;
  create(name: string, source: string): Promise<Document>;
  open(id: string): Promise<Document>;
  list(): Promise<DocumentSummary[]>;
  rename(id: string, name: string): Promise<void>;
  favorite(id: string, value: boolean): Promise<void>;
}
