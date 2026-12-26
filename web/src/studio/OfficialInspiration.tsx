import { useCallback, useEffect, useRef, useState } from "react"
import { ExternalLink, Play, RefreshCw } from "lucide-react"
import { apiRequest } from "../lib/api"
import type { Idea } from "./Ideas"
import { formatTime } from "./common"

type Catalog = {
  state: "ready" | "cached" | "disabled" | "unavailable"
  checkedAt?: number
  items: Idea[]
}

// Personal ideas are fetched independently. Network delays never block the
// editor, local search, favorites, or the small offline gallery.
export function useOfficialInspiration() {
  const [catalog, setCatalog] = useState<Catalog>({ state: "unavailable", items: [] })
  const [loading, wait] = useState(false)
  const [feedback, inform] = useState("")
  const current = useRef<AbortController | null>(null)
  const refresh = useCallback(async (force = false) => {
    if (current.current && !force) return
    current.current?.abort()
    const controller = new AbortController()
    current.current = controller
    if (force) {
      wait(true)
      inform("")
    }
    try {
      const result = await apiRequest<Catalog>("/inspiration-catalog" + (force ? "?refresh=1" : ""), {
        signal: controller.signal,
      })
      if (controller.signal.aborted || !Array.isArray(result?.items)) return
      setCatalog(result)
      if (force) {
        inform(
          result.state === "ready" && result.items.length
            ? "已更新 " + result.items.length + " 条灵感"
            : result.state === "cached"
              ? "暂时无法更新，已保留上次的内容"
              : "暂无在线内容，正在显示本机精选",
        )
      }
    } catch {
      if (force && !controller.signal.aborted) inform("暂时无法更新，已保留现有内容")
    } finally {
      if (current.current === controller) {
        current.current = null
        wait(false)
      }
    }
  }, [])
  useEffect(() => {
    void refresh()
    const check = () => {
      if (document.visibilityState === "visible") void refresh()
    }
    const timer = window.setInterval(check, 3 * 60 * 1000)
    document.addEventListener("visibilitychange", check)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", check)
      current.current?.abort()
      current.current = null
    }
  }, [refresh])
  useEffect(() => {
    if (!feedback) return
    const timer = window.setTimeout(() => inform(""), 6000)
    return () => clearTimeout(timer)
  }, [feedback])
  const message =
    catalog.state === "cached"
      ? "显示上次缓存的灵感"
      : catalog.items.length
        ? "已同步 " + catalog.items.length + " 条灵感"
        : "显示本机精选"
  const action =
    catalog.state === "disabled" ? null : (
      <span className="st-catalog-refresh">
        {feedback && <span role="status">{feedback}</span>}
        <button
          type="button"
          className="st-icon"
          disabled={loading}
          aria-busy={loading}
          onClick={() => void refresh(true)}
          aria-label="刷新官方灵感"
          title={
            "刷新官方灵感 · " +
            message +
            (catalog.checkedAt ? " · " + formatTime(new Date(catalog.checkedAt).toISOString()) : "")
          }
        >
          <RefreshCw size={15} aria-hidden="true" />
        </button>
      </span>
    )
  return { catalog, action }
}

export function IdeaCover({ idea, src, library = false }: { idea: Idea; src: string; library?: boolean }) {
  const [failures, fail] = useState(0)
  const image = failures === 0 ? src : failures === 1 ? idea.fallbackPoster : undefined
  if (!image) return library ? null : <span className="home-idea-quote">{idea.body}</span>
  return (
    <img
      src={image}
      width={idea.width}
      height={idea.height}
      alt={library ? idea.title : ""}
      loading="lazy"
      decoding="async"
      onError={() => fail((n) => n + 1)}
    />
  )
}

export function OfficialPreview({ idea }: { idea: Idea }) {
  const [playing, play] = useState(false)
  const [failed, setFailed] = useState(false)
  const [posterFailed, hide] = useState(false)
  const poster = posterFailed ? undefined : idea.poster
  const credit = idea.sourceTitle?.replace(/\s*\(skill_[a-f0-9]+\)$/i, "")
  return (
    <>
      <div className="st-preview st-catalog-preview">
        {failed ? (
          <>
            {poster && <img src={idea.fallbackPoster || poster} alt={idea.title} onError={() => hide(true)} />}
            <div className="st-row" role="status">
              <span>暂时无法加载预览，仍可使用提示词。</span>
              <button type="button" className="st-link" onClick={() => setFailed(false)}>
                重试
              </button>
            </div>
          </>
        ) : idea.media === "video" ? (
          playing ? (
            <video
              src={idea.preview}
              poster={poster}
              controls
              playsInline
              autoPlay
              aria-label={idea.title}
              onError={() => setFailed(true)}
            />
          ) : (
            <button type="button" aria-label="播放预览视频" className="st-catalog-play" onClick={() => play(true)}>
              {poster && <img src={poster} alt="" onError={() => hide(true)} />}
              <span>
                <Play size={22} fill="currentColor" />
              </span>
            </button>
          )
        ) : (
          <img alt={idea.title} src={idea.preview || poster} onError={() => setFailed(true)} />
        )}
      </div>
      {(idea.author || idea.sourceTitle || idea.sourceUrl) && (
        <p className="st-catalog-credit">
          {idea.author && <span>{idea.author}</span>}
          {idea.sourceUrl ? (
            <a href={idea.sourceUrl} rel="noopener noreferrer" target="_blank" title={idea.sourceTitle}>
              查看来源 <ExternalLink size={13} />
            </a>
          ) : (
            credit && credit !== idea.title && <span>{credit}</span>
          )}
        </p>
      )}
    </>
  )
}
