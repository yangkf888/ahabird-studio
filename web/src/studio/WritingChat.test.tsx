// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { UiPreferencesProvider } from "../app/ui/UiPreferencesProvider"
import { emptyDraft } from "./common"
import { ProjectPage } from "./Project"
import * as runner from "./Runner"

vi.mock("../features/canvas/CanvasWorkspace", () => ({ CanvasWorkspace: () => null }))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
  sessionStorage.clear()
})

function fixture(message: string) {
  const saved = {
    id: "v3",
    stage: "plan",
    chapter: 1,
    title: "第一章制作卡",
    adopted: false,
    characters: 4,
    origin: "agent",
    sources: [],
    created: "2026-01-01T00:00:00Z",
  }
  const state = {
    project: { id: "book", title: "雾港", projectType: "novel" },
    draft: emptyDraft(),
    revisions: [saved],
    messages: [],
    conversations: [],
    conversationId: "main",
    active: [],
    novel: {
      input: { inputRevisionId: "brief", targetChapters: 1, targetWordsPerChapter: 220 },
      progress: {
        version: 1,
        documentId: "book",
        goal: null,
        status: "complete",
        chapterIndex: 1,
        nextAction: null,
        blockers: [],
        sources: {
          canvasStateVersion: 1,
          inputRevisionId: "brief",
          bibleConfirmationId: "b",
          outlineConfirmationId: "outline",
          planRevisionId: "p",
        },
      },
    },
  }
  vi.stubGlobal("innerWidth", 1440)
  const calls = vi.fn(async (path: string) => {
    if (path === "/api/work/book") return Response.json(state)
    if (path === "/api/work/book/v3") return Response.json({ ...saved, body: "待核对的制作卡" })
    throw new Error(path)
  })
  vi.stubGlobal("fetch", calls)
  sessionStorage.setItem("local:book:input", JSON.stringify({ ...emptyDraft(), message }))
  localStorage.setItem("local:book:writing", JSON.stringify({ chapter: 1, step: 4 }))
  render(
    <UiPreferencesProvider>
      <ProjectPage scope="local" id="book" kind="novel" go={vi.fn()} />
    </UiPreferencesProvider>,
  )
  return calls
}

const chatJob = {
  id: "turn",
  kind: "writing_chat",
  documentId: "book",
  status: "success",
  model: "demo",
  prompt: "",
  assetIds: [],
  created: "2026-01-01T00:00:00Z",
}
it.each(["续写一下第二章", "不用写了，我只想聊聊结局", "再往后会发生什么？", "好，照你说的来"])(
  "always sends the original free message to the decision model, independent of the current page (%s)",
  async (message) => {
    const run = vi.spyOn(runner, "run").mockResolvedValue(chatJob)
    const calls = fixture(message)
    await screen.findByText("待核对的制作卡")
    fireEvent.click(screen.getByRole("button", { name: "开始创作" }))
    await waitFor(() => expect(run).toHaveBeenCalledOnce())
    expect(run.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        kind: "writing_chat",
        message,
        conversationId: "main",
        documentId: "book",
        viewedId: "v3",
      }),
    )
    expect(run.mock.calls[0][0]).not.toHaveProperty("stage")
    expect(run.mock.calls[0][0]).not.toHaveProperty("novelGoal")
    expect(calls.mock.calls.some(([url]) => url.includes("novel-intake"))).toBe(false)
  },
)
it("only offers a second approval after a prepared operation, bound by job ID", async () => {
  const run = vi
    .spyOn(runner, "run")
    .mockResolvedValueOnce({
      ...chatJob,
      result: {
        writingAction: { manualOnly: false, end: "第 2 章 · 章节正文", steps: ["章节卡", "制作卡", "正文"] },
      },
    })
    .mockRejectedValueOnce({ code: "STUDIO_CANCELLED" })
  fixture("那封信的事，再带我看看后来。")
  await screen.findByText("待核对的制作卡")
  fireEvent.click(screen.getByRole("button", { name: "开始创作" }))
  await waitFor(() => expect(run).toHaveBeenCalledTimes(2))
  expect(run.mock.calls[1][0]).toEqual({
    kind: "writing_action",
    documentId: "book",
    jobId: "turn",
    conversationId: "main",
    autoComplete: false,
  })
  expect(screen.getByText("待核对的制作卡")).toBeTruthy()
})
