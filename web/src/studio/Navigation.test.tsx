// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, it, expect, vi } from "vitest"
import { UiPreferencesProvider } from "../app/ui/UiPreferencesProvider"
import { HomeHeader, Navigation } from "./Navigation"
import { SettingsPanel } from "./Settings"

afterEach(() => {
  cleanup()
  localStorage.removeItem("sidebar_collapsed")
  vi.unstubAllGlobals()
})
describe("personal studio navigation", () => {
  it("opens the personal GitHub repository from the home header in a separate tab", () => {
    render(<HomeHeader go={vi.fn()} />)
    const header = within(screen.getByRole("banner"))
    const link = header.getByRole("link", { name: "GitHub 开源仓库" })
    expect(link.getAttribute("href")).toBe("https://github.com/yangkf888/ahabird-studio")
    expect(link.getAttribute("target")).toBe("_blank")
    expect(link.getAttribute("rel")?.split(" ")).toEqual(expect.arrayContaining(["noopener", "noreferrer"]))
    expect(link.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
  })

  it.each(["/", "/assets", "/canvas/local-example"])(
    "has no relay shortcut on %s and retains model and storage controls",
    (path) => {
      const go = vi.fn()
      render(
        <UiPreferencesProvider>
          <Navigation path={path} project={path.startsWith("/canvas/")} create={vi.fn()} go={go} />
          {path === "/" && <HomeHeader go={go} />}
        </UiPreferencesProvider>,
      )
      expect(screen.getByRole("button", { name: "模型设置" })).toBeTruthy()
      expect(screen.getByRole("button", { name: "对象存储" })).toBeTruthy()
      const online = screen.getByRole("link", { name: "在线版" })
      expect(online.getAttribute("href")).toBe("https://ahabird.com/create")
      expect(online.getAttribute("rel")).toBe("noopener noreferrer")
      expect(screen.queryByRole("button", { name: "个人空间" })).toBeNull()
      expect(screen.queryByText("本机工作空间")).toBeNull()
      expect(screen.getByRole("button", { name: "项目" })).toBeTruthy()
      if (path.startsWith("/canvas/")) expect(screen.queryByRole("button", { name: "切换侧栏" })).toBeNull()
      expect(screen.queryByRole("link", { name: /API/ })).toBeNull()
      expect(document.querySelector('a[href*="api.ahabird.com"]')).toBeNull()
    },
  )
  it.each(["/", "/canvas/sample", "/novel/sample", "/comic/sample"])(
    "offers the original attribution and local corresponding source from %s",
    (path) => {
      Object.assign(HTMLDialogElement.prototype, {
        showModal(this: HTMLDialogElement) {
          this.setAttribute("open", "")
        },
        close(this: HTMLDialogElement) {
          this.removeAttribute("open")
        },
      })
      render(
        <UiPreferencesProvider>
          <Navigation path={path} project={path !== "/"} go={vi.fn()} create={vi.fn()} />
        </UiPreferencesProvider>,
      )
      fireEvent.click(screen.getByRole("button", { name: "关于与源码" }))
      const dialog = within(screen.getByRole("dialog", { name: "关于与源码" }))
      expect(dialog.getByRole("link", { name: "AhaBird Studio · 灵光鸟" }).getAttribute("href")).toBe(
        "https://ahabird.com/",
      )
      for (const [label, url] of [
        ["个人版使用指南", "https://ahabird.com/studio"],
        ["产品与版本", "https://ahabird.com/about"],
      ]) {
        const entry = dialog.getByRole("link", { name: label })
        expect(entry.getAttribute("href")).toBe(url)
        expect(entry.getAttribute("target")).toBe("_blank")
        expect(entry.getAttribute("rel")).toBe("noopener noreferrer")
      }
      const link = dialog.getByRole("link", { name: "下载当前版本源码" })
      expect(link.getAttribute("href")).toBe("/legal/AhaBird-Studio-source.zip")
      expect(link.hasAttribute("download")).toBe(true)
      for (const [name, file] of [
        ["许可原文", "LICENSE.txt"],
        ["署名与附加条款", "NOTICE.txt"],
        ["第三方声明", "THIRD-PARTY.txt"],
        ["SHA-256 校验值", "AhaBird-Studio-source.zip.sha256"],
      ]) {
        expect(dialog.getByRole("link", { name }).getAttribute("href")).toBe("/legal/" + file)
      }
      expect(dialog.getByText(/不提供担保/)).toBeTruthy()
      fireEvent.click(dialog.getByRole("button", { name: "关闭" }))
      expect(screen.queryByRole("dialog")).toBeNull()
    },
  )
  it("keeps the sidebar toggle on the home rail and preserves the project and help shortcuts", () => {
    const go = vi.fn()
    render(
      <UiPreferencesProvider>
        <Navigation path="/" project={false} create={vi.fn()} go={go} />
        <HomeHeader go={go} />
      </UiPreferencesProvider>,
    )
    const toggle = screen.getByRole("button", { name: "切换侧栏" })
    expect(toggle.closest("aside")).toBeTruthy()
    expect(toggle.title).toBe("收起侧栏")
    expect(toggle.getAttribute("aria-expanded")).toBe("true")
    fireEvent.click(toggle)
    expect(toggle.title).toBe("展开侧栏")
    expect(toggle.getAttribute("aria-expanded")).toBe("false")
    expect(localStorage.getItem("sidebar_collapsed")).toBe("true")
    fireEvent.click(toggle)
    expect(toggle.title).toBe("收起侧栏")
    expect(localStorage.getItem("sidebar_collapsed")).toBe("false")
    fireEvent.click(screen.getByRole("button", { name: "项目" }))
    expect(go).toHaveBeenCalledWith("/projects")
    fireEvent.click(screen.getByRole("button", { name: "灵感库" }))
    expect(go).toHaveBeenCalledWith("/inspiration")
    expect(screen.getByRole("button", { name: "帮助" })).toBeTruthy()
  })

  it("still offers a key link only for the AhaBird protocol in model settings", async () => {
    const data = {
      schemaVersion: 2,
      version: "test",
      channels: [
        {
          id: "default",
          name: "AhaBird",
          enabled: true,
          protocol: "ahabird",
          baseUrl: "https://api.ahabird.com/v1",
          format: "openai",
          groups: [{ id: "key-default", name: "默认分组", enabled: true, models: [] }],
        },
      ],
      defaults: {},
      agent: { history: 12, maxCalls: 4, reasoningEffort: "auto", instructions: "" },
      protocol: "ahabird",
      baseUrl: "https://api.ahabird.com/v1",
      overrides: {},
      defaultSeconds: 5,
      agentTools: true,
      cloneVoice: false,
      text: [],
      vision: [],
      understanding: [],
      image: [],
      video: [],
      audio: [],
      music: [],
      voices: [],
    }
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(data))),
    )
    render(<SettingsPanel />)
    expect((await screen.findByRole("link", { name: "获取 API Key" })).getAttribute("href")).toBe(
      "https://api.ahabird.com",
    )
    fireEvent.click(screen.getByRole("button", { name: /兼容接口/ }))
    expect(screen.queryByRole("link", { name: "获取 API Key" })).toBeNull()
  })
})
