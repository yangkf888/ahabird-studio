// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { editObjectStorage, linkReference, StorageDialogs, StorageNotice } from "./ObjectStorage"
import { ChannelLaunch, takeChannelLaunch } from "./config/ChannelLaunch"

const api = vi.fn<typeof fetch>()
const key = "synthetic-launch-only"
const launchHash = new URLSearchParams({
  baseUrl: "https://gateway.example.com/",
  apiKey: key,
  channelName: "灵光鸟",
  groupName: "演示",
  autoSync: "1",
}).toString()
const group = {
  channelId: "first",
  groupId: "g",
  channelName: "站点甲",
  groupName: "分组甲",
  hasKey: true,
  protocol: "ahabird",
  baseUrl: "https://first.example.com/v1",
}
const other = {
  ...group,
  channelId: "second",
  groupId: "b",
  channelName: "站点乙",
  groupName: "分组乙",
  baseUrl: "https://second.example.com/v1",
}
const config = {
  version: "stored",
  modelsVersion: "models",
  source: "follow",
  uploadGroups: [group, other],
  relay: null,
  configured: false,
  hasCredentials: false,
  strategy: "auto",
  linkType: "signed",
  region: "auto",
  bucket: "",
  prefix: "media",
  forcePathStyle: true,
  expiresIn: 3600,
  endpoint: "",
  publicBaseUrl: "",
}
const click = (name: string | RegExp, role = "button") => fireEvent.click(screen.getByRole(role, { name }))
const select = (name: string, option: string | RegExp) => {
  click(name, "combobox")
  click(option, "option")
}
const input = (name: string) => screen.getByRole("textbox", { name }) as HTMLInputElement
const body = (index: number) => JSON.parse(String(api.mock.calls[index][1]?.body))
beforeEach(() => {
  vi.stubGlobal("fetch", api)
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "")
    },
    close(this: HTMLDialogElement) {
      this.removeAttribute("open")
    },
  })
})
afterEach(() => {
  cleanup()
  history.replaceState(null, "", "/")
  api.mockReset()
  vi.unstubAllGlobals()
})
async function open() {
  api.mockResolvedValueOnce(Response.json(config))
  render(<StorageDialogs />)
  act(() => {
    editObjectStorage()
  })
  await screen.findByRole("button", { name: "跟随模型渠道" })
}
it("a manual link requires an explicit destination if several AhaBird groups are ready", async () => {
  api.mockResolvedValueOnce(Response.json(config))
  render(<StorageDialogs />)
  act(() => {
    linkReference("file", "参考图.png")
  })
  await screen.findByRole("combobox", { name: "上传渠道" })
  expect(screen.queryByRole("button", { name: "上传并生成外链" })).toBeNull()
  select("上传渠道", "站点乙")
  expect(screen.getByText("https://second.example.com/v1/media/uploads")).toBeTruthy()
  expect(api).toHaveBeenCalledTimes(1)
  api.mockResolvedValueOnce(
    Response.json({
      url: "https://cdn.example.com/object",
      expiresAt: "2026-12-31T00:00:00.000Z",
      assetExpiresAt: "2027-01-01T00:00:00.000Z",
    }),
  )
  click("上传并生成外链")
  await screen.findByRole("button", { name: "复制外链" })
  expect(body(1)).toEqual({ assetId: "file", version: "stored", modelsVersion: "models", groupId: "b" })
  expect(screen.getByText(/预计到期时间/)).toBeTruthy()
  expect(screen.getByText(/素材保留至/)).toBeTruthy()
})
it("keeps relay and S3 drafts separate and submits just the selected fields with no model or storage keys", async () => {
  await open()
  click("指定上传渠道")
  select("上传渠道", "站点甲")
  select("上传协议", /通用表单/)
  fireEvent.change(input("上传路径"), { target: { value: "/images/upload" } })
  fireEvent.change(input("外链字段"), { target: { value: "payload.0.src" } })
  click(/S3 对象存储/)
  fireEvent.change(input("存储桶名称（Bucket）"), { target: { value: "my-bucket" } })
  click(/中转站上传/)
  expect(input("上传路径").value).toBe("/images/upload")
  expect(input("外链字段").value).toBe("payload.0.src")
  expect(screen.getByText("POST https://first.example.com/images/upload")).toBeTruthy()
  api.mockResolvedValueOnce(Response.json({ ok: true, hostname: "files.example.com" }))
  click("测试上传")
  await screen.findByText(/上传和读取验证通过/)
  expect(api.mock.calls[1][0]).toBe("/api/object-storage/channel-test")
  expect(screen.getByRole("dialog")).toBeTruthy()
  api.mockResolvedValueOnce(Response.json({ ...config, source: "relay" }))
  click("保存配置")
  await screen.findByText(/上传通道已保存/)
  expect(api.mock.calls[2][0]).toBe("/api/object-storage/channel")
  expect(api.mock.calls[2][1]?.method).toBe("PUT")
  expect(body(1)).toEqual(body(2))
  expect(body(2)).toEqual({
    source: "relay",
    version: "stored",
    modelsVersion: "models",
    groupId: "g",
    format: "multipart",
    auth: "bearer",
    path: "/images/upload",
    strategy: "auto",
    field: "file",
    urlPath: "payload.0.src",
  })
})
it("stale saved channels do not select an unintended replacement on open", async () => {
  api.mockResolvedValueOnce(
    Response.json({
      ...config,
      source: "relay",
      uploadGroups: [group],
      relay: { ...group, baseUrl: "https://former.example.com/v1", format: "ahabird", strategy: "auto" },
    }),
  )
  render(<StorageDialogs />)
  act(() => {
    editObjectStorage()
  })
  expect((await screen.findByRole("alert")).textContent).toContain("更改地址")
  click("保存配置")
  expect(api).toHaveBeenCalledTimes(1)
  expect(screen.getByRole("combobox", { name: "上传渠道" }).textContent).toBe("请选择渠道")
})
it("the shared generation confirmation shows the relay and the actual files, with no S3 messaging", () => {
  render(
    <StorageNotice
      upload={{
        source: "relay",
        channelName: "专用中转",
        groupName: "商品图",
        format: "ahabird",
        endpoint: "https://gateway.example.com/v1/media/uploads",
        files: ["输入.png"],
      }}
    />,
  )
  expect(screen.getByText(/专用中转/).textContent).toContain("商品图")
  expect(screen.getByText("输入.png")).toBeTruthy()
  expect(screen.queryByText(/存储桶/)).toBeNull()
})
it("a hash handoff is scrubbed on arrival and a cancelled connection makes no request", () => {
  history.replaceState(null, "", "/?view=home#" + launchHash)
  render(<ChannelLaunch />)
  expect(location.search).toBe("?view=home")
  expect(location.hash).toBe("")
  expect(screen.getByText("https://gateway.example.com/v1")).toBeTruthy()
  expect(document.body.innerHTML).not.toContain(key)
  click("取消")
  expect(screen.queryByRole("dialog")).toBeNull()
  expect(api).not.toHaveBeenCalled()
})
it("only after confirmation, autoSync discovers models with the incoming key and adds their inferred purposes", async () => {
  history.replaceState(null, "", "/#" + launchHash)
  api
    .mockResolvedValueOnce(Response.json({ version: "prior" }))
    .mockResolvedValueOnce(
      Response.json([
        { name: "demo-image", types: [] },
        { name: "demo-video", types: [] },
      ]),
    )
    .mockResolvedValueOnce(Response.json({ channelName: "灵光鸟", groupName: "演示", added: 2 }))
  render(<ChannelLaunch />)
  expect(api).not.toHaveBeenCalled()
  click("连接并同步模型")
  await screen.findByText(/已添加 2 个新模型/)
  expect(api.mock.calls.map((x) => x[0])).toEqual([
    "/api/settings",
    "/api/settings/discover",
    "/api/settings/connect",
  ])
  expect(body(1)).toMatchObject({ apiKey: key, baseUrl: "https://gateway.example.com/v1", version: "prior" })
  expect(body(2).models).toEqual([
    { name: "demo-image", kinds: ["image"] },
    { name: "demo-video", kinds: ["video"] },
  ])
  expect(document.body.innerHTML).not.toContain(key)
  expect(location.href).not.toContain(key)
})
it("a discovery failure does not overwrite settings and connecting without discovery is explicit", async () => {
  history.replaceState(null, "", "/#" + launchHash)
  api
    .mockResolvedValueOnce(Response.json({ version: "one" }))
    .mockResolvedValueOnce(Response.json({ message: "没有模型列表" }, { status: 422 }))
  render(<ChannelLaunch />)
  click("连接并同步模型")
  await screen.findByText("没有模型列表")
  expect(api.mock.calls).toHaveLength(2)
  api
    .mockResolvedValueOnce(Response.json({ version: "two" }))
    .mockResolvedValueOnce(Response.json({ channelName: "灵光鸟", groupName: "演示", added: 0 }))
  click("仅连接")
  await waitFor(() => expect(api.mock.calls).toHaveLength(4))
  expect(body(3)).toMatchObject({ apiKey: key, version: "two", models: [] })
  expect(await screen.findByText(/直接用于上传/)).toBeTruthy()
})
it("ambiguous launch parameters, credential queries, insecure hosts, and missing fragment origins are refused", () => {
  for (const route of [
    "/?apiKey=" + key,
    "/?baseUrl=https://gateway.example.com#apiKey=" + key,
    "/#" + launchHash + "&apiKey=duplicate",
    "/#" + launchHash + "&baseurl=https://else.example.com",
    "/#baseUrl=http://gateway.example.com&apiKey=" + key,
  ]) {
    history.replaceState(null, "", route)
    const result = takeChannelLaunch()
    expect(typeof result).toBe("string")
    expect(result).not.toContain(key)
    expect(location.href).not.toContain(key)
  }
  expect(api).not.toHaveBeenCalled()
})
