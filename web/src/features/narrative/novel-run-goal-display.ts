import type { NovelRunGoal } from "./novel-run-goal";
export const novelStageLabel: Record<NovelRunGoal["stopAfter"], string> = { bible: "故事架构", outline: "故事总纲", chapter_plan: "章节细纲", production: "制作卡", prose: "正文", memory: "承接记忆", review: "审稿报告", revision: "修订候选", verification: "修订核验" };
export const novelGoalRangeLabel = (goal: NovelRunGoal) => !goal.chapterRange ? "全书基础" : goal.chapterRange.startChapter === goal.chapterRange.endChapter
  ? `第 ${goal.chapterRange.startChapter} 章` : `第 ${goal.chapterRange.startChapter}–${goal.chapterRange.endChapter} 章`;
export const novelGoalOperationLabel = (goal: NovelRunGoal) => ({ write: "写作", review: "只审稿", review_revise: "审稿与修订", replan: "重规划章节细纲" })[goal.operation];
export const singleChapterGoal = (chapterIndex: number, operation: NovelRunGoal["operation"], stopAfter: NovelRunGoal["stopAfter"]): NovelRunGoal => ({ version: 1, operation,
  chapterRange: { startChapter: chapterIndex, endChapter: chapterIndex }, reviewPolicy: operation === "review" ? "report_only" : operation === "review_revise" ? "revise_once" : "none", stopAfter });
