import type { Revision } from "./Project"
import type { SavedStep, WritingRun, WritingStep } from "./WritingProgress"

// Match the public names used by the narrative Agent. An approved plan alone
// never counts as a read, a model response, or an adoption.
const novel: Record<string, [string, string?]> = {
  brief: ["整理创作简报", "采用创作简报"],
  bible: ["生成故事设定", "确认故事设定"],
  macro: ["生成宏观总纲", "确认宏观总纲"],
  outline: ["生成章节细纲", "确认章节细纲"],
  plan: ["生成章节制作卡", "确认章节制作卡"],
  draft: ["生成正文候选", "采用正文候选"],
  review: ["生成全文审稿报告"],
  revision: ["生成正文修订候选", "采用正文修订候选"],
  verification: ["生成修订核验报告"],
  memory: ["整理承接记忆候选", "采用记忆事实"],
}
const comic: Record<string, [string, string?]> = {
  source: ["整理改编原文", "采用来源正文"],
  script: ["生成一提剧本候选", "采用一提剧本"],
  subjects: ["生成二提主体候选", "采用二提主体"],
  shots: ["生成三提分镜候选", "采用三提分镜"],
  memory: ["整理本集承接记忆", "采用本集承接记忆"],
}
const readTitle: Record<string, string> = {
  brief: "读取小说简报",
  bible: "读取故事设定",
  macro: "读取宏观总纲",
  outline: "读取章节规划",
  plan: "读取章节制作卡",
  draft: "读取正式正文",
  revision: "读取正式正文",
  review: "读取章节审稿",
  verification: "读取修订核验报告",
  memory: "读取章节承接记忆",
  source: "读取改编剧集",
  script: "读取一提剧本",
  subjects: "读取二提主体",
  shots: "读取三提分镜",
}
export type StepState =
  "done" | "running" | "waiting" | "queued" | "planned" | "failed" | "paused" | "cancelled" | "stale"
export type ExecutionRow = {
  key: string
  name: string
  state: StepState
  status: string
  detail: string
  receipt?: { id: string; title: string; version: number }
}
type IndexedRevision = { item: Revision; version: number }
export type RevisionIndex = Map<string, IndexedRevision>
export function revisionIndex(revisions: Revision[]): RevisionIndex {
  const counts = new Map<string, number>()
  const index: RevisionIndex = new Map()
  // The API returns newest first, irrespective of the browser's selected page.
  for (let i = revisions.length - 1; i >= 0; i--) {
    const item = revisions[i]
    const slot = item.stage + ":" + item.chapter
    const version = (counts.get(slot) ?? 0) + 1
    counts.set(slot, version)
    index.set(item.id, { item, version })
  }
  return index
}
const keyOf = (step: WritingStep) => step.stage + ":" + step.chapter
const chapterTitle = (step: WritingStep, isComic: boolean) =>
  step.chapter ? "第 " + step.chapter + (isComic ? " 集" : " 章") : "全书"
const revisionLabel = ({ item, version }: { item: Revision; version: number }) =>
  item.title + " · 第 " + version + " 版"
const halted = (status: string): Pick<ExecutionRow, "status" | "state"> => {
  if (status === "failed") return { state: "failed", status: "本步骤失败" }
  if (status === "interrupted") return { state: "paused", status: "已中断" }
  return { state: "cancelled", status: "已停止" }
}
type OutputState = Pick<
  WritingRun,
  | "completed"
  | "waiting"
  | "currentStep"
  | "current"
  | "revisionId"
  | "shots"
  | "autoComplete"
  | "stale"
  | "steps"
  | "status"
  | "kind"
  | "error"
  | "startedAt"
  | "total"
  | "updated"
>
export function executionRows(run: OutputState, isComic: boolean, versions: RevisionIndex) {
  const rows: ExecutionRow[] = []
  const pending: ExecutionRow[] = []
  const single = run.kind === "stage"
  const active = run.status === "running" || run.status === "queued"
  const stopped = ["failed", "cancelled", "interrupted"].includes(run.status)
  const finished = run.status === "success"
  const saved = new Map(run.completed.map((step) => [keyOf(step), step]))
  const waiting = run.waiting
  const latest = run.revisionId ? versions.get(run.revisionId)?.item : undefined
  const order = [...run.steps]
  if (!order.length && single && latest)
    order.push({ stage: latest.stage, chapter: latest.chapter, title: latest.title })
  const known = new Set(order.map(keyOf))
  for (const s of [...run.completed, waiting, run.currentStep]) {
    if (s && !known.has(keyOf(s))) {
      known.add(keyOf(s))
      order.push(s)
    }
  }
  // Explicit manual stops and branches skipped after review are not executions.
  const actual = finished && !single ? run.completed : order
  const current =
    run.status === "queued"
      ? undefined
      : (run.currentStep ?? order.find((t) => t.title === run.current) ?? (single ? order[0] : undefined))
  const inScope = new Set(actual.map((s) => s.chapter).filter((n) => n > 0))
  const units = isComic ? "集" : "章"
  const sourceRows = (r?: Revision) =>
    r?.sources.map((id) => versions.get(id)).filter((v) => v !== undefined) ?? []
  const starts =
    run.completed.length > 0 ||
    !!waiting ||
    !!run.currentStep ||
    !!(single && (run.status === "running" || finished))
  if (!single && actual.length && (!run.total || run.total === actual.length || finished)) {
    const labels = actual.map((s) => s.title)
    rows.push({
      key: "scope",
      name: "确认本轮目标",
      state: "done",
      status: "已确认",
      detail:
        labels.map((title, i) => i + 1 + ". " + title).join("\n") +
        (active || waiting ? "\n" + (run.autoComplete ? "本轮自动采用" : "逐步确认") : ""),
    })
  }
  const readIds = new Set<string>()
  function sourceReceipt(ref: IndexedRevision) {
    const { item } = ref
    if (readIds.has(item.id)) return
    readIds.add(item.id)
    rows.push({
      key: "read:" + item.id,
      name: item.stage === "memory" && isComic ? "读取连载资料" : (readTitle[item.stage] ?? "读取项目文稿"),
      state: "done",
      status: "已完成",
      detail: revisionLabel(ref) + " · " + item.characters.toLocaleString() + " 字",
    })
  }
  // Saved revisions are bound to exact source IDs. For a currently executing
  // step we only know that the server read and checked its inputs, not their
  // final source IDs. Do not substitute the latest page for that snapshot.
  const firstResult = run.completed[0] ?? waiting
  const firstSources = sourceRows(
    firstResult ? versions.get(firstResult.id)?.item : single ? latest : undefined,
  )
  if (starts) {
    const original = firstSources.find(({ item }) => item.stage === (isComic ? "source" : "brief"))
    if (original) sourceReceipt(original)
    else if (run.currentStep || (single && run.status === "running"))
      rows.push({
        key: "inputs",
        name: isComic ? "读取改编剧集" : "读取小说简报",
        state: "done",
        status: "已完成",
        detail: "已读取并核对" + (current ? chapterTitle(current, isComic) : "本轮") + "的创作资料。",
      })
  }
  const previous = run.completed.at(-1)
  const predecessor = (
    isComic
      ? { subjects: "script", shots: "subjects", memory: "script" }
      : {
          macro: "bible",
          outline: "macro",
          plan: "outline",
          draft: "plan",
          review: "draft",
          revision: "review",
          verification: "revision",
        }
  ) as Record<string, string>
  const next = actual.find((s) => !saved.has(keyOf(s)))
  for (const step of actual) {
    const key = keyOf(step)
    const adopted = saved.get(key)
    const candidate = waiting && keyOf(waiting) === key ? waiting : undefined
    const output: SavedStep | undefined = adopted ?? candidate
    const revision = output
      ? versions.get(output.id)
      : single && finished && latest
        ? versions.get(latest.id)
        : undefined
    const receipt =
      revision && revision.item.stage === step.stage && revision.item.chapter === step.chapter
        ? { id: revision.item.id, title: step.title, version: revision.version }
        : undefined
    const ready = !!output || (single && finished)
    const now = !ready && !!current && keyOf(current) === key
    const terminal = stopped && now
    const [generate, adopt] = (isComic ? comic : novel)[step.stage] ?? [step.title]
    const prefix = inScope.size > 1 && step.chapter ? "第 " + step.chapter + " " + units + " · " : ""
    const name = prefix + generate
    const detail = step.title
    if (!ready && !now) {
      if (!finished)
        pending.push({
          key,
          name,
          state: stopped ? "cancelled" : "planned",
          status: stopped ? "未执行" : "待执行",
          detail: detail + (stopped ? "。本轮已停止。" : "。前置阶段完成后再执行。"),
        })
      continue
    }
    const refs = sourceRows(revision?.item)
    const completedInput =
      now && previous && previous.stage === predecessor[step.stage] ? versions.get(previous.id) : undefined
    const primary = refs.at(-1) ?? completedInput
    if (primary && primary.item.chapter === step.chapter) sourceReceipt(primary)
    const sources = refs.length ? "\n生成依据\n" + refs.map(revisionLabel).join("\n") : ""
    const elapsed =
      terminal && now && run.startedAt
        ? Math.round((Date.parse(run.updated) - Date.parse(run.startedAt)) / 1000)
        : 0
    const duration =
      elapsed > 0
        ? " · 用时 " + (elapsed >= 60 ? Math.floor(elapsed / 60) + " 分 " : "") + (elapsed % 60) + " 秒"
        : ""
    const shots = step.stage === "shots" ? run.shots : undefined
    const counts = shots ? " · 已保存 " + shots.completed + "/" + shots.count + " 镜" : ""
    const state: Pick<ExecutionRow, "state" | "status"> = ready
      ? { state: "done", status: "生成成功" }
      : terminal
        ? halted(run.status)
        : run.status === "queued"
          ? { state: "queued", status: "排队中" }
          : { state: "running", status: "正在生成" }
    rows.push({
      key,
      name,
      ...state,
      receipt,
      detail:
        detail +
        counts +
        duration +
        (terminal
          ? "\n" + (run.error || "本步骤没有生成可用版本。")
          : ready
            ? revision
              ? " · " + revision.item.characters.toLocaleString() + " 字"
              : ""
            : state.state === "queued"
              ? "\n等待开始。"
              : "\n已准备好创作资料，正在等待本次模型返回。") +
        sources,
    })
    if (!adopt || !output || single) continue
    const automatic = adopted && (adopted.automatic ?? run.autoComplete)
    const adoptedStatus = adopted
      ? { state: "done" as const, status: automatic ? "已自动采用" : "已采用" }
      : stopped
        ? halted(run.status)
        : run.stale
          ? { state: "stale" as const, status: "版本已变化" }
          : { state: "waiting" as const, status: "等待确认" }
    rows.push({
      key: "adopt:" + key,
      name: prefix + adopt,
      ...adoptedStatus,
      detail:
        detail +
        (receipt ? " · 第 " + receipt.version + " 版" : "") +
        (adopted
          ? revision && !revision.item.adopted
            ? "。本轮曾采用此版，当前项目已更换版本。"
            : "。已完成采用。"
          : run.stale
            ? "。来源或候选发生变化，请核对当前版本。"
            : "。候选已保存，本轮尚未采用。"),
    })
  }
  if (!current && active && !waiting)
    rows.push({
      key: "preparing",
      name: run.status === "queued" ? "等待开始" : "准备下一步",
      state: "queued",
      status: run.status === "queued" ? "排队中" : "正在准备",
      detail: next?.title ?? "正在核对本轮目标。",
    })
  return { rows, pending }
}
