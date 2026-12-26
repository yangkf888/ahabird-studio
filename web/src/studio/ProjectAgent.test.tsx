// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { UiPreferencesProvider } from "../app/ui/UiPreferencesProvider"
import { ProjectAgentPanel } from "../features/agent-chat/ProjectAgentPanel"
import { ProjectAgentPanelResize, readProjectAgentPanelWidth } from "../features/agent-chat/ProjectAgentPanelResize"
import { ConversationActions, ProjectComposer, ProjectWelcome } from "./ProjectAgent"
import { useConversationDrafts } from "./conversationDrafts"
import { emptyDraft } from "./common"
import { ProjectPage } from "./Project"
vi.mock("../features/canvas/CanvasWorkspace", () => ({ CanvasWorkspace: () => <main>画布工作区</main> }))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  sessionStorage.clear()
  localStorage.clear()
})

const saved = { id: "main", title: "已有对话", updated: "2026-01-01T00:00:00.000Z", messages: 2 }
const button = (name: string) => screen.getByRole("button", { name })

describe("project conversations", () => {
  it.each([
    [1440, true],
    [390, false],
  ] as const)("opens an empty canvas with the appropriate panel for %i px", async (width, expanded) => {
    vi.stubGlobal("innerWidth", width)
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string) => {
        if (path !== "/api/work/fresh") throw new Error(path)
        return new Response(
          JSON.stringify({
            project: { id: "fresh", projectType: "canvas" },
            draft: emptyDraft(),
            revisions: [],
            messages: [],
            conversations: [],
            conversationId: "main",
            active: [],
          }),
        )
      }),
    )
    render(
      <UiPreferencesProvider>
        <ProjectPage scope="local" id="fresh" kind="canvas" go={vi.fn()} />
      </UiPreferencesProvider>,
    )
    await screen.findByText("画布工作区")
    const getPanel = () => screen.queryByRole("complementary", { name: "画布 Agent 面板" })
    expect(!!getPanel()).toBe(expanded)
    if (expanded) fireEvent.click(button("最小化 Agent 面板"))
    expect(getPanel()).toBeNull()
    fireEvent.click(button("Agent"))
    expect(getPanel()).toBeTruthy()
    expect(screen.getByText("画布工作区")).toBeTruthy()
  })
  it("recovers old drafts, indexes unsent conversations, and isolates each project and tab", () => {
    sessionStorage.setItem("local:book:input", JSON.stringify({ ...emptyDraft(), message: "旧对话尚未发送的请求" }))
    const mount = () => renderHook(() => useConversationDrafts("local", "book", "main"))
    const h = mount()
    expect(h.result.current.draft?.message).toBe("旧对话尚未发送的请求")
    act(() => h.result.current.chooseThread("second"))
    expect(h.result.current.draft).toBeUndefined()
    act(() => h.result.current.edit({ ...emptyDraft(), message: "一份未发送的草稿", skillId: "my-skill" }))
    act(() => h.result.current.chooseThread("main"))
    expect(h.result.current.history([saved]).map((t) => t.title)).toEqual(["一份未发送的草稿", "已有对话"])
    expect(h.result.current.draft?.skillId).toBeUndefined()
    act(() => h.result.current.chooseThread("second"))
    h.unmount()
    const h2 = mount()
    expect(h2.result.current.conversationId).toBe("second")
    expect(h2.result.current.draft?.skillId).toBe("my-skill")
    const other = renderHook(() => useConversationDrafts("local", "other", "main"))
    expect(other.result.current.history([])).toEqual([])
    expect(other.result.current.draft).toBeUndefined()
    act(() => h2.result.current.edit(emptyDraft()))
    expect(h2.result.current.history([saved])).toEqual([saved])
    act(() => h2.result.current.edit({ ...emptyDraft(), message: "继续" }))
    const sent = h2.result.current.history([saved, { ...saved, id: "second" }])
    expect(sent).toHaveLength(2)
    expect(sent[0]).toMatchObject({ messages: 2, draft: true, id: "second" })
    h2.unmount()
    sessionStorage.clear()
    expect(mount().result.current.draft).toBeUndefined()
  })
  it("keeps the current draft usable when browser storage is unavailable", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("unavailable")
    })
    const { result } = renderHook(() => useConversationDrafts("local", "id"))
    act(() => result.current.edit({ ...emptyDraft(), message: "正文" }))
    act(() => result.current.chooseThread("new"))
    expect(result.current.draft).toBeUndefined()
    act(() => result.current.chooseThread("main"))
    expect(result.current.draft?.message).toEqual("正文")
  })
  it("puts new conversation and real project history in the panel header", async () => {
    const onSelect = vi.fn()
    const close = vi.fn()
    render(
      <UiPreferencesProvider>
        <ProjectAgentPanel id="qa" ariaLabel="画布 Agent 面板" onClose={close}>
          <ConversationActions selected="other" disabled={false} items={[saved]} onSelect={onSelect} />
        </ProjectAgentPanel>
      </UiPreferencesProvider>,
    )
    expect(button("新对话").closest("header")).toBe(button("历史对话").closest("header"))
    fireEvent.click(button("历史对话"))
    fireEvent.click(await screen.findByText("已有对话"))
    expect(onSelect).toHaveBeenLastCalledWith("main")
    fireEvent.click(button("新对话"))
    expect(onSelect.mock.lastCall?.[0]).toMatch(/^[0-9a-f-]{36}$/)
    fireEvent.click(button("最小化 Agent 面板"))
    expect(close).toHaveBeenCalledOnce()
  })
  it("uses keyboard resizing, limits both sides, and removes persisted width on double click", () => {
    const update = vi.fn()
    const ref = { current: document.createElement("div") }
    vi.spyOn(ref.current, "getBoundingClientRect").mockReturnValue({ width: 1200 } as DOMRect)
    render(<ProjectAgentPanelResize containerRef={ref} reservedWidth={250} width={360} onWidthChange={update} />)
    const handle = screen.getByRole("separator", { name: "调整 Agent 面板宽度" })
    fireEvent.keyDown(handle, { key: "ArrowLeft", shiftKey: true })
    expect(readProjectAgentPanelWidth()).toBe(408)
    fireEvent.keyDown(handle, { key: "End" })
    expect(readProjectAgentPanelWidth()).toBe(530)
    fireEvent.keyDown(handle, { key: "Home" })
    expect(readProjectAgentPanelWidth()).toBe(320)
    fireEvent.doubleClick(handle)
    expect(readProjectAgentPanelWidth()).toBeNull()
    expect(update).toHaveBeenLastCalledWith(null)
  })
  it("keeps the composer editable, respects input method composition, and requires an explicit submit", () => {
    const send = vi.fn(),
      change = vi.fn(),
      notes = vi.fn()
    const input = { current: null }
    render(
      <UiPreferencesProvider>
        <ProjectWelcome choose={change} />
        <ProjectComposer
          scope="sample"
          input={input}
          change={change}
          pending={false}
          draft={{ ...emptyDraft(), message: "写一个场景" }}
          openNotes={notes}
          send={send}
          placeholder="创作需求"
        />
      </UiPreferencesProvider>,
    )
    fireEvent.click(button("脚本创作"))
    expect(change).toHaveBeenCalledWith(expect.stringContaining("脚本"))
    fireEvent.click(button("项目文稿"))
    expect(notes).toHaveBeenCalledOnce()
    const editor = screen.getByRole("textbox", { name: "告诉 Agent 你想创作什么" })
    const form = within(editor.closest("form")!)
    expect(form.getByRole("button", { name: "模型与偏好" })).toBeTruthy()
    expect(form.getByRole("button", { name: "引用素材" })).toBeTruthy()
    expect(form.getByRole("button", { name: "技能" })).toBeTruthy()
    fireEvent.keyDown(editor, { key: "Enter", shiftKey: true })
    fireEvent.keyDown(editor, { key: "Enter", keyCode: 229, isComposing: true })
    expect(send).not.toHaveBeenCalled()
    fireEvent.keyDown(editor, { key: "Enter" })
    expect(send).toHaveBeenCalledOnce()
  })
})
