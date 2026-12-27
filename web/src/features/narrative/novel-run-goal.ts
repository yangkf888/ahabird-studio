export type NovelRunGoal = {
  version: 1;
  operation: "write" | "review" | "review_revise" | "replan";
  chapterRange: { startChapter: number; endChapter: number } | null;
  reviewPolicy: "none" | "report_only" | "revise_once";
  stopAfter: "bible" | "outline" | "chapter_plan" | "production" | "prose" | "memory" | "review" | "revision" | "verification";
};
