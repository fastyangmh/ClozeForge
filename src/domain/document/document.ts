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
