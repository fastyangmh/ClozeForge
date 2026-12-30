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

export function reviseDocument(
  base: DocumentVersion,
  source: string,
  id: string,
): DocumentVersion {
  if (base.source === source) return base;
  return Object.freeze({
    id,
    documentId: base.documentId,
    revision: base.revision + 1,
    source,
  });
}

// The first id is the latest revision. Referenced revisions never consume the
// five places reserved for other recent edits.
export const otherVersionLimit = 5;
export function obsoleteVersions(
  newestFirst: readonly string[],
  referenced: ReadonlySet<string>,
) {
  return newestFirst
    .slice(1)
    .filter((id) => !referenced.has(id))
    .slice(otherVersionLimit);
}
export type RevisionPreview = {
  retained: number;
  added: number;
  removed: number;
  uncertain: number;
  archivedKeys: string[];
};
export type ProposedRevision = RevisionPreview & {
  versionId: string;
  documentId: string;
  source: string;
};
export function matchesRevision(
  preview: ProposedRevision | undefined,
  base: Pick<DocumentVersion, "documentId" | "id">,
  source: string,
) {
  return (
    preview?.documentId === base.documentId &&
    preview.versionId === base.id &&
    preview.source === source
  );
}
