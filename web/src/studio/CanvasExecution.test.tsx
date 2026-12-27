// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { CanvasExecution, RemakeCandidates } from "./CanvasExecution"
import * as runner from "./Runner"

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
it("shows old tool results as individual receipts with a pending clarification, not a completed counter", () => {
  render(
    <CanvasExecution
      result={{
        previousModel: { model: "watch", lane: "understanding", method: "Chat Completions" },
        turns: 3,
        trace: [
          { tool: "search_skills", title: "", ok: true },
          { tool: "load_skill", title: "复刻视频", ok: true },
          { tool: "load_skill", title: "参考片反推", ok: true },
          { tool: "ask_user", title: "", ok: true },
        ],
      }}
    />,
  )
  expect(screen.queryByText(/4\/4/)).toBeNull()
  expect(screen.getByText("等待补充")).toBeTruthy()
  expect(screen.getByText("加载「复刻视频」")).toBeTruthy()
  fireEvent.click(screen.getByText("视频理解模型"))
  expect(screen.getByText(/watch · Chat Completions · 3 次模型调用/)).toBeTruthy()
})
it("distinguishes an active request from a received result and exposes a stop button only in flight", () => {
  const stop = vi.fn()
  const request = {
    name: "视频理解",
    status: "running" as const,
    detail: "本机视频理解模型 · 1 张图片、1 段视频",
    round: 1,
  }
  const view = render(<CanvasExecution result={{ activity: [request] }} onStop={stop} />)
  fireEvent.click(screen.getByText("等待响应"))
  expect(screen.getByText(/1 张图片、1 段视频/)).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "停止" }))
  expect(stop).toHaveBeenCalledOnce()
  view.rerender(<CanvasExecution result={{ activity: [{ ...request, status: "returned" }] }} />)
  expect(screen.getByText("已收到响应")).toBeTruthy()
  expect(screen.queryByRole("button", { name: "停止" })).toBeNull()
})
it("loads only the selected immutable version and requires seconds before the regular approval", async () => {
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "")
    },
    close(this: HTMLDialogElement) {
      this.removeAttribute("open")
    },
  })
  const get = vi.fn(async (_url: string) => Response.json({ body: "已保存的第二版正文" }))
  vi.stubGlobal("fetch", get)
  const run = vi.spyOn(runner, "run").mockRejectedValueOnce({ code: "STUDIO_CANCELLED" })
  const updated = vi.fn()
  render(
    <RemakeCandidates
      doc="book"
      jobId="turn"
      thread="main"
      updated={updated}
      remake={{
        methodId: "demo",
        methodTitle: "复刻",
        candidates: [
          { key: "A", title: "第一版", revisionId: "first" },
          { key: "B", title: "第二版", revisionId: "second" },
        ],
      }}
    />,
  )
  fireEvent.click(screen.getByRole("button", { name: "查看候选 2" }))
  await screen.findByText("已保存的第二版正文")
  expect(get).toHaveBeenCalledOnce()
  expect(get.mock.calls[0][0]).toBe("/api/work/book/second")
  fireEvent.click(screen.getByRole("button", { name: "选择此版" }))
  const submit = screen.getByRole("button", { name: "核对生成参数" })
  expect(submit.hasAttribute("disabled")).toBe(true)
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "8" } })
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "16:9" } })
  expect(run).not.toHaveBeenCalled()
  fireEvent.click(submit)
  await waitFor(() =>
    expect(run).toHaveBeenCalledWith({
      kind: "remake_selection",
      documentId: "book",
      conversationId: "main",
      jobId: "turn",
      revisionId: "second",
      duration: 8,
      ratio: "16:9",
    }),
  )
  expect(updated).not.toHaveBeenCalled()
})
