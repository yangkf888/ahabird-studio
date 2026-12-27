import { ArrowRight, Check, Clock3, RefreshCw } from "lucide-react";
import type { NovelProjectProgress } from "./novel-project-progress-client";
import type { NovelRunGoal } from "./novel-run-goal";
import { novelGoalRangeLabel, novelStageLabel, singleChapterGoal } from "./novel-run-goal-display";
import "./novel-workbench.css";

const actionLabels: Record<string, string> = { generate_novel_bible: "生成故事架构", generate_novel_outline: "生成故事总纲", generate_novel_chapter_batch: "规划本章细纲",
  generate_novel_chapter_production: "准备本章制作卡", generate_novel_chapter_prose: "撰写本章正文", generate_novel_chapter_memory: "整理本章承接记忆", generate_novel_chapter_review: "审稿本章", generate_novel_chapter_revision: "生成修订候选" };
export function NovelProjectNextStep({ progress, disabled, onAction, onRefresh, autoComplete = false }: { autoComplete?: boolean; progress: NovelProjectProgress; disabled: boolean;
  onAction: (message: string, goal: NovelRunGoal) => void; onRefresh: () => void }) {
  const action = progress.nextAction, goal = progress.suggestedGoal, chapter = progress.chapterIndex;
  const label = action?.kind === "adopt" ? autoComplete ? "自动采用并完成本轮" : "查看待采用候选" : action?.kind === "observe" ? "刷新任务进度" : actionLabels[action?.tool ?? ""] ?? "查看下一步";
  const status = { ready: "下一步", waiting_task: "正在创作", awaiting_adoption: "等待你核对", blocked: "需要补齐", complete: "当前项目已完成" }[progress.status];
  const hasProse = Boolean(chapter && progress.sources.proseConfirmationId && progress.sources.productionConfirmationId);
  return <section className="novel-project-next" aria-label="小说项目下一步" data-status={progress.status}>
    <header><span className="novel-workbench-eyebrow">项目进度 · {status}</span><button type="button" className="novel-icon-button" aria-label="重新读取小说进度" onClick={onRefresh}><RefreshCw size={14} /></button></header>
    <h3>{goal ? novelGoalRangeLabel(goal) : chapter ? `第 ${chapter} 章` : "从故事开始"}</h3>
    {goal && <p className="novel-project-next__scope">本次建议完成到{novelStageLabel[goal.stopAfter]}</p>}
    {progress.blockers.map(blocker => <p key={blocker.code} className="novel-project-next__blocker">{blocker.message}</p>)}
    {progress.status === "complete" && <p><Check size={14} /> 已有成果已保存，可以继续阅读或提出新的目标。</p>}
    {action && <p>{action.kind === "adopt" ? autoComplete ? "助手会核对候选版本，采用后继续到目标阶段。" : "候选已就绪。先查看确切版本，采用仍需你确认。" : action.kind === "observe" ? "已有任务正在执行，完成后可查看候选。" : action.message}</p>}
    {action?.kind === "observe" ? <button type="button" className="creative-secondary" onClick={onRefresh}><Clock3 size={15} />{label}</button>
      : action && goal && <button type="button" className="creative-primary" disabled={disabled} onClick={() => onAction(action.kind === "adopt"
        ? autoComplete ? "请核对并采用当前项目待采用候选的确切版本，继续到本轮目标。" : `请读取当前项目待采用候选，展示确切版本的确认卡让我核对。${action.message}` : action.message, goal)}>{label}<ArrowRight size={15} /></button>}
    {hasProse && progress.status !== "waiting_task" && <details className="novel-quality-actions"><summary>可选的质量检查</summary><p>仅处理第 {chapter} 章，完成后停止。</p>
      <button type="button" disabled={disabled} onClick={() => onAction(`只审稿第${chapter}章当前正式正文，完成报告后停止，不修改正文、不写下一章。`, singleChapterGoal(chapter!, "review", "review"))}>只审稿</button>
      <button type="button" disabled={disabled} onClick={() => onAction(`审稿并修订第${chapter}章，最多生成一次修订候选，采用后核验一次并停止，不进入下一章。`, singleChapterGoal(chapter!, "review_revise", "verification"))}>审稿并修订一次</button>
    </details>}
    {action && goal && action.kind !== "observe" && <small>{autoComplete ? "开始后自动采用本轮目标内的文本候选。" : "点击后开始本轮；新增候选仍由你确认。"}</small>}
  </section>;
}
