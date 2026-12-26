// @vitest-environment jsdom
import { existsSync } from "node:fs"
import { resolve } from "node:path"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { UiPreferencesProvider } from "../app/ui/UiPreferencesProvider"
import { homeSkillIds } from "../features/creation/PopularSkills"
import { inspirationRows } from "./HomeInspiration"
import { Welcome } from "./Welcome"

vi.mock("../features/creation/CreationSky", () => ({ CreationSky: () => null }))
const go = vi.fn()
const sent: {
  projectType: string
  draft: { message: string; skillId?: string; duration?: number; output?: { duration?: number } }
}[] = []
const catalog = homeSkillIds.map((id) => ({
  id,
  title: id,
  categoryId: "commerce",
  execution: { kind: "builtin" },
}))
const reply = (body: unknown) => new Response(JSON.stringify(body))
const button = (name: string) => screen.getByRole("button", { name })
const tab = (name: string) => screen.getByRole("tab", { name })
const message = () => screen.getByRole("textbox", { name: "创作需求" }) as HTMLTextAreaElement
const type = (text: string) => fireEvent.change(message(), { target: { value: text } })
const start = async () => {
  render(
    <UiPreferencesProvider>
      <main>
        <Welcome scope="preview" go={go} />
      </main>
    </UiPreferencesProvider>,
  )
  await screen.findByText("热门 Skill")
}
beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, options?: RequestInit) => {
      switch (input) {
        case "/api/skills":
          return reply(catalog)
        case "/api/projects?limit=6":
          return reply({ items: [], nextCursor: null })
        case "/api/settings":
          return reply({})
        case "/api/models":
          return reply({ scenes: {} })
        case "/api/inspiration-catalog":
          return reply({state:"unavailable",items:[]})
        case "/api/inspiration":
          return reply([])
        case "/api/projects": {
          const body = JSON.parse(String(options?.body))
          sent.push(body)
          return reply({ item: { id: "local-example", projectType: body.projectType } })
        }
        default:
          throw new Error("Unexpected request " + input)
      }
    }),
  )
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
  vi.unstubAllGlobals()
  go.mockClear()
  sent.length = 0
  sessionStorage.clear()
})
describe("personal creation homepage", () => {
  it.each([
    ["创作", "canvas", true],
    ["小说", "novel", false],
    ["漫剧", "comic", false],
    ["电商", "commerce", true],
  ] as const)("creates a %s project from the selected tab", async (label, kind, canRun) => {
    await start()
    fireEvent.click(tab(label))
    type("想写小说也要沿用当前标签")
    fireEvent.click(button("发送创作需求"))
    await waitFor(() => expect(go).toHaveBeenCalledWith("/" + kind + "/local-example"))
    expect(sent).toHaveLength(1)
    expect(sent[0].projectType).toBe(kind)
    expect(!!sessionStorage.getItem("studio:pending:local-example")).toBe(canRun)
  })
  it("keeps separate drafts, keyboard selection and installed skill identities", async () => {
    await start()
    type("画布草稿")
    const rail = screen.getByRole("region", { name: "热门 Skill" })
    const cards = within(rail).getAllByRole("button", { name: /^使用/ })
    expect(cards).toHaveLength(12)
    expect(cards.slice(0, 6).map((card) => card.textContent)).toEqual([
      "ads_ugc",
      "creative_strategy",
      "viral_remake_ugc",
      "image_storyboard_comic",
      "image_hero",
      "skill_134425c16f37",
    ])
    fireEvent.click(cards[1])
    fireEvent.keyDown(tab("创作"), { key: "ArrowRight" })
    expect(tab("小说").getAttribute("aria-selected")).toBe("true")
    expect(message().value).toBe("")
    type("第二份稿")
    fireEvent.keyDown(tab("小说"), { key: "Home" })
    expect(message().value).toBe("画布草稿")
    expect(button("使用creative_strategy").getAttribute("aria-pressed")).toBe("true")
    fireEvent.click(button("发送创作需求"))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].draft.skillId).toBe("creative_strategy")
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => url === "/api/skills")).toHaveLength(1)
  })
  it("keeps a video without duration local until a time is set", async () => {
    await start()
    fireEvent.click(screen.getByRole("combobox", { name: "创作方式" }))
    fireEvent.click(screen.getByRole("option", { name: "视频" }))
    type("拍一段白茶广告")
    fireEvent.click(button("发送创作需求"))
    expect(screen.getByRole("alert").textContent).toContain("视频时长")
    expect(sent).toHaveLength(0)
    fireEvent.change(screen.getByLabelText("视频秒数"), { target: { value: "6" } })
    fireEvent.click(button("发送创作需求"))
    await waitFor(() => expect(sent[0]?.draft.output?.duration).toBe(6))
  })
  it("opens inspiration details and returns to the editor without auto-submitting", async () => {
    await start()
    fireEvent.click(button("查看灵感 茶饮计时应用图标"))
    fireEvent.click(button("带入创作"))
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(message().value).toContain("泡茶计时")
    expect(screen.getByRole("combobox", { name: "画幅" }).textContent).toBe("1:1")
    expect(sent).toHaveLength(0)
  })
  it("uses packaged covers and keeps a saved sample's cover, category and favorite state", () => {
    const examples = inspirationRows([], "精选")
    expect(examples).toHaveLength(16)
    for (const row of examples) {
      expect(row.poster).toMatch(/^\/home\/inspiration\/[a-z-]+\.webp$/)
      expect(existsSync(resolve("public", row.poster!.slice(1)))).toBe(true)
    }
    const first = examples[0]
    const mine = { id: "saved", title: first.title, mode: first.mode, body: first.body, liked: true }
    expect(inspirationRows([mine], "收藏")).toEqual([
      expect.objectContaining({ id: "saved", poster: first.poster, liked: true }),
    ])
    expect(inspirationRows([mine], "全部")).toHaveLength(16)
    expect(inspirationRows([mine], "电商").some((i) => i.id === "saved")).toBe(true)
    expect(inspirationRows([mine], "视频")).toHaveLength(0)
  })
})
