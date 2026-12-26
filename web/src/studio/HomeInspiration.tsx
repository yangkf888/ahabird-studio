import { useEffect, useRef, useState, type ReactNode } from "react"
import { ArrowUpRight, Bookmark, BookmarkCheck, Compass, Film } from "lucide-react"
import examples from "../features/creation/inspiration-examples.json"
import type { Idea } from "./Ideas"
import { IdeaCover } from "./OfficialInspiration"
import { mediaPath } from "../features/assets/api"
import type { Go } from "./common"

const categories = ["精选", "全部", "收藏", "图片", "视频", "电商", "漫剧", "通用"] as const
type Section = (typeof categories)[number]
const artwork: Idea[] = examples.map((example) => ({
  ...example,
  id: "home-" + example.id,
  poster: "/home/inspiration/" + example.id + ".webp",
  media: "image",
  mode: "image",
  output: { ratio: example.ratio },
  example: true,
}))
const exampleArt: Record<string, string> = {
  ads_ugc: "comic-styles/live_action_pro",
  ecommerce_detail_images: "skill-categories/image",
  drama_novel_to_short_script: "comic-styles/guofeng_3d_anime",
  short_drama_full_pipeline: "skill-categories/drama",
  alien_duo_director: "comic-styles/sci_fi_realistic",
  script_to_film_pipeline: "comic-styles/anime_guyan",
  commerce_demo: "skill-categories/commerce",
  image_multi_view: "skill-categories/quality",
  video_transition: "skill-categories/video",
  story_development: "comic-styles/xianxia_live_pro",
  creative_strategy: "skill-categories/creative",
}

export function inspirationRows(items: Idea[], section: Section, official: Idea[] = []) {
  const saved = items.filter((i) => !i.example)
  const used = new Set<string>()
  const gallery = official.length ? official : artwork
  const originals = [...gallery, ...items.filter((i) => i.example)].map((item) => {
    const copy = saved.find(
      (i) =>
        !used.has(i.id) &&
        !i.assetId &&
        !i.assets?.length &&
        !i.output &&
        i.skillId === item.skillId &&
        i.title === item.title &&
        i.mode === item.mode &&
        i.body === item.body,
    )
    if (copy) used.add(copy.id)
    return {
      ...item,
      ...(copy ? { id: copy.id, liked: copy.liked, example: false } : {}),
      poster:
        item.poster ||
        (item.skillId && exampleArt[item.skillId] ? "/images/" + exampleArt[item.skillId] + ".webp" : undefined),
      fallbackPoster: item.preview
        ? artwork.find((a) => a.title === item.title && a.body === item.body)?.poster
        : undefined,
      featured: item.featured ?? !!item.poster,
    }
  })
  const all = [...saved.filter((i) => !used.has(i.id)), ...originals]
  return all.filter((row) => {
    if (section === "全部") return true
    if (section === "精选") return row.featured
    if (section === "收藏") return row.liked
    if (section === "图片") return (row.media || row.mode) === "image" || row.category === "image"
    if (section === "视频") return (row.media || row.mode) === "video" || row.category === "video"
    const sectionName = row.category === "commerce" ? "电商" : row.category === "drama" ? "漫剧" : row.category
    return (sectionName === "电商" || sectionName === "漫剧" ? sectionName : "通用") === section
  })
}

export function HomeInspiration({
  items,
  official,
  checkedAt,
  refresh,
  go,
  open,
  save,
  busy,
}: {
  items: Idea[]
  official: Idea[]
  checkedAt?: number
  refresh: ReactNode
  go: Go
  open: (i: Idea) => void
  save: (i: Idea) => void
  busy: boolean
}) {
  const [section, filter] = useState<Section>("精选")
  const rows = inspirationRows(items, section, official)
  const rail = useRef<HTMLDivElement>(null)
  const [columns, resize] = useState(1)
  useEffect(() => {
    const target = rail.current
    if (!target) return
    const measure = () => {
      const gap = parseFloat(getComputedStyle(target).columnGap) || 0
      const width = target.clientWidth
      resize(width < 580 ? 2 : Math.max(2, Math.min(4, Math.floor((width + gap) / (280 + gap)))))
    }
    measure()
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(measure)
    observer.observe(target)
    return () => observer.disconnect()
  }, [])
  const [count, limit] = useState(16)
  return (
    <>
      <div className="creation-inspiration-header">
        <div className="st-row">
          <h2>
            <Compass size={20} aria-hidden="true" />
            灵感作品
          </h2>
          {refresh}
        </div>
        <div className="home-categories" role="group" aria-label="筛选灵感作品">
          {categories.map((key) => (
            <button
              key={key}
              aria-pressed={section === key}
              onClick={() => {
                filter(key)
                limit(16)
              }}
            >
              {key}
            </button>
          ))}
        </div>
      </div>
      <div
        className="home-gallery"
        ref={rail}
        style={{ gridTemplateColumns: "repeat(" + columns + ",minmax(0,1fr))" }}
      >
        {Array.from({ length: columns }, (_, index) => (
          <div className="home-gallery-column" key={index}>
            {rows
              .slice(0, count)
              .filter((_, n) => n % columns === index)
              .map((row) => {
                const src = row.assetId
                  ? row.media === "video"
                    ? "/api/posters/" + row.assetId
                    : row.media === "image"
                      ? mediaPath(row.assetId)
                      : null
                  : row.poster
                return (
                  <article key={row.id}>
                    <button
                      className={"home-idea" + (src ? " has-art" : "")}
                      onClick={() => open(row)}
                      aria-label={"查看灵感 " + row.title}
                    >
                      {src ? (
                        <IdeaCover idea={row} src={src} key={src + checkedAt} />
                      ) : (
                        <span className="home-idea-quote">{row.body}</span>
                      )}
                      <strong>
                        {row.media === "video" && <Film size={14} />}
                        {row.title}
                      </strong>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      className="home-save-idea"
                      aria-pressed={Boolean(row.liked)}
                      aria-label={(row.liked ? "取消收藏 " : "收藏 ") + row.title}
                      onClick={() => save(row)}
                    >
                      {row.liked ? <BookmarkCheck size={17} /> : <Bookmark size={17} />}
                    </button>
                  </article>
                )
              })}
          </div>
        ))}
      </div>
      {!rows.length && (
        <p className="home-gallery-empty">
          {section === "收藏" ? "还没有收藏，点击作品上的书签即可收藏。" : "暂无符合条件的灵感作品。"}
        </p>
      )}
      <div className="home-gallery-more">
        {rows.length > count && (
          <button className="st-soft" onClick={() => limit(count + 16)}>
            查看更多
          </button>
        )}
        <button className="st-link" onClick={() => go("/inspiration")}>
          管理灵感库 <ArrowUpRight size={14} />
        </button>
      </div>
    </>
  )
}
