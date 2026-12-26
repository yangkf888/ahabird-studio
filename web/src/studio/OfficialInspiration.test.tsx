// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react"
import { Ideas, type Idea } from "./Ideas"
import { inspirationRows } from "./HomeInspiration"
import { UiPreferencesProvider } from "../app/ui/UiPreferencesProvider"

const galleryVideo: Idea = {
  id: "official-canal",
  title: "水乡清晨",
  category: "漫剧",
  body: "晨雾笼罩远处的小船",
  media: "video",
  mode: "video",
  example: true,
  featured: true,
  poster: "/api/inspiration-media/cover",
  preview: "/api/inspiration-media/video",
  author: "水乡工作室",
  sourceUrl: "https://example.org/story",
  output: { ratio: "9:16" },
}
const art: Idea = {
  id: "official-tea",
  title: "白茶包装",
  body: "以山雾为背景拍摄白茶",
  mode: "image",
  media: "image",
  example: true,
  category: "电商",
  featured: false,
  poster: "/api/inspiration-media/teaposter",
  preview: "/api/inspiration-media/tea",
  posterRatio: "4:5",
  output: { ratio: "3:4" },
}
const calls: { url: string; method: string }[] = []
let incoming: Idea[] = []
let saved: Idea[] = []
let cached = false
const by = (name: string) => screen.getByRole("button", { name })
const show = (home = true) => {
  const choose = vi.fn()
  render(
    <UiPreferencesProvider>
      <Ideas homeGo={home ? vi.fn() : undefined} choose={choose} />
    </UiPreferencesProvider>,
  )
  return choose
}
beforeEach(() => {
  cached = false
  incoming = [galleryVideo, art]
  saved = []
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "")
    },
    close(this: HTMLDialogElement) {
      this.removeAttribute("open")
    },
  })
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, opts: RequestInit) => {
      const method = opts.method ?? "GET"
      calls.push({ url, method })
      if (url.startsWith("/api/inspiration-catalog"))
        return Response.json({ state: cached ? "cached" : "ready", items: incoming, checkedAt: 10 })
      if (url === "/api/inspiration" && method === "GET") return Response.json(saved)
      if (url === "/api/inspiration" && method === "POST") {
        const item = JSON.parse(String(opts.body))
        saved = [...saved, { id: "local-saved", liked: true, ...item }]
        return Response.json({ id: "local-saved" })
      }
      throw Error("Unexpected request " + url)
    }),
  )
})
afterEach(() => {
  cleanup()
  calls.length = 0
  vi.unstubAllGlobals()
})
it("loads posters, attributes the original source, and retrieves video only on explicit play", async () => {
  const choose = show()
  await screen.findByText(galleryVideo.title)
  expect(screen.queryByText(art.title)).toBeNull()
  expect(document.querySelector(".home-idea img")?.getAttribute("src")).toBe(galleryVideo.poster)
  fireEvent.click(by("查看灵感 水乡清晨"))
  const details = screen.getByRole("dialog")
  expect(within(details).getByText("水乡工作室")).toBeTruthy()
  expect(within(details).getByRole("link", { name: "查看来源" }).getAttribute("href")).toBe(galleryVideo.sourceUrl)
  expect(details.querySelector("video")).toBeNull()
  fireEvent.click(by("播放预览视频"))
  expect(details.querySelector("video")?.getAttribute("src")).toBe(galleryVideo.preview)
  fireEvent.error(details.querySelector("video")!)
  expect(within(details).getByText(/仍可使用提示词/)).toBeTruthy()
  fireEvent.click(by("带入创作"))
  expect(choose).toHaveBeenCalledWith({
    mode: "video",
    message: galleryVideo.body,
    assets: [],
    skillId: undefined,
    output: { ratio: "9:16" },
  })
  expect(calls.every((c) => c.method === "GET" && c.url.startsWith("/api/inspiration"))).toBe(true)
})
it("saves just the selected prompt locally, with no duplicate card and no external write", async () => {
  show()
  fireEvent.click(await screen.findByRole("button", { name: "收藏 水乡清晨" }))
  await screen.findByRole("button", { name: "取消收藏 水乡清晨" })
  expect(saved).toEqual([
    { id: "local-saved", liked: true, title: galleryVideo.title, mode: "video", body: galleryVideo.body },
  ])
  expect(calls.filter((x) => x.method !== "GET")).toEqual([{ url: "/api/inspiration", method: "POST" }])
  fireEvent.click(by("收藏"))
  expect(screen.getAllByText(galleryVideo.title)).toHaveLength(1)
  expect(document.querySelector(".home-idea img")?.getAttribute("src")).toBe(galleryVideo.poster)
})
it("uses built-in artwork on a first empty fetch and preserves the selected filter across an update", async () => {
  incoming = []
  show()
  await waitFor(() => expect(calls).toHaveLength(2))
  expect(screen.getByText("茶饮计时应用图标")).toBeTruthy()
  fireEvent.click(by("视频"))
  incoming = [galleryVideo, art]
  fireEvent.click(by("刷新官方灵感"))
  await screen.findByText(galleryVideo.title)
  expect(by("视频").getAttribute("aria-pressed")).toBe("true")
  expect(screen.queryByText(art.title)).toBeNull()
  expect(calls.at(-1)).toEqual({ url: "/api/inspiration-catalog?refresh=1", method: "GET" })
  cached = true
  fireEvent.click(by("刷新官方灵感"))
  await screen.findByText(/已保留上次/)
  expect(by("查看灵感 水乡清晨")).toBeTruthy()
})
it("uses high resolution only on opening; search, fallback poster and manual frame review work", async () => {
  const choose = show(false)
  await screen.findByText(art.title)
  fireEvent.change(screen.getByPlaceholderText("搜索灵感和提示词"), { target: { value: "山雾" } })
  expect(screen.queryByText(galleryVideo.title)).toBeNull()
  expect(document.querySelector(".st-idea img")?.getAttribute("src")).toBe(art.poster)
  fireEvent.click(screen.getByText(art.title))
  const dialog = screen.getByRole("dialog")
  expect(dialog.querySelector("img")?.getAttribute("src")).toBe(art.preview)
  expect(within(dialog).getByText(/封面 4:5.*带入画幅 3:4/)).toBeTruthy()
  fireEvent.error(dialog.querySelector("img")!)
  expect(dialog.querySelector("img")?.getAttribute("src")).toBe(art.poster)
  fireEvent.click(by("带入创作"))
  expect(choose.mock.calls[0][0]).toMatchObject({ mode: "image", output: { ratio: "3:4" }, message: art.body })
})
it("merges matching curated offline and online examples and retains personal items", () => {
  const pack = inspirationRows([], "精选")
  const cloud = {
    ...pack[0],
    preview: "/api/inspiration-media/online",
    id: "official-same",
    poster: "/api/inspiration-media/online-poster",
  }
  const personal = { id: "p", mode: "image", body: cloud.body, title: cloud.title, liked: true }
  const all = inspirationRows([personal], "全部", [cloud, art, galleryVideo])
  expect(all).toHaveLength(3)
  expect(all[0]).toMatchObject({
    id: "p",
    liked: true,
    poster: cloud.poster,
    fallbackPoster: pack[0].poster,
    example: false,
  })
  expect(inspirationRows([], "电商", [art, galleryVideo])).toHaveLength(1)
  expect(inspirationRows([], "漫剧", [art, galleryVideo])[0].id).toEqual(galleryVideo.id)
})
