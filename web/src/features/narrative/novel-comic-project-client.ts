export type NovelComicChapterSelection = { chapterIndex: number; proseConfirmationId: string; artifactId: string; artifactRevisionId: string };
export type NovelComicScope = { version: 1; expectedDocumentStateVersion: number; chapters: NovelComicChapterSelection[] };
export type NovelComicTarget = { documentId: string; expectedDocumentStateVersion: number };
export type NovelComicTargetProject = { documentId: string; title: string; documentStateVersion: number;
  chapters: { chapterIndex: number; proseConfirmationId: string }[] };
export type NovelComicSourcePreview = { version: 1; sourceDocumentId: string; documentStateVersion: number; title: string;
  targets?: NovelComicTargetProject[];
  chapters: (NovelComicChapterSelection & { revisionNumber: number; title: string; characterCount: number; currentRevisionId: string; hasPendingEdit: boolean })[] };
