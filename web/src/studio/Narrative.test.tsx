// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { UiPreferencesProvider } from "../app/ui/UiPreferencesProvider"
import { emptyDraft } from "./common"
import type { Revision, Work } from "./Project"
import { Narrative } from "./Narrative"
import { ComicCanon, NovelDirectory } from "./ManuscriptDirectory"

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

const created = "2026-01-01T00:00:00Z"
const rev = (id: string, stage: string, chapter: number, title: string, adopted = true): Revision => ({
  id,
  stage,
  chapter,
  title,
  adopted,
  created,
  origin: "manual",
  characters: 8,
  sources: [],
})
const sample = (revisions: Revision[], projectType: "novel" | "comic" = "novel"): Work => ({
  project: {
    id: "test",
    title: "海湾",
    projectType,
    stateVersion: 1,
    coverAssetId: null,
    createdAt: created,
    updatedAt: created,
  },
  revisions,
  active: [],
  conversationId: "main",
  conversations: [],
  messages: [],
  draft: emptyDraft(),
})
const btn = (name: string) => screen.getByRole("button", { name })
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const mount = (work: Work) =>
  render(
    <UiPreferencesProvider>
      <Narrative
        work={work}
        scope="qa"
        go={vi.fn()}
        refresh={vi.fn()}
        panelOpen
        openPanel={vi.fn()}
        assistant={(guide) => <aside>{guide}</aside>}
      />
    </UiPreferencesProvider>,
  )

describe("personal manuscript and episode desks", () => {
  it("filters chapters by title and approval without losing their chapter numbers", () => {
    const select = vi.fn(),
      create = vi.fn()
    render(
      <UiPreferencesProvider>
        <NovelDirectory
          work={sample([
            rev("draft", "draft", 1, "海风"),
            rev("pending", "outline", 2, "新的一章", false),
            rev("plan", "outline", 3, "码头"),
          ])}
          count={3}
          step={2}
          chapter={1}
          disabled={false}
          select={select}
          create={create}
        />
      </UiPreferencesProvider>,
    )
    const chapters = within(screen.getByRole("navigation", { name: "章节目录" }))
    expect(chapters.getAllByRole("button")).toHaveLength(3)
    fireEvent.click(btn("有正文"))
    fireEvent.click(chapters.getByRole("button", { name: /海风/ }))
    expect(select).toHaveBeenCalledWith(5, 1)
    fireEvent.click(btn("待核对"))
    expect(chapters.getAllByRole("button")).toHaveLength(1)
    expect(chapters.getByText(/第 2 章/)).toBeTruthy()
    fireEvent.click(btn("全部"))
    fireEvent.change(screen.getByRole("searchbox", { name: "搜索章节" }), { target: { value: "码头" } })
    fireEvent.click(chapters.getByRole("button", { name: /码头/ }))
    expect(select).toHaveBeenLastCalledWith(3, 3)
    fireEvent.click(btn("新增一章"))
    expect(create).toHaveBeenCalledOnce()
  })
  it("never writes the previous chapter when loading the next manuscript fails", async () => {
    let shouldFail = true
    const calls = vi.fn(async (path: string) => {
      if (path === "/api/work/test/first") return reply({ body: "来自第一章的文稿" })
      if (path === "/api/work/test/second")
        return shouldFail ? reply({ message: "读取失败，请重试。" }, 503) : reply({ body: "第二章已恢复" })
      throw new Error(path)
    })
    vi.stubGlobal("fetch", calls)
    localStorage.setItem("qa:test:writing", JSON.stringify({ chapter: 1, step: 5 }))
    mount(sample([rev("first", "draft", 1, "一"), rev("second", "draft", 2, "二")]))
    await screen.findByText("来自第一章的文稿")
    fireEvent.click(btn("阅读下一章"))
    await screen.findByText("读取失败，请重试。")
    expect(screen.queryByText("来自第一章的文稿")).toBeNull()
    expect(btn("保存版本").hasAttribute("disabled")).toBe(true)
    expect(btn("采用此版").hasAttribute("disabled")).toBe(true)
    expect(btn("生成新版").hasAttribute("disabled")).toBe(true)
    shouldFail = false
    fireEvent.click(btn("重新读取文稿"))
    await screen.findByText("第二章已恢复")
    expect(calls.mock.calls.map((c) => c[0])).toEqual([
      "/api/work/test/first",
      "/api/work/test/second",
      "/api/work/test/second",
    ])
  })
  it("keeps drafts on the correct page and never adopts when saving a version", async () => {
    const writes: unknown[] = []
    vi.stubGlobal("fetch", async (path: string, options: RequestInit) => {
      writes.push({ path, body: JSON.parse(String(options.body)) })
      return reply(rev("saved", "brief", 0, "创作简报", false))
    })
    mount(sample([]))
    const edit = () => screen.getByRole("textbox", { name: "创作简报" }) as HTMLTextAreaElement
    fireEvent.change(await screen.findByRole("textbox", { name: "创作简报" }), { target: { value: "写一封来信" } })
    fireEvent.click(btn("故事架构"))
    expect(((await screen.findByRole("textbox", { name: "小说设定" })) as HTMLTextAreaElement).value).toBe("")
    fireEvent.click(btn("创作简报"))
    await waitFor(() => expect(edit().value).toBe("写一封来信"))
    expect(writes).toHaveLength(0)
    fireEvent.click(btn("保存版本"))
    await waitFor(() => expect(screen.getByText("版本已保存。")).toBeTruthy())
    expect(writes).toEqual([
      {
        path: "/api/work/test/save",
        body: expect.objectContaining({ chapter: 0, stage: "brief", body: "写一封来信" }),
      },
    ])
  })
  it("only lists adopted scripts and production documents, and opens the correct episode", async () => {
    const select = vi.fn()
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => reply({ body: "**夜景**\n\n沿岸亮起灯光。" })),
    )
    render(
      <ComicCanon
        chapter={1}
        work={sample(
          [
            rev("pending", "script", 1, "未采用", false),
            rev("source", "source", 1, "原文"),
            rev("lights", "shots", 2, "沿岸分镜"),
          ],
          "comic",
        )}
        select={select}
      />,
    )
    expect(screen.queryByText("未采用")).toBeNull()
    expect(screen.queryByText("原文")).toBeNull()
    fireEvent.click(btn("查看全文"))
    expect((await screen.findByText("夜景")).tagName).toBe("STRONG")
    fireEvent.click(btn("打开文稿"))
    expect(select).toHaveBeenCalledWith(3, 2)
  })
  it("continues a complete episode from the next source without starting a model request", async () => {
    const requests = vi.fn(async (path: string) => {
      if (path === "/api/jobs/writing-options") return reply({})
      if (path === "/api/work/test/script") return reply({ body: "第一集剧本" })
      if (path === "/api/work/test/another") return reply({ body: "第二集原文" })
      throw new Error(path)
    })
    vi.stubGlobal("fetch", requests)
    localStorage.setItem("qa:test:writing", JSON.stringify({ chapter: 1, step: 1 }))
    mount(
      sample(
        [
          ...["source", "script", "subjects", "shots"].map((s) => rev(s, s, 1, s)),
          rev("another", "source", 2, "第二集"),
        ],
        "comic",
      ),
    )
    await screen.findByText("第一集剧本")
    fireEvent.click(btn("剧集圣经"))
    expect(screen.queryByRole("button", { name: "生成新版" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: /返回第 1 集/ }))
    fireEvent.click(btn("继续下一集"))
    await screen.findByText("第二集原文")
    expect(btn("小说原文").getAttribute("aria-pressed")).toBe("true")
    expect(screen.getByRole("button", { name: "下一步 · 正式剧本" })).toBeTruthy()
    expect(requests.mock.calls.some((c) => c[0].includes("/jobs/prepare"))).toBe(false)
  })
})
