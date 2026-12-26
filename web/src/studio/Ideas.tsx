import { HomeInspiration, inspirationRows } from "./HomeInspiration"
import { ratioLabel } from "../app/ui/creation-defaults"
import { useOfficialInspiration, OfficialPreview, IdeaCover } from "./OfficialInspiration"
import { useState } from "react"
import { ArrowUpRight, Bookmark, BookmarkCheck, Plus, Search, Trash2 } from "lucide-react"
import { apiRequest, normalizeRequestErrorMessage } from "../lib/api"
import { mediaPath } from "../features/assets/api"
import { Dialog, Notice, Empty, useRead, type Draft, type Go } from "./common"
export type Idea = {
  id: string
  assets?: Draft["assets"]
  output?: Draft["output"]
  title: string
  body: string
  mode: string
  skillId?: string
  assetId?: string
  poster?: string
  preview?: string
  posterRatio?: string
  fallbackPoster?: string
  featured?: boolean
  width?: number
  height?: number
  author?: string
  sourceTitle?: string
  sourceUrl?: string
  category?: string
  media?: string
  liked?: boolean
  example?: boolean
}
export function Ideas({ choose, homeGo }: { choose: (draft: Draft) => void; homeGo?: Go }) {
  const [revision, refresh] = useState(0)
  const { value: items, error } = useRead<Idea[]>("/inspiration", revision)
  const { catalog, action } = useOfficialInspiration()
  const [section, filter] = useState("全部")
  const [search, find] = useState("")
  const [view, open] = useState<Idea>()
  const [add, create] = useState(false)
  const [title, name] = useState("")
  const [prompt, write] = useState("")
  const [warning, warn] = useState("")
  const [busy, wait] = useState(false)
  const rows = homeGo ? [] : inspirationRows(items ?? [], "全部", catalog.items)
  const results = rows.filter(
    (item) =>
      (section === "全部" ||
        (section === "示例" && item.example) ||
        (section === "我的灵感" && !item.example) ||
        (section === "收藏" && item.liked)) &&
      (item.title + item.body).toLowerCase().includes(search.trim().toLowerCase()),
  )
  async function save(item?: Idea) {
    if (busy) return
    wait(true)
    try {
      if (item && !item.example)
        await apiRequest("/inspiration/" + item.id, { method: "PATCH", body: { liked: !item.liked } })
      else
        await apiRequest("/inspiration", {
          body: item
            ? { title: item.title, body: item.body, mode: item.mode, skillId: item.skillId }
            : { title, body: prompt },
        })
      refresh((n) => n + 1)
      create(false)
      open(undefined)
      write("")
      name("")
      warn("")
    } catch (e) {
      warn(normalizeRequestErrorMessage(e))
    } finally {
      wait(false)
    }
  }
  async function erase(id: string) {
    if (!window.confirm("从灵感库移除这份记录？原素材和任务会保留。")) return
    try {
      await apiRequest("/inspiration/" + id, { method: "DELETE", body: {} })
      open(undefined)
      refresh((n) => n + 1)
    } catch (e) {
      warn(normalizeRequestErrorMessage(e))
    }
  }
  return (
    <section className={homeGo ? "creation-inspiration-feed" : "st-page st-ideas"}>
      {homeGo ? (
        <>
          <Notice text={error || warning} />
          <HomeInspiration
            go={homeGo}
            items={items ?? []}
            official={catalog.items}
            checkedAt={catalog.checkedAt}
            refresh={action}
            open={open}
            save={(row) => void save(row)}
            busy={busy}
          />
        </>
      ) : (
        <>
          <div className="st-heading">
            <div className="st-row">
              <h2>灵感库</h2>
              {action}
            </div>
            <button className="st-primary" onClick={() => create(true)}>
              <Plus size={16} />
              记录灵感
            </button>
          </div>
          <div className="st-tools">
            <div className="st-filters">
              {["全部", "示例", "我的灵感", "收藏"].map((key) => (
                <button key={key} aria-pressed={key === section} onClick={() => filter(key)}>
                  {key}
                </button>
              ))}
            </div>
            <label className="st-search">
              <Search size={16} />
              <input value={search} placeholder="搜索灵感和提示词" onChange={(e) => find(e.target.value)} />
            </label>
          </div>
          <Notice text={error || warning} />
          <div className="st-grid">
            {results.map((row) => (
              <article className="st-idea" key={row.id}>
                <button className="st-idea-open" onClick={() => open(row)}>
                  {row.poster && (
                    <IdeaCover key={row.poster + catalog.checkedAt} idea={row} src={row.poster} library />
                  )}
                  {row.assetId &&
                    row.media !== "audio" &&
                    (row.media === "video" ? (
                      <video preload="metadata" muted src={mediaPath(row.assetId) + "#t=0.1"} />
                    ) : (
                      <img alt={row.title} loading="lazy" src={mediaPath(row.assetId)} />
                    ))}
                  <h3>{row.title}</h3>
                  <p>{row.body}</p>
                </button>
                <div className="st-row st-spread">
                  <button
                    onClick={() =>
                      choose({
                        message: row.body,
                        mode: row.mode,
                        skillId: row.skillId,
                        assets: row.assets || [],
                        output: row.output,
                      })
                    }
                    className="st-link"
                  >
                    用这个创作
                    <ArrowUpRight size={14} />
                  </button>
                  <button
                    aria-label={row.liked ? "取消收藏" : "收藏灵感"}
                    disabled={busy}
                    onClick={() => void save(row)}
                  >
                    {row.liked ? <BookmarkCheck size={17} /> : <Bookmark size={17} />}
                  </button>
                </div>
              </article>
            ))}
          </div>
          {!results.length && items && (
            <Empty title="暂无符合条件的灵感">
              <p>在任务中心可把生成提示词保存到这里。</p>
            </Empty>
          )}
        </>
      )}
      {view && (
        <Dialog title={view.title} onClose={() => open(undefined)}>
          <div className="st-idea-reading">
            {view.poster && <OfficialPreview key={view.id} idea={view} />}
            <Notice text={warning} />
            {view.assetId && (
              <div className="st-preview">
                {view.media === "video" ? (
                  <video src={mediaPath(view.assetId)} controls />
                ) : view.media === "audio" ? (
                  <audio src={mediaPath(view.assetId)} controls />
                ) : (
                  <img alt={view.title} src={mediaPath(view.assetId)} />
                )}
              </div>
            )}
            <p className="st-explain">
              {[
                view.output?.ratio && (view.posterRatio && view.posterRatio !== view.output.ratio
                  ? "封面 " + view.posterRatio + " · 带入画幅 " + ratioLabel(view.output.ratio) + "，可调整"
                  : ratioLabel(view.output.ratio)),
                view.output?.resolution,
                view.output?.duration && view.output.duration + " 秒",
                view.assets?.length && view.assets.length + " 份参考素材",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <pre>{view.body}</pre>
          </div>
          <div className="st-row st-end st-idea-actions">
            {!view.example && (
              <button className="st-soft" onClick={() => void erase(view.id)}>
                <Trash2 size={15} />
                移除
              </button>
            )}
            <button className="st-soft" onClick={() => void save(view)}>
              {view.liked ? "取消收藏" : "收藏"}
            </button>
            <button
              className="st-primary"
              onClick={() => {
                open(undefined)
                choose({
                  message: view.body,
                  mode: view.mode,
                  skillId: view.skillId,
                  assets: view.assets || [],
                  output: view.output,
                })
              }}
            >
              带入创作
            </button>
          </div>
        </Dialog>
      )}
      {add && (
        <Dialog title="记录灵感" onClose={() => create(false)}>
          <div className="st-block">
            <input
              className="st-field"
              value={title}
              onChange={(e) => name(e.target.value)}
              placeholder="给灵感起个名字"
              maxLength={200}
            />
            <textarea
              className="st-field"
              value={prompt}
              onChange={(e) => write(e.target.value)}
              placeholder="想法、提示词、开场钩子…"
              rows={9}
            />
          </div>
          <Notice text={warning} />
          <div className="st-row st-end">
            <button
              className="st-primary"
              disabled={!title.trim() || !prompt.trim() || busy}
              onClick={() => void save()}
            >
              保存到本机
            </button>
          </div>
        </Dialog>
      )}
    </section>
  )
}
