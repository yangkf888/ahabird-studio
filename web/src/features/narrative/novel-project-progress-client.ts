import type { NovelRunGoal } from "./novel-run-goal";

export type NovelProjectProgress = {
  version: 1; documentId: string; goal: NovelRunGoal | null;
  status: "ready" | "waiting_task" | "awaiting_adoption" | "blocked" | "complete"; chapterIndex: number | null;
  nextAction: null | { kind: "generate" | "observe" | "adopt" | "read"; tool: string; input: Record<string, unknown>; message: string; taskId?: string; artifactRefs?: { artifactId: string; revisionId: string }[] };
  blockers: { code: string; message: string }[];
  sources: { canvasStateVersion: number; inputRevisionId: string | null; bibleConfirmationId: string | null; outlineConfirmationId: string | null; planRevisionId: string | null;
    productionConfirmationId?: string | null; proseConfirmationId?: string | null; proseRevisionId?: string | null; memoryConfirmationId?: string | null };
  suggestedGoal?: NovelRunGoal;
};
