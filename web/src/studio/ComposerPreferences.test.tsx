// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { CreationContext, defaultCreation, standardPreferences } from "../app/ui/creation-defaults"
import { UiPreferencesProvider } from "../app/ui/UiPreferencesProvider"
import { ProjectComposer } from "./ProjectAgent"
import { DraftBox } from "./Welcome"
import type { Draft, Kind } from "./common"
import type { Settings } from "./Settings"

const draft: Draft = { message: "窗边的一束向日葵", assets: [] }
const change = vi.fn()
const send = vi.fn()
const writes: Settings[] = []
let settings: Settings
const request = vi.fn<typeof fetch>()
const role = (role: string, name: string) => screen.getByRole(role, { name })
const click = (name: string) => fireEvent.click(role("button", name))
const select = (name: string, label: string) => {
  fireEvent.click(role("combobox", name))
  fireEvent.click(role("option", label))
}
const pressed = (name: string) => expect(role("button", name).getAttribute("aria-pressed")).toBe("true")
const remoteUpdate = () =>
  fireEvent(window, new StorageEvent("storage", { key: "studio:models", newValue: "change" }))
const open = async () => {
  click("模型与偏好")
  await screen.findByRole("heading", { name: "创作偏好" })
  pressed("偏好设置")
}
const save = async () => {
  click("保存设置")
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
}
function entry(kind: Kind | "project", value = draft) {
  const input = { current: null }
  const props = { scope: "demo", change, send, draft: value, placeholder: "创作需求" }
  return (
    <UiPreferencesProvider>
      <CreationContext.Provider
        value={{ ...defaultCreation, ...settings.creation, defaultSeconds: settings.defaultSeconds }}
      >
        {kind === "project" ? (
          <ProjectComposer {...props} input={input} openNotes={vi.fn()} pending={false} />
        ) : (
          <DraftBox {...props} home={{ kind, editor: input, blank: vi.fn(), openSkills: vi.fn(), catalog: [] }} />
        )}
      </CreationContext.Provider>
    </UiPreferencesProvider>
  )
}

beforeEach(() => {
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "")
    },
    close(this: HTMLDialogElement) {
      this.removeAttribute("open")
    },
  })
  settings = {
    schemaVersion: 3,
    version: "v1",
    defaults: {},
    creation: { ...standardPreferences },
    agentTools: true,
    agent: { history: 12, maxCalls: 4, reasoningEffort: "auto", instructions: "" },
    voices: [],
    cloneVoice: false,
    defaultSeconds: 5,
    channels: [
      {
        id: "test",
        name: "示例站",
        enabled: true,
        baseUrl: "https://example.com",
        protocol: "openai",
        format: "openai",
        groups: [
          {
            id: "main",
            name: "默认分组",
            enabled: true,
            models: [
              { name: "文案 A", kinds: ["text"] },
              { name: "文案 B", kinds: ["text"] },
              { name: "视频 A", kinds: ["video"] },
            ],
          },
        ],
      },
    ],
  }
  vi.stubGlobal("fetch", request)
  request.mockImplementation(async (url, init) => {
    if (url === "/api/models")
      return Response.json({
        scenes: {
          "agent.text": {
            options: [
              { routeKey: "a", label: "文案 A" },
              { routeKey: "b", label: "文案 B" },
            ],
          },
          "canvas.video": { options: [{ routeKey: "v", label: "视频 A" }] },
        },
      })
    if (url !== "/api/settings") throw new Error("Unexpected endpoint " + url)
    if (init?.method === "PUT") {
      const value = JSON.parse(String(init.body))
      writes.push(value)
      settings = { ...value, version: "v" + (writes.length + 1) }
    }
    return Response.json(settings)
  })
})
afterEach(() => {
  cleanup()
  expect(send).not.toHaveBeenCalled()
  localStorage.clear()
  writes.length = 0
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it("edits the same versioned defaults from home and canvas, preserving explicit draft options", async () => {
  const view = render(entry("canvas"))
  await open()
  select("对话与写作默认模型", "文案 B")
  click("3:4")
  expect(writes).toHaveLength(0)
  await save()
  expect(writes[0]).toMatchObject({
    version: "v1",
    defaults: { text: { groupId: "main", model: "文案 B" } },
    creation: { imageRatio: "3:4" },
  })
  const marker = localStorage.getItem("studio:models")
  expect(marker).toBeTruthy()
  expect(marker).not.toContain("文案")
  view.rerender(entry("project"))
  await open()
  expect(role("combobox", "对话与写作默认模型").textContent).toContain("文案 B")
  pressed("3:4")
  click("视频")
  click("1080p")
  click("10 秒")
  await save()
  expect(writes).toHaveLength(2)
  expect(writes[1]).toMatchObject({
    version: "v2",
    defaultSeconds: 10,
    defaults: writes[0].defaults,
    creation: { imageRatio: "3:4", videoResolution: "1080p" },
  })
  view.rerender(entry("canvas", { ...draft, mode: "video", output: { duration: 7, resolution: "480p" } }))
  await open()
  pressed("视频")
  pressed("1080p")
  expect(role("spinbutton", "视频秒数")).toHaveProperty("value", "7")
  expect(role("combobox", "分辨率").textContent).toBe("480p")
  expect(change).not.toHaveBeenCalled()
})

it("shares independent adaptive image and video tiers between workspace and one-off controls", async () => {
  const view = render(entry("canvas"))
  await open()
  const resolutions = (type: string) =>
    within(role("group", type + "分辨率"))
      .getAllByRole("button")
      .map((b) => b.textContent)
  expect(resolutions("图片")).toEqual(["按场景", "1K", "2K", "3K", "4K", "8K"])
  click("自适应")
  click("8K")
  click("视频")
  expect(resolutions("视频")).toEqual(["按场景", "480p", "720p", "768p", "1080p", "2K", "4K"])
  expect(role("button", "自适应").getAttribute("aria-pressed")).toBe("false")
  click("自适应")
  click("768p")
  await save()
  expect(writes[0].creation).toMatchObject({
    imageRatio: "adaptive",
    imageResolution: "8K",
    videoRatio: "adaptive",
    videoResolution: "768p",
  })
  view.rerender(entry("canvas", { ...draft, mode: "image" }))
  expect(role("combobox", "画幅").textContent).toBe("自适应")
  expect(role("combobox", "分辨率").textContent).toBe("8K")
  select("分辨率", "3K")
  expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ output: { resolution: "3K" } }))
  view.rerender(entry("project", { ...draft, mode: "video", output: { duration: 7 } }))
  await open()
  pressed("自适应")
  pressed("768p")
  click("本次参数")
  expect(role("combobox", "画幅").textContent).toBe("自适应")
  expect(role("combobox", "分辨率").textContent).toBe("768p")
  select("分辨率", "4K")
  click("应用到本次")
  expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ output: { duration: 7, resolution: "4K" } }))
  expect(writes).toHaveLength(1)
})

it("keeps unsaved preferences when editing one request, and cancels without applying the temporary choice", async () => {
  render(entry("project"))
  await open()
  click("2K")
  click("本次参数")
  await screen.findByRole("combobox", { name: "使用模型" })
  select("使用模型", "文案 B")
  click("取消")
  expect(change).not.toHaveBeenCalled()
  click("本次参数")
  expect((await screen.findByRole("combobox", { name: "使用模型" })).textContent).toBe("文案 A")
  select("创作方式", "视频")
  expect(role("spinbutton", "视频秒数")).toHaveProperty("value", "")
  fireEvent.change(role("spinbutton", "视频秒数"), { target: { value: "7" } })
  click("应用到本次")
  expect(change).toHaveBeenCalledExactlyOnceWith({
    ...draft,
    mode: "video",
    output: { duration: 7 },
    skillId: undefined,
  })
  pressed("2K")
  expect(writes).toHaveLength(0)
  await save()
  expect(writes[0].creation?.imageResolution).toBe("2K")
  expect(writes[0].defaultSeconds).toBe(5)
})

it("returns to saved defaults from the canvas mode chip without editing preferences", async () => {
  settings.creation = { ...standardPreferences, prefillDuration: true }
  settings.defaultSeconds = 10
  render(entry("project", { ...draft, mode: "video", output: { duration: 7, ratio: "3:4", routeKey: "v" } }))
  click("视频 · 7 秒")
  click("沿用默认")
  expect(role("spinbutton", "视频秒数")).toHaveProperty("value", "10")
  expect(change).not.toHaveBeenCalled()
  click("应用到本次")
  expect(change).toHaveBeenCalledWith(
    expect.objectContaining({ message: draft.message, mode: "video", output: { duration: 10 } }),
  )
  expect(writes).toHaveLength(0)
})

it("can pin and release one Agent model without overwriting the latest draft or saving settings", async () => {
  const view = render(entry("canvas"))
  await open()
  click("本次参数")
  await screen.findByRole("combobox", { name: "使用模型" })
  select("使用模型", "文案 B")
  view.rerender(entry("canvas", { ...draft, message: "保留新草稿" }))
  click("应用到本次")
  expect(screen.queryByRole("dialog")).toBeNull()
  const updated = change.mock.calls[0][0]
  expect(updated).toMatchObject({ message: "保留新草稿", output: { routeKey: "b" } })
  view.rerender(entry("canvas", updated))
  await open()
  expect(role("button", "本次参数").textContent).toContain("已指定模型")
  expect(role("combobox", "对话与写作默认模型").textContent).toBe("文案 A")
  click("本次参数")
  expect((await screen.findByRole("combobox", { name: "使用模型" })).textContent).toBe("文案 B")
  click("沿用默认")
  click("应用到本次")
  expect(change.mock.calls[1][0].output).toEqual({})
  expect(writes).toHaveLength(0)
})

it("refreshes clean preferences in another tab but never overwrites a local edit", async () => {
  render(entry("commerce"))
  await open()
  settings.creation = { ...standardPreferences, imageResolution: "4K" }
  remoteUpdate()
  await waitFor(() => pressed("4K"))
  let respond!: (value: Response) => void
  request.mockImplementationOnce(
    () =>
      new Promise<Response>((resolve) => {
        respond = resolve
      }),
  )
  remoteUpdate()
  const signal = request.mock.calls.at(-1)?.[1]?.signal
  expect(signal?.aborted).toBe(false)
  click("2K")
  expect(signal?.aborted).toBe(true)
  await act(async () => respond(Response.json(settings)))
  pressed("2K")
  remoteUpdate()
  expect(screen.getByRole("status").textContent).toContain("其他标签页")
  pressed("2K")
  click("关闭")
  const dialog = role("dialog", "尚有未保存的更改")
  fireEvent.click(within(dialog).getByRole("button", { name: "放弃更改" }))
  expect(writes).toHaveLength(0)
})

it.each(["novel", "comic"] as const)(
  "opens preferences for %s without offering direct generation",
  async (kind) => {
    render(entry(kind))
    await open()
    expect(screen.queryByRole("button", { name: "本次参数" })).toBeNull()
    click("关闭")
    expect(writes).toHaveLength(0)
  },
)
