// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { Revision, Work } from "./Project"
import { emptyDraft } from "./common"
import { WritingHistory, ExecutionSteps, OperationReceipt } from "./WritingExecution"
import { executionRows, revisionIndex } from "./writing-execution"
import {
  useWritingTurn,
  type WritingRun,
  type WritingStep,
  type SavedStep,
  type WritingControls,
} from "./WritingProgress"
import * as runner from "./Runner"

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})
const now = "2026-02-02T02:00:00Z"
const step = (stage: string, title: string, chapter = 1): WritingStep => ({ stage, chapter, title })
const receipt = (input: WritingStep, id: string, automatic = false): SavedStep => ({
  ...input,
  id,
  automatic,
})
const version = (input: WritingStep, id: string, sources: string[] = [], adopted = true): Revision => ({
  ...input,
  id,
  sources,
  adopted,
  created: now,
  characters: 200,
  origin: "agent",
})
const script = step("script", "第 1 集 · 正式剧本")
const subjects = step("subjects", "第 1 集 · 主体与场景")
const shots = step("shots", "第 1 集 · 分镜提示词")
const card = step("outline", "第 1 章 · 章节卡")
const plan = step("plan", "第 1 章 · 制作卡")
const draft = step("draft", "第 1 章 · 章节正文")
const source = step("source", "第 1 集 · 改编原文")
const versions = [
  version(subjects, "subjects", ["source", "script"]),
  version(script, "script", ["source"]),
  version(source, "source"),
]
const refs = revisionIndex(versions)
const run = (patch: Partial<WritingRun> = {}): WritingRun => ({
  id: "run",
  status: "running",
  created: now,
  updated: now,
  kind: "sequence",
  steps: [script, subjects, shots],
  total: 3,
  completed: [],
  autoComplete: false,
  ...patch,
})
const work: Work = {
  project: {
    id: "doc",
    projectType: "comic",
    title: "临时项目",
    stateVersion: 1,
    createdAt: now,
    updatedAt: now,
    coverAssetId: null,
  },
  revisions: versions,
  active: [],
  messages: [],
  draft: emptyDraft(),
  conversations: [],
  conversationId: "main",
  comic: { episodes: {} },
}
const controls: WritingControls = {
  running: false,
  auto: false,
  dirty: false,
  needsInput: false,
  resetAuto: vi.fn(),
  record: null,
  onOpen: vi.fn(),
  footer: null,
}
function RecordView({ data }: { data: WritingRun }) {
  const turn = useWritingTurn({
    work,
    run: data,
    refresh: vi.fn(),
    onOpen: vi.fn(),
    dirty: false,
    disabled: false,
  })
  return (
    <>
      {turn.log}
      {turn.footer}
    </>
  )
}
describe("narrative execution receipts", () => {
  it("lists approved comic stages before the first response, while queued work has no completed read", () => {
    const graph = executionRows(run({ status: "queued" }), true, refs)
    expect(graph.rows.some((r) => r.name === "读取改编剧集")).toBe(false)
    expect(graph.pending).toHaveLength(3)
    render(<RecordView data={run({ current: script.title, currentStep: script })} />)
    const log = within(screen.getByRole("region", { name: "本轮创作记录" }))
    expect(log.getByText("确认本轮目标")).toBeTruthy()
    expect(log.getByText("读取改编剧集")).toBeTruthy()
    expect(log.getByText("生成一提剧本候选")).toBeTruthy()
    expect(log.getByText("生成二提主体候选")).toBeTruthy()
    expect(log.getByText("生成三提分镜候选")).toBeTruthy()
    expect(log.getAllByText("待执行")).toHaveLength(2)
    expect(log.queryByText("生成成功")).toBeNull()
    expect(log.queryByText("已采用")).toBeNull()
    fireEvent.click(log.getByText("生成一提剧本候选"))
    expect(log.getByText("生成一提剧本候选").closest("details")?.open).toBe(true)
    expect(log.getByText(/正在等待本次模型返回/)).toBeTruthy()
    expect(log.getByRole("button", { name: "停止" })).toBeTruthy()
  })
  it("distinguishes generation from approval and opens the revision originally generated even after a later version exists", () => {
    const latest = revisionIndex([
      version(script, "replacement"),
      { ...versions[1], adopted: false },
      versions[2],
    ])
    const onOpen = vi.fn()
    const waiting = run({ status: "awaiting_adoption", waiting: receipt(script, "script") })
    const view = render(
      <ExecutionSteps run={waiting} comic versions={latest} onOpen={onOpen} dirty={false} />,
    )
    expect(screen.getByText("等待确认")).toBeTruthy()
    expect(screen.getByText("生成成功")).toBeTruthy()
    expect(screen.queryByText("已采用")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: /正式剧本 第 1 版/ }))
    expect(onOpen).toHaveBeenCalledWith("script")
    view.rerender(
      <ExecutionSteps
        run={run({ completed: [receipt(script, "script")], currentStep: subjects })}
        comic
        versions={latest}
        onOpen={onOpen}
        dirty
      />,
    )
    expect(screen.getByText(/当前项目已更换版本/)).toBeTruthy()
    expect(screen.getByRole("button", { name: /正式剧本 第 1 版/ }).hasAttribute("disabled")).toBe(true)
    expect(screen.getByText("读取一提剧本")).toBeTruthy()
  })
  it("shows a stopped or failed subject generation without claiming to have run the shots", () => {
    const failing = run({
      status: "failed",
      completed: [receipt(script, "script")],
      currentStep: subjects,
      error: "模型连接中断",
      updated: "2026-02-02T02:05:01Z",
      startedAt: now,
    })
    const graph = executionRows(failing, true, refs)
    expect(graph.rows.find((r) => r.name === "生成二提主体候选")).toMatchObject({
      state: "failed",
      detail: expect.stringContaining("5 分 1 秒"),
    })
    expect(graph.pending).toEqual([expect.objectContaining({ name: "生成三提分镜候选", status: "未执行" })])
    expect(graph.rows.some((r) => r.name === "采用二提主体")).toBe(false)
    const stale = executionRows(
      { ...failing, status: "cancelled", currentStep: undefined, waiting: receipt(subjects, "subjects") },
      true,
      refs,
    )
    expect(stale.rows.find((r) => r.name === "采用二提主体")?.status).toBe("已停止")
  })
  it("keeps the shot checkpoint separate from the number of completed manuscripts", () => {
    const state = run({
      shots: { completed: 4, count: 12 },
      currentStep: shots,
      completed: [receipt(script, "script"), receipt(subjects, "subjects", true)],
    })
    const { rerender } = render(<RecordView data={state} />)
    expect(screen.getByText(/已保存 4 \/ 12 镜 · 正在生成第 5 镜/)).toBeTruthy()
    expect(screen.getByText("已自动采用")).toBeTruthy()
    expect(screen.getByText("已采用")).toBeTruthy()
    rerender(<RecordView data={{ ...state, status: "failed", error: "分镜未完成" }} />)
    fireEvent.click(screen.getByText(/查看逐镜记录/))
    const progress = within(screen.getByRole("region", { name: /逐镜生成进度/ }))
    expect(progress.getAllByText("已保存")).toHaveLength(4)
    expect(progress.getAllByText("未完成")).toHaveLength(1)
    expect(progress.getAllByText("未执行")).toHaveLength(7)
    expect(screen.queryByText("采用三提分镜")).toBeNull()
  })
  it("renders novel creation, review and memory receipts but omits unexecuted quality branches", () => {
    const review = step("review", "第 1 章 · 章节检查"),
      memory = step("memory", "第 1 章 · 承接记忆")
    const steps = [step("bible", "故事架构", 0), step("macro", "总纲", 0), card, plan, draft, review, memory]
    const state = run({
      steps: [...steps, step("revision", "修订稿"), step("verification", "修订核验")],
      total: 7,
      status: "success",
      completed: steps.map((item) => receipt(item, item.stage, true)),
    })
    const items = steps.map((s, i) => version(s, s.stage, [steps[i - 1]?.stage ?? "brief"]))
    const index = revisionIndex([...items.reverse(), version(step("brief", "简报", 0), "brief")])
    const graph = executionRows(state, false, index)
    expect(graph.pending).toEqual([])
    expect(graph.rows.map((r) => r.name)).toEqual(
      expect.arrayContaining([
        "读取小说简报",
        "生成故事设定",
        "生成宏观总纲",
        "生成章节细纲",
        "生成章节制作卡",
        "生成正文候选",
        "采用正文候选",
        "生成全文审稿报告",
        "整理承接记忆候选",
        "采用记忆事实",
      ]),
    )
    expect(graph.rows.some((r) => r.name.includes("修订"))).toBe(false)
    expect(graph.rows.filter((r) => r.receipt)).toHaveLength(7)
  })
  it("does not fabricate an agent operation for form submissions or reveal raw tool input", () => {
    const { rerender } = render(<OperationReceipt />)
    expect(screen.queryByText("理解本轮要求")).toBeNull()
    rerender(
      <OperationReceipt
        operation={{ summary: "接着前面的故事写下一章。", status: "ready", evidence: ["这行不应直接打印"] }}
      />,
    )
    expect(screen.getByText("理解本轮要求")).toBeTruthy()
    expect(screen.queryByText("这行不应直接打印")).toBeNull()
  })
  it("reads a past interrupted run only on expansion, without any generation request", async () => {
    const read = vi.spyOn(runner, "openJob").mockResolvedValue({
      kind: "sequence",
      documentId: "doc",
      id: "old",
      status: "failed",
      error: "未返回主体",
      created: now,
      prompt: "hidden",
      assetIds: [],
      model: "test",
      result: { completed: [receipt(script, "script")], currentStep: subjects, total: 3 },
    })
    render(<WritingHistory work={work} writing={controls} jobId="old" />)
    expect(read).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText("查看本轮执行记录"))
    await screen.findByText("未返回主体")
    expect(screen.getByText("本步骤失败")).toBeTruthy()
    expect(screen.getByText("生成一提剧本候选")).toBeTruthy()
    expect(screen.queryByText("hidden")).toBeNull()
    expect(read).toHaveBeenCalledOnce()
  })
  it("does not read again or adopt another candidate for historical completed steps", async () => {
    const read = vi.spyOn(runner, "openJob")
    const output = { kind: "sequence", result: { completed: [receipt(script, "script")], total: 1 } }
    render(<WritingHistory work={work} writing={controls} jobId="old" output={output} />)
    fireEvent.click(screen.getByText(/查看执行记录/))
    await screen.findByText("采用一提剧本")
    expect(read).not.toHaveBeenCalled()
    expect(screen.queryByRole("button", { name: /采用并继续/ })).toBeNull()
  })
})
