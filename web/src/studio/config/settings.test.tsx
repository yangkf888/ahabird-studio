// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, it, expect, vi } from "vitest"
import { SettingsDialog } from "../Settings"
import { initialMethod, withMethod, withLane, getMethod, type CallMethod } from "./methods"
import { cliCommands, registration } from "./AgentAccess"
import { validDefaults, selectedRoutes, inferLane, type Settings } from "./channels"
import { withDraftAssets, draftScene } from "../Controls"
import type { Draft } from "../common"

const base: Settings = {
  schemaVersion: 2,
  version: "v1",
  defaults: { image: { groupId: "main", model: "image-01" } },
  channels: [
    {
      id: "a",
      name: "示例站",
      enabled: true,
      baseUrl: "https://a.example.com/v1",
      protocol: "ahabird",
      format: "openai",
      groups: [
        { name: "项目", id: "main", enabled: true, hasKey: true, models: [{ name: "image-01", kinds: ["image"] }] },
        { name: "文案", id: "writer", enabled: true, models: [{ name: "writer", kinds: ["text"] }] },
      ],
    },
  ],
  agentTools: true,
  agent: { history: 12, maxCalls: 4, reasoningEffort: "auto", instructions: "" },
  voices: [],
  defaultSeconds: 5,
  cloneVoice: false,
}
const request = vi.fn<typeof fetch>()
const close = vi.fn()
const button = (name: string) => screen.getByRole("button", { name })
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement
const fill = (label: string, value: string) => fireEvent.change(field(label), { target: { value } })
const payload = (path: string, method: string) => {
  const entry = request.mock.calls.find(([url, init]) => url === path && init?.method === method)
  return entry ? JSON.parse(String(entry[1]?.body)) : undefined
}
async function open() {
  render(<SettingsDialog close={close} />)
  await screen.findByText("分组名称")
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
  vi.stubGlobal("fetch", request)
  request.mockImplementation(async (url, init) => {
    if (url === "/api/settings" && init?.method === "PUT") return Response.json({ ...base, version: "v2" })
    if (url === "/api/settings") return Response.json(base)
    if (url === "/api/settings/discover")
      return Response.json([
        { name: "writer", types: [] },
        { name: "demo-image", types: [] },
        { name: "z", types: ["openai-video"] },
      ])
    if (url === "/api/projects?limit=100") return Response.json({ items: [], nextCursor: null })
    if (url === "/api/agent/connection")
      return Response.json({
        enabled: false,
        grant: null,
        version: "test",
        origin: "http://127.0.0.1",
        command: "node",
        args: ["studio", "mcp"],
        entry: "studio",
        directory: "local",
        tools: [],
      })
    throw new Error("unexpected endpoint")
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  request.mockReset()
  close.mockClear()
})

it("keeps multiple draft keys independent, masks them and does not reuse them when the destination changes", async () => {
  await open()
  expect(field("API Key").type).toBe("password")
  fill("API Key", "first-draft")
  fireEvent.click(button("显示密钥"))
  expect(field("API Key").type).toBe("text")
  fireEvent.click(button("文案"))
  expect(field("API Key").value).toBe("")
  expect(field("API Key").type).toBe("password")
  fill("API Key", "next-draft")
  fireEvent.click(button("项目"))
  expect(field("API Key").value).toBe("first-draft")
  fill("服务地址", "https://another.example.com")
  expect(field("API Key").value).toBe("")
  fireEvent.click(button("文案"))
  expect(field("API Key").value).toBe("")
  fireEvent.click(button("保存设置"))
  await waitFor(() => expect(close).toHaveBeenCalled())
  const data = payload("/api/settings", "PUT")
  expect(data.channels[0].groups.every((g: { clearKey: boolean }) => g.clearKey)).toBe(true)
  expect(JSON.stringify(data)).not.toContain("-draft")
})
it("scopes discovery to the selected group, keeps saved assignments and can add another channel", async () => {
  await open()
  fireEvent.click(button("文案"))
  fill("API Key", "writer-test")
  fireEvent.click(button("拉取模型列表"))
  const list = await screen.findByRole("dialog", { name: "从渠道添加模型" })
  expect(payload("/api/settings/discover", "POST")).toMatchObject({
    channelId: "a",
    groupId: "writer",
    version: "v1",
    apiKey: "writer-test",
  })
  fireEvent.click(within(list).getByRole("checkbox", { name: "全选当前列表（2）" }))
  fireEvent.click(within(list).getByRole("button", { name: "添加已选（2）" }))
  expect(button("展开模型 writer")).toBeTruthy()
  fireEvent.click(button("新增渠道"))
  fill("渠道名称", "新服务")
  fill("服务地址", "https://other.example.com")
  fill("分组名称", "新分组")
  fill("API Key", "third-test")
  fill("输入模型 ID", "image-01, image-01，audio-demo")
  fireEvent.click(button("增加模型"))
  fireEvent.click(button("新增分组"))
  fill("分组名称", "试用")
  fill("API Key", "other-test")
  fireEvent.click(button("默认模型"))
  fireEvent.click(screen.getByRole("combobox", { name: "图片生成与编辑默认模型" }))
  fireEvent.click(screen.getByRole("option", { name: "image-01 · 新服务 / 新分组" }))
  fireEvent.click(button("保存设置"))
  await waitFor(() => expect(close).toHaveBeenCalled())
  const data = payload("/api/settings", "PUT")
  expect(data.channels).toHaveLength(2)
  const [a, b] = data.channels
  expect(a.groups[0].apiKey).toBeUndefined()
  expect(a.groups[1].models.map((m: { name: string }) => m.name)).toEqual(["writer", "demo-image", "z"])
  expect(a.groups[1].models[2].kinds).toEqual(["video"])
  expect(b.groups.map((g: { apiKey: string }) => g.apiKey)).toEqual(["third-test", "other-test"])
  expect(b.groups[0].models).toHaveLength(2)
  expect(data.defaults.image).toEqual({ model: "image-01", groupId: b.groups[0].id })
})
it("limits bulk removal to filtered rows, preserves dirty settings on close, and invalidates removed defaults", async () => {
  await open()
  fireEvent.click(button("手动添加"))
  fill("输入模型 ID", "image-02")
  fireEvent.click(button("增加模型"))
  fill("搜索分组模型", "01")
  fireEvent.click(screen.getByRole("checkbox", { name: "全选当前列表" }))
  fireEvent.click(screen.getByRole("button", { name: /批量移除/ }))
  fireEvent.click(button("确认"))
  fill("搜索分组模型", "")
  expect(button("展开模型 image-02")).toBeTruthy()
  expect(screen.queryByRole("button", { name: "展开模型 image-01" })).toBeNull()
  fireEvent.click(button("关闭"))
  expect(screen.getByRole("dialog", { name: "尚有未保存的更改" })).toBeTruthy()
  fireEvent.click(button("继续编辑"))
  fireEvent.click(button("保存设置"))
  await waitFor(() => expect(close).toHaveBeenCalled())
  expect(payload("/api/settings", "PUT").defaults.image).toBeUndefined()
})
it("only passes opt-in agent settings to the save endpoint and does not connect a client on tab open", async () => {
  await open()
  fireEvent.click(button("Agent 配置"))
  const connect = await screen.findByRole("button", { name: "启用本次连接" })
  expect(connect.hasAttribute("disabled")).toBe(true)
  expect(request.mock.calls.every(([, options]) => options?.method === "GET")).toBe(true)
  fireEvent.click(button("内置 Agent"))
  fill("附加创作指令", "用简短标题")
  fill("每轮最多调用模型（次）", "2")
  fireEvent.click(button("保存设置"))
  await waitFor(() => expect(close).toHaveBeenCalled())
  expect(payload("/api/settings", "PUT").agent).toMatchObject({ instructions: "用简短标题", maxCalls: 2 })
})
it("recognizes model capabilities, excludes disabled routes and generates portable MCP configuration", () => {
  expect(inferLane({ name: "demo-audio", types: [] })).toBe("audio")
  expect(inferLane({ name: "new-model", types: ["openai-image"] })).toBe("image")
  const disabled = { ...base, channels: base.channels.map((c) => ({ ...c, enabled: false })) }
  expect(selectedRoutes(disabled, "image")).toHaveLength(0)
  expect(validDefaults(disabled)).toEqual({})
  const input = {
    command: "C:\\Program Files\\node.exe",
    args: ["/my studio/cli.mjs", "mcp", "--data-dir", "/data with spaces"],
  }
  const data = registration(input)
  expect(JSON.parse(data.json).mcpServers["ahabird-studio"]).toEqual(input)
  expect(data.toml).toContain("[mcp_servers.ahabird-studio]")
  expect(data.toml).toContain(JSON.stringify(input.command))
})
it("invalidates an explicit model choice only when the input lane changes", () => {
  const text: Draft = { message: "test", assets: [], mode: "agent", output: { routeKey: "text-id" } }
  const image = {
    id: "img",
    type: "image",
    originalName: "ref.png",
    publicUrl: "/api/media/img",
  } as Draft["assets"][number]
  expect(withDraftAssets(text, [image]).output?.routeKey).toBeUndefined()
  const vision = { ...text, assets: [image], output: { routeKey: "vision-id" } }
  expect(withDraftAssets(vision, [image, image]).output?.routeKey).toBe("vision-id")
  expect(withDraftAssets({ ...text, mode: "image" }, [image]).output?.routeKey).toBe("text-id")
})
it("paginates a large model catalog and never removes hidden matches on a filtered bulk action", async () => {
  const models = Array.from({ length: 500 }, (_, n) => ({
    name: "image-model-" + String(n + 1).padStart(3, "0"),
    kinds: ["image"],
  }))
  request.mockResolvedValueOnce(
    Response.json({
      ...base,
      defaults: {},
      channels: [{ ...base.channels[0], groups: [{ ...base.channels[0].groups[0], models }] }],
    }),
  )
  await open()
  expect(document.querySelectorAll(".cfg-model")).toHaveLength(40)
  fireEvent.click(button("下一页"))
  expect(screen.getByText("image-model-041")).toBeTruthy()
  fireEvent.click(screen.getByRole("checkbox", { name: "全选本页" }))
  fill("搜索分组模型", "model-500")
  expect(document.querySelectorAll(".cfg-model")).toHaveLength(1)
  fireEvent.click(screen.getByRole("checkbox", { name: "全选当前列表" }))
  fireEvent.click(screen.getByRole("button", { name: /批量移除/ }))
  fireEvent.click(button("确认"))
  fireEvent.click(button("保存设置"))
  await waitFor(() => expect(close).toHaveBeenCalled())
  const remaining = payload("/api/settings", "PUT").channels[0].groups[0].models
  expect(remaining).toHaveLength(499)
  expect(remaining.at(-1).name).toBe("image-model-499")
})

it("lets a user choose an untagged model for video understanding without changing audio, chat or generation", async () => {
  await open()
  fireEvent.click(button("默认模型"))
  const combo = (label: string) => screen.getByRole("combobox", { name: label + "默认模型" })
  expect(combo("视频理解").hasAttribute("disabled")).toBe(false)
  expect(combo("视频理解").textContent).toBe("请选择支持视频输入的模型")
  expect(combo("音频理解").textContent).toBe("沿用对话与写作")
  expect(combo("视频生成").hasAttribute("disabled")).toBe(true)
  fireEvent.click(combo("视频理解"))
  fireEvent.click(screen.getByRole("option", { name: "writer · 示例站 / 文案" }))
  expect(combo("对话与写作").textContent).toContain("writer")
  expect(combo("音频理解").textContent).toBe("沿用对话与写作")
  fireEvent.click(button("Agent 配置"))
  fireEvent.click(button("内置 Agent"))
  expect(combo("视频理解").textContent).toBe("writer · 示例站 / 文案")
  fireEvent.click(combo("音频理解"))
  fireEvent.click(screen.getByRole("option", { name: "image-01 · 示例站 / 项目" }))
  fireEvent.click(button("保存设置"))
  await waitFor(() => expect(close).toHaveBeenCalled())
  const next = payload("/api/settings", "PUT")
  expect(next.schemaVersion).toBe(3)
  expect(next.channels[0].groups[1].models[0].kinds).toEqual(["text", "understanding"])
  expect(next.channels[0].groups[0].models[0].kinds).toEqual(["image", "audioUnderstanding"])
  expect(next.defaults).toEqual({
    ...base.defaults,
    understanding: { groupId: "writer", model: "writer" },
    audioUnderstanding: { groupId: "main", model: "image-01" },
  })
})
it("keeps audio understanding, video understanding and speech/video generation distinct as inputs change", () => {
  const draft: Draft = { message: "你好", assets: [], mode: "agent" }
  const files = (...types: string[]) =>
    types.map((type, n) => ({ type, id: String(n), originalName: type })) as Draft["assets"]
  const scene = (...types: string[]) => draftScene({ ...draft, assets: files(...types) })
  expect(scene()).toBe("agent.text")
  expect(scene("image")).toBe("agent.vision")
  expect(scene("audio", "image")).toBe("agent.audio")
  expect(scene("video", "audio", "image")).toBe("agent.video")
  expect(scene("audio", "video")).toBe("agent.video")
  const selected = { ...draft, assets: files("audio"), output: { routeKey: "listen" } }
  expect(withDraftAssets(selected, files("audio", "video")).output?.routeKey).toBeUndefined()
  expect(withDraftAssets(selected, files("image", "audio")).output?.routeKey).toBe("listen")
  expect(draftScene({ ...selected, mode: "video" })).toBe("canvas.video")
  expect(draftScene({ ...selected, mode: "audio" })).toBe("canvas.audio")
  expect(inferLane({ name: "video-understanding", types: [] })).toBe("understanding")
  expect(inferLane({ name: "audio-analysis", types: [] })).toBe("audioUnderstanding")
  expect(inferLane({ name: "seedance-video", types: [] })).toBe("video")
})
it("finds a video reader in a 73-model text catalog, saves just that purpose, and excludes disabled groups", async () => {
  const entries = Array.from({ length: 73 }, (_, i) => ({
    name: i === 72 ? "understand-clip" : "writer-" + i,
    kinds: ["text"],
  }))
  request.mockResolvedValueOnce(
    Response.json({
      ...base,
      defaults: {},
      channels: [
        {
          ...base.channels[0],
          groups: [
            { ...base.channels[0].groups[0], models: entries },
            {
              ...base.channels[0].groups[1],
              enabled: false,
              models: [{ name: "understand-disabled", kinds: ["understanding"] }],
            },
          ],
        },
      ],
    }),
  )
  await open()
  fireEvent.click(button("默认模型"))
  fireEvent.click(screen.getByRole("combobox", { name: "视频理解默认模型" }))
  const menu = screen.getByRole("listbox", { name: "视频理解默认模型" })
  expect(within(menu).getAllByRole("option")).toHaveLength(73)
  fireEvent.change(screen.getByPlaceholderText("搜索视频理解默认模型"), { target: { value: "understand" } })
  expect(within(menu).getAllByRole("option")).toHaveLength(1)
  fireEvent.click(within(menu).getByRole("option", { name: /understand-clip/ }))
  fireEvent.click(button("保存设置"))
  await waitFor(() => expect(close).toHaveBeenCalled())
  const next = payload("/api/settings", "PUT")
  expect(next.channels[0].groups[0].models.filter((m: { kinds: string[] }) => m.kinds.length > 1)).toEqual([
    { name: "understand-clip", kinds: ["text", "understanding"] },
  ])
  expect(next.defaults).toEqual({ understanding: { groupId: "main", model: "understand-clip" } })
})

it("keeps Docker registration and all CLI examples attached to the selected workspace", () => {
  const entry = "/opt/studio/server/scripts/studio.mjs"
  const connection = {
    command: "docker",
    entry,
    args: [
      "exec",
      "-i",
      "mcp",
      "node",
      entry,
      "mcp",
      "--data-dir",
      "/data/.ahabird-studio",
      "--workspace",
      "sample",
    ],
  }
  const { json, toml } = registration(connection)
  expect(JSON.parse(json).mcpServers["ahabird-studio"].args).toEqual(connection.args)
  expect(toml).toContain('command = "docker"')
  expect(cliCommands(connection).split("\n")).toEqual(
    ["status", "projects", "models", "tools"].map(
      (name) =>
        "docker exec -i mcp node " + entry + " " + name + " --data-dir /data/.ahabird-studio --workspace sample",
    ),
  )
  expect(
    cliCommands({ command: "/opt/a b/node", args: ["/studio", "mcp", "--data-dir", "/a b"], entry: "/studio" }),
  ).toContain("'/opt/a b/node' '/studio' 'status' '--data-dir' '/a b'")
})

it("shows the host copy command for a successful Docker backup", async () => {
  await open()
  fireEvent.click(screen.getByRole("button", { name: "本地备份" }))
  request.mockResolvedValueOnce(
    Response.json({
      container: "studio-sample",
      folder: "/data/.ahabird-studio/backups/sample",
      projects: 2,
      assets: 1,
    }),
  )
  fireEvent.click(await screen.findByRole("button", { name: "备份到本机" }))
  expect(await screen.findByText("docker cp studio-sample:/data/.ahabird-studio/backups/sample .")).toBeTruthy()
})

const exampleMethod = (id: string, type: CallMethod["type"], name: string, defaultChannel = false): CallMethod => ({
  id,
  source: "builtin",
  base: id,
  auth: "bearer",
  name,
  type,
  description: "本地测试",
  paths: { create: "/v1/" + id, ...(type === "video" ? { poll: "/v1/videos/{id}" } : {}) },
  defaults: defaultChannel ? ["openai", "ahabird"] : [],
  references: "inline",
})
function methodsFixture(hiddenMethods?: string[]) {
  const state = structuredClone(base)
  if (hiddenMethods) state.hiddenMethods = hiddenMethods
  state.schemaVersion = 3
  state.builtinMethods = [
    exampleMethod("openai-image", "image", "Images 协议生图", true),
    exampleMethod("gemini-image", "image", "Gemini 协议生图"),
    exampleMethod("openai-chat-text", "text", "Chat 文本", true),
    exampleMethod("gemini-text", "text", "Gemini 原生文本"),
    exampleMethod("openai-video", "video", "Videos 协议视频", true),
  ]
  state.channels[0].groups[0].models = [
    { name: "image-01", kinds: ["image", "vision"] },
    { name: "film", kinds: ["video"] },
  ]
  state.channels[0].groups[1].models.push({ name: "image-01", kinds: ["image"] })
  request.mockResolvedValueOnce(Response.json(state))
  return state
}
it("assigns a method to a specific usage of the selected group and leaves other copies of the model alone", async () => {
  const state = methodsFixture()
  await open()
  const pick = () => within(screen.getByRole("dialog", { name: "选择调用方式" }))
  fireEvent.click(button("选择调用方式 image-01"))
  expect(pick().getByRole("button", { name: "查看 Images 协议生图" }).getAttribute("aria-current")).toBe("true")
  fill("搜索调用方式", "gemini-image")
  expect(pick().queryByRole("button", { name: "查看 Images 协议生图" })).toBeNull()
  fireEvent.click(button("使用 Gemini 协议生图"))
  fireEvent.click(button("选择调用方式 image-01"))
  fireEvent.click(pick().getByRole("combobox", { name: "模型用途" }))
  fireEvent.click(pick().getByRole("option", { name: "图片理解" }))
  expect(pick().getByRole("combobox", { name: "模型用途" }).textContent).toContain("图片理解")
  fireEvent.click(button("查看 Gemini 原生文本"))
  fireEvent.click(button("使用 Gemini 原生文本"))
  expect(payload("/api/settings", "PUT")).toBeUndefined()
  fireEvent.click(button("保存设置"))
  await waitFor(() => expect(close).toHaveBeenCalled())
  const saved = payload("/api/settings", "PUT")
  expect(saved.channels[0].groups[0].models[0].methods).toEqual({ image: "gemini-image", vision: "gemini-text" })
  expect(saved.channels[0].groups[1]).toEqual(state.channels[0].groups[1])
  expect(saved.builtinMethods).toBeUndefined()
})
it("offers a local video example, tests it with demo data, then binds the saved custom script only on request", async () => {
  methodsFixture()
  await open()
  fill("API Key", "unsaved-fixture")
  fireEvent.click(button("选择调用方式 film"))
  fireEvent.click(button("异步脚本示例"))
  expect(field("查询路径").value).toBe("/v1/demo/tasks/{id}")
  expect(field("转换脚本").value).toContain("function parse(ctx)")
  fireEvent.click(
    within(screen.getByRole("dialog", { name: "新增调用脚本" })).getByRole("button", { name: "查询" }),
  )
  request.mockResolvedValueOnce(Response.json({ preview: { parsed: { status: "completed" } } }))
  fireEvent.click(button("运行示例"))
  await screen.findByText(/"status": "completed"/)
  const trial = payload("/api/settings/methods", "POST")
  expect(trial.action).toBe("test")
  expect(trial.example.phase).toBe("poll")
  expect(JSON.stringify(trial)).not.toContain("unsaved-fixture")
  expect(trial.channels).toBeUndefined()
  expect(payload("/api/settings", "PUT")).toBeUndefined()
  const name = "我的视频中转站"
  fill("调用方式名称", name)
  request.mockImplementationOnce(async (_url, init) =>
    Response.json({ method: JSON.parse(String(init?.body)).method }),
  )
  fireEvent.click(button("保存并选用"))
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "新增调用脚本" })).toBeNull())
  fireEvent.click(button("保存设置"))
  await waitFor(() => expect(close).toHaveBeenCalled())
  const { channels, callProfiles } = payload("/api/settings", "PUT")
  expect(callProfiles).toHaveLength(1)
  expect(callProfiles[0]).toMatchObject({ name, source: "custom", type: "video", base: "openai-video" })
  expect(channels[0].groups[0].models[1].methods).toEqual({ video: callProfiles[0].id })
})
it("does not automatically select a newly imported plug-in, and protects it from removal after binding", async () => {
  const s = methodsFixture()
  await open()
  fireEvent.click(button("选择调用方式 image-01"))
  const m = { ...s.builtinMethods![0], source: "plugin", id: "cm_added", name: "样例插件" }
  request.mockResolvedValueOnce(Response.json({ methods: [m, { ...m, id: "cm_two", name: "备用样例" }] }))
  const modal = screen.getByRole("dialog", { name: "选择调用方式" })
  fireEvent.change(modal.querySelector("input[type=file]")!, {
    target: { files: [{ size: 3, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }] },
  })
  await screen.findByRole("dialog", { name: "核对导入内容" })
  expect(payload("/api/settings/methods", "POST")).toMatchObject({ action: "import", file: "AQID" })
  fireEvent.click(screen.getByRole("checkbox", { name: "导入 备用样例" }))
  fireEvent.click(button("导入到插件"))
  expect(screen.queryByRole("button", { name: "查看 备用样例" })).toBeNull()
  expect(button("查看 样例插件").getAttribute("aria-current")).toBeNull()
  expect(payload("/api/settings", "PUT")).toBeUndefined()
  fireEvent.click(button("使用 样例插件"))
  fireEvent.click(button("选择调用方式 image-01"))
  expect((screen.getByRole("button", { name: /已有 1 处使用.*样例插件/ }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(button("沿用渠道默认"))
  fireEvent.click(button("保存设置"))
  await waitFor(() => expect(close).toHaveBeenCalled())
  expect(payload("/api/settings", "PUT").channels[0].groups[0].models[0].methods).toBeUndefined()
})
it("initial assignment uses explicit service metadata and removing a purpose cleans its binding", () => {
  const s = methodsFixture()
  const c = { ...s.channels[0], protocol: "openai" as const }
  const name = "gemini-mock"
  expect(initialMethod(s, c, { name, types: [] }, "image")).toEqual({ name, kinds: ["image"] })
  expect(initialMethod(s, s.channels[0], { name, types: ["gemini"] }, "image").methods).toBeUndefined()
  const m = initialMethod(s, c, { name, types: ["gemini"] }, "image")
  expect(m.methods).toEqual({ image: "gemini-image" })
  const multi = withMethod(m, "text", "gemini-text")
  expect(withLane(multi, "image")).toEqual({ name, kinds: ["text"], methods: { text: "gemini-text" } })
  expect(withLane(m, "image")).toEqual(m)
})

it("Escape dismisses only the top dialog and guards the script draft", async () => {
  methodsFixture()
  await open()
  const esc = (name: string) =>
    fireEvent(screen.getByRole("dialog", { name }), new Event("cancel", { cancelable: true }))
  fireEvent.click(button("选择调用方式 image-01"))
  fireEvent.click(button("查看 Gemini 协议生图"))
  fireEvent.click(button("创建副本 Gemini 协议生图"))
  fill("调用方式名称", "保留这份草稿")
  esc("新增调用脚本")
  expect(screen.getByRole("dialog", { name: "确认操作" })).toBeTruthy()
  expect(close).not.toHaveBeenCalled()
  esc("确认操作")
  expect(field("调用方式名称").value).toBe("保留这份草稿")
  esc("新增调用脚本")
  fireEvent.click(button("确认"))
  esc("选择调用方式")
  expect(close).not.toHaveBeenCalled()
  expect(screen.getByRole("dialog", { name: "设置" })).toBeTruthy()
  expect(screen.queryByRole("dialog", { name: "选择调用方式" })).toBeNull()
})

it("restores a previously hidden channel default when binding it explicitly", async () => {
  methodsFixture(["openai-image"])
  await open()
  fireEvent.click(button("选择调用方式 image-01"))
  fireEvent.click(button("使用 Images 协议生图"))
  fireEvent.click(button("保存设置"))
  await waitFor(() => expect(close).toHaveBeenCalled())
  const saved = payload("/api/settings", "PUT")
  expect(saved.hiddenMethods).toEqual([])
  expect(saved.channels[0].groups[0].models[0].methods.image).toBe("openai-image")
})

it("keeps preview and actual bindings separate until the user applies a protocol", async () => {
  const original = methodsFixture()
  await open()
  fireEvent.click(button("选择调用方式 image-01"))
  fireEvent.click(button("查看 Gemini 协议生图"))
  expect(button("查看 Images 协议生图").getAttribute("aria-current")).toBe("true")
  expect(button("查看 Gemini 协议生图").getAttribute("aria-pressed")).toBe("true")
  expect(screen.getByText("/v1/gemini-image")).toBeTruthy()
  fireEvent.click(screen.getByRole("combobox", { name: "模型用途" }))
  fireEvent.click(screen.getByRole("option", { name: "视频理解" }))
  expect(screen.getByText("将新增「视频理解」用途")).toBeTruthy()
  fireEvent.click(button("查看 Gemini 原生文本"))
  fireEvent.click(button("取消"))
  expect((button("保存设置") as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(button("选择调用方式 image-01"))
  expect(button("查看 Images 协议生图").getAttribute("aria-pressed")).toBe("true")
  fireEvent.click(button("取消"))
  fill("分组名称", "重新命名")
  fireEvent.click(button("保存设置"))
  await waitFor(() => expect(close).toHaveBeenCalled())
  expect(payload("/api/settings", "PUT").channels[0].groups[0].models).toEqual(
    original.channels[0].groups[0].models,
  )
})
it("resets selection across purpose filters and restricts removal to matching models", async () => {
  methodsFixture()
  await open()
  fireEvent.click(screen.getByRole("checkbox", { name: "选择模型 image-01" }))
  fireEvent.click(screen.getByRole("combobox", { name: "按用途筛选模型" }))
  fireEvent.click(screen.getByRole("option", { name: "视频生成" }))
  expect(screen.queryByRole("button", { name: "批量移除" })).toBeNull()
  expect(screen.queryByRole("checkbox", { name: "选择模型 image-01" })).toBeNull()
  fireEvent.click(screen.getByRole("checkbox", { name: "全选当前列表" }))
  fireEvent.click(button("批量移除"))
  fireEvent.click(button("确认"))
  fireEvent.click(button("清除筛选"))
  expect(button("展开模型 image-01")).toBeTruthy()
  fireEvent.click(button("保存设置"))
  await waitFor(() => expect(close).toHaveBeenCalled())
  expect(payload("/api/settings", "PUT").channels[0].groups[0].models).toEqual([
    { name: "image-01", kinds: ["image", "vision"] },
  ])
})
it("shows each active use with its own method and removes only an unchecked binding", async () => {
  methodsFixture()
  await open()
  fireEvent.click(button("修改用途 image-01"))
  const uses = screen.getByRole("group", { name: "image-01 模型用途" })
  expect(within(uses).getAllByRole("checkbox")).toHaveLength(8)
  fireEvent.click(button("图片理解 · 选择调用方式 image-01"))
  fireEvent.click(button("查看 Gemini 原生文本"))
  fireEvent.click(button("使用 Gemini 原生文本"))
  fireEvent.click(within(uses).getByRole("checkbox", { name: "图片理解" }))
  expect((within(uses).getByRole("checkbox", { name: "图片生成与编辑" }) as HTMLInputElement).disabled).toBe(true)
  fireEvent.click(button("保存设置"))
  await waitFor(() => expect(close).toHaveBeenCalled())
  expect(payload("/api/settings", "PUT").channels[0].groups[0].models[0]).toEqual({
    name: "image-01",
    kinds: ["image"],
  })
})
it("only previews a protocol from the chosen source, including an empty search", async () => {
  methodsFixture()
  await open()
  fireEvent.click(button("管理调用方式"))
  const modal = within(screen.getByRole("dialog", { name: "管理调用方式" }))
  fireEvent.click(modal.getByRole("combobox", { name: "调用方式来源" }))
  fireEvent.click(modal.getByRole("option", { name: "插件" }))
  expect(modal.getByText("尚未导入此类插件")).toBeTruthy()
  fireEvent.click(modal.getByRole("button", { name: "查看全部来源" }))
  expect(modal.getByText("/v1/openai-image")).toBeTruthy()
  fill("搜索调用方式", "not-a-protocol")
  expect(modal.getByText("没有匹配的调用方式")).toBeTruthy()
  expect(modal.queryByText("/v1/openai-image")).toBeNull()
  fireEvent.click(button("完成"))
  expect((button("保存设置") as HTMLButtonElement).disabled).toBe(true)
})

it("arrow keys preview protocols without committing them or moving keyboard focus out of the list", async () => {
  methodsFixture()
  await open()
  fireEvent.click(button("选择调用方式 image-01"))
  const images = button("查看 Images 协议生图")
  const gemini = button("查看 Gemini 协议生图")
  images.focus()
  fireEvent.keyDown(images, { key: "ArrowDown" })
  expect(document.activeElement).toBe(gemini)
  expect(gemini.getAttribute("aria-pressed")).toBe("true")
  expect(images.getAttribute("aria-current")).toBe("true")
  fireEvent.keyDown(gemini, { key: "Home" })
  expect(document.activeElement).toBe(images)
  fireEvent.click(button("取消"))
  expect((button("保存设置") as HTMLButtonElement).disabled).toBe(true)
})

it("shows the built-in channel as a read-only origin regardless of its selected protocol and label", async () => {
  const state = structuredClone(base)
  const channel = state.channels[0]
  Object.assign(channel, { id: "default", protocol: "openai", baseUrl: "https://api.ahabird.com/v1" })
  request.mockResolvedValueOnce(Response.json(state))
  await open()
  const original = field("服务地址")
  expect(original.value).toBe("https://api.ahabird.com")
  const docs = screen.getByRole("link", { name: "官方接入文档" })
  expect(docs.getAttribute("href")).toBe("https://api.ahabird.com/docs")
  expect(docs.getAttribute("rel")).toBe("noopener noreferrer")
  expect(original.readOnly).toBe(true)
  fill("渠道名称", "模型服务")
  fireEvent.click(button("AhaBird API"))
  fill("服务地址", "https://other.example.org")
  expect(field("服务地址").value).toBe("https://api.ahabird.com")
  expect(field("服务地址").readOnly).toBe(true)
  fireEvent.click(button("新增渠道"))
  expect(screen.queryByRole("link", { name: "官方接入文档" })).toBeNull()
  expect(field("服务地址").readOnly).toBe(false)
  fill("渠道名称", "AhaBird")
  fill("服务地址", "https://relay.example.org/proxy/v1")
  fireEvent.click(button("AhaBird API"))
  expect(field("服务地址").readOnly).toBe(false)
  fireEvent.blur(field("服务地址"))
  expect(field("服务地址").value).toBe("https://relay.example.org/proxy/v1")
  fireEvent.click(button("保存设置"))
  await waitFor(() => expect(close).toHaveBeenCalled())
  const channels = payload("/api/settings", "PUT").channels
  expect(channels.map((c: { baseUrl: string }) => c.baseUrl)).toEqual([
    "https://api.ahabird.com",
    "https://relay.example.org/proxy/v1",
  ])
})

it("lets previously customised default channels keep editing their endpoints, including native and proxy paths", async () => {
  const state = structuredClone(base)
  Object.assign(state.channels[0], { id: "default", name: "AhaBird", baseUrl: "https://old.example.com/v1" })
  request.mockResolvedValueOnce(Response.json(state))
  await open()
  expect(field("服务地址").value).toBe("https://old.example.com")
  for (const path of ["/v1", "/v1beta", "/v1beta/openai", "/proxy", "/proxy/v1"]) {
    expect(field("服务地址").readOnly).toBe(false)
    fill("服务地址", "https://old.example.com" + path)
    fireEvent.blur(field("服务地址"))
    expect(field("服务地址").value).toBe("https://old.example.com" + (path === "/v1" ? "" : path))
  }
})

it("keeps per-media visual settings independent, shares model selections with Defaults and saves sound and inspection preferences", async () => {
  methodsFixture()
  await open()
  fireEvent.click(button("偏好设置"))
  const group = (name: string) => within(screen.getByRole("group", { name }))
  fireEvent.click(group("图片画面比例").getByRole("button", { name: "3:4" }))
  fireEvent.click(group("图片分辨率").getByRole("button", { name: "2K" }))
  fireEvent.click(screen.getByRole("combobox", { name: "图片生成与编辑默认模型" }))
  fireEvent.click(screen.getByRole("option", { name: "image-01 · 示例站 / 文案" }))
  fireEvent.click(button("视频"))
  fireEvent.click(group("视频画面比例").getByRole("button", { name: "9:16" }))
  fireEvent.click(group("视频分辨率").getByRole("button", { name: "1080p" }))
  fireEvent.click(button("10 秒"))
  expect(field("画布默认视频时长（秒）").value).toBe("10")
  fireEvent.click(screen.getByRole("switch", { name: "直接生成时预填时长" }))
  fireEvent.click(screen.getByRole("switch", { name: "生成后检查规格" }))
  fireEvent.click(screen.getByRole("switch", { name: "默认生成纯音乐" }))
  fireEvent.click(screen.getByRole("switch", { name: "启用自定义音色接口" }))
  fireEvent.click(screen.getByRole("combobox", { name: "默认语速" }))
  fireEvent.click(screen.getByRole("option", { name: "1.5×" }))
  fill("自定义音色 ID", "voice-A，voice-B")
  fireEvent.click(button("图片"))
  expect(group("图片画面比例").getByRole("button", { name: "3:4" }).getAttribute("aria-pressed")).toBe("true")
  expect(group("图片分辨率").getByRole("button", { name: "2K" }).getAttribute("aria-pressed")).toBe("true")
  fireEvent.click(button("默认模型"))
  expect(screen.getByRole("combobox", { name: "图片生成与编辑默认模型" }).textContent).toContain("文案")
  expect(payload("/api/settings", "PUT")).toBeUndefined()
  fireEvent.click(button("保存设置"))
  await waitFor(() => expect(close).toHaveBeenCalled())
  const settings = payload("/api/settings", "PUT")
  expect(settings.defaults.image).toEqual({ groupId: "writer", model: "image-01" })
  expect(settings.defaultSeconds).toBe(10)
  expect(settings.cloneVoice).toBe(true)
  expect(settings.voices).toEqual(["voice-A", "voice-B"])
  expect(settings.creation).toEqual({
    imageRatio: "3:4",
    imageResolution: "2K",
    videoRatio: "9:16",
    videoResolution: "1080p",
    prefillDuration: true,
    inspectMedia: true,
    instrumental: false,
    speechRate: "1.5",
  })
})

it("does not submit an invalid duration and retains all edits when reopening the preference section", async () => {
  await open()
  fireEvent.click(button("偏好设置"))
  fireEvent.click(button("视频"))
  fill("画布默认视频时长（秒）", "61")
  fireEvent.click(button("默认模型"))
  fireEvent.click(button("保存设置"))
  expect(payload("/api/settings", "PUT")).toBeUndefined()
  expect(screen.getByRole("alert").textContent).toContain("1 至 60")
  expect(screen.getByRole("heading", { name: "创作偏好" })).toBeTruthy()
})

it("shows the effective protocol of each official model and respects purpose-specific changes", async () => {
  const s = methodsFixture()
  const c = s.channels[0]
  Object.assign(c, { id: "default", baseUrl: "https://api.ahabird.com/v1" })
  s.builtinMethods!.push(
    exampleMethod("anthropic-text", "text", "Messages 协议文本"),
    exampleMethod("openai-text", "text", "Responses 协议文本"),
  )
  const expected = [
    ["claude-demo", "anthropic-text"],
    ["gemini-4-example", "gemini-text"],
    ["gpt-5-demo", "openai-text"],
    ["compatible-example", "openai-chat-text"],
  ] as const
  for (const [name, method] of expected) {
    for (const lane of ["text", "vision", "understanding", "audioUnderstanding"] as const) {
      expect(getMethod(s, c, { name, kinds: [lane] }, lane)?.id).toBe(method)
      expect(
        getMethod(s, c, { name, kinds: [lane], methods: { [lane]: "openai-chat-text" } }, lane)?.id,
      ).toBe("openai-chat-text")
    }
  }
  const relay = { ...c, baseUrl: "https://gateway.example/v1", protocol: "openai" as const }
  expect(getMethod(s, relay, { name: "gemini-mock", kinds: ["text"] }, "text")?.id).toBe("openai-chat-text")
  expect(
    initialMethod(s, relay, { name: "test-model", types: ["openai-response"] }, "text").methods?.text,
  ).toBe("openai-text")
  expect(initialMethod(s, relay, { name: "test-model", types: ["anthropic"] }, "text").methods?.text).toBe(
    "anthropic-text",
  )
  expect(
    initialMethod(s, relay, { name: "test-model", types: ["gemini"] }, "understanding").methods
      ?.understanding,
  ).toBe("gemini-text")
})
