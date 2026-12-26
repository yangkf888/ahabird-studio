import { linkReference } from "./ObjectStorage"
import { useEffect, useState, useRef } from "react"
import {
  Upload,
  Star,
  ListChecks,
  Link2,
  PenLine,
  Trash2,
  Search,
  Download,
  Box,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react"
import { apiRequest, normalizeRequestErrorMessage } from "../lib/api"
import { type AssetItem, type AssetListResponse } from "../features/assets/types"
import { type SubjectLibraryItem, SUBJECT_CATEGORIES } from "../features/subjects/subject-library-client"
import { AddSubjectDialog } from "../features/subjects/AddSubjectDialog"
import { downloadAssetBundle, downloadAssetFile, uploadAssetFile, mediaPath } from "../features/assets/api"
import { Dialog, Empty, Notice, useRead, formatTime, type Go } from "./common"
import { AssetThumb } from "./Welcome"

export function MediaPreview({ item, close }: { item: AssetItem; close: () => void }) {
  const url = mediaPath(item.id)
  return (
    <Dialog wide title={item.originalName || "预览"} onClose={close}>
      <div className="st-preview">
        {item.type === "image" ? (
          <img alt={item.originalName || ""} src={url} />
        ) : item.type === "video" ? (
          <video controls playsInline src={url} />
        ) : (
          <audio controls src={url} />
        )}
      </div>
      <div className="st-row st-end">
        <button className="st-soft" onClick={() => linkReference(item.id, item.originalName || "参考素材")}>
          <Link2 size={16} />
          生成外链
        </button>
        <button className="st-primary" onClick={() => void downloadAssetFile(item, null)}>
          <Download size={16} />
          下载原文件
        </button>
      </div>
    </Dialog>
  )
}

const assetFilters = { all: "全部", image: "图片", video: "视频", audio: "音频" }
export function MediaLibrary({
  scope,
  choose,
  subjectMode,
  go,
}: {
  scope: string
  choose: (assets: AssetItem[]) => void
  subjectMode: boolean
  go: Go
}) {
  const [rev, refresh] = useState(0)
  const [filter, setFilter] = useState("all")
  const [favorite, toggle] = useState(false)
  const [query, setQuery] = useState("")
  const [page, jump] = useState(1)
  const [more, showMore] = useState(false)
  const [items, setItems] = useState<SubjectLibraryItem[]>([])
  const [error, report] = useState("")
  const [busy, setBusy] = useState(false)
  const [batch, setBatch] = useState(false)
  const [selected, setSelected] = useState<AssetItem[]>([])
  const [batchRemoval, requestRemoval] = useState(false)
  const [editing, edit] = useState<SubjectLibraryItem>()
  const [subjectName, rename] = useState("")
  const clear = () => {
    setBatch(false)
    setSelected([])
  }
  const include = (asset: AssetItem) =>
    setSelected((old) =>
      old.some((f) => f.id === asset.id) ? old.filter((f) => f.id !== asset.id) : [...old, asset],
    )
  const [preview, setPreview] = useState<AssetItem>()
  const [subject, setSubject] = useState<AssetItem>()
  const [remove, setRemove] = useState<AssetItem>()
  const upload = useRef<HTMLInputElement>(null)
  const { value, error: failure } = useRead<AssetListResponse>(
    subjectMode
      ? null
      : "/assets?" +
          new URLSearchParams({
            page: String(page),
            limit: "36",
            type: filter,
            search: query,
            favorite: favorite ? "favorited" : "all",
          }),
    rev,
  )
  useEffect(() => {
    if (!subjectMode) return
    let live = true
    apiRequest<{ items: SubjectLibraryItem[]; nextCursor: string | null }>("/subjects/search", {
      body: { limit: 36, category: filter, search: query, cursor: String((page - 1) * 36), favoriteOnly: favorite },
    })
      .then((result) => {
        if (live) {
          showMore(Boolean(result.nextCursor))
          setItems(result.items)
        }
      })
      .catch((e) => {
        if (live) report(normalizeRequestErrorMessage(e))
      })
    return () => {
      live = false
    }
  }, [query, filter, subjectMode, page, favorite, rev])
  const list: AssetItem[] = subjectMode
    ? items.map((v) => ({ id: v.assetId, originalName: v.name, type: v.mediaType }))
    : (value?.items ?? [])
  const filters = subjectMode
    ? [{ id: "all", label: "全部" }, ...SUBJECT_CATEGORIES]
    : Object.entries(assetFilters).map(([id, label]) => ({ id, label }))
  async function work(fn: () => Promise<unknown>) {
    if (busy) return
    report("")
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      report(normalizeRequestErrorMessage(e))
    } finally {
      setBusy(false)
      refresh((n) => n + 1)
    }
  }
  const uploadFiles = (files: File[]) =>
    work(async () => {
      for (const file of files) await uploadAssetFile(scope, file)
      if (subjectMode) go("/assets")
      setFilter("all")
      jump(1)
      toggle(false)
      setQuery("")
    })
  return (
    <section
      className="st-page"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        void uploadFiles(Array.from(e.dataTransfer.files))
      }}
    >
      <div className="st-heading">
        <div className="st-row st-switch">
          {["素材库", "主体库"].map((name, i) => (
            <button
              key={name}
              aria-pressed={subjectMode === Boolean(i)}
              onClick={() => {
                clear()
                go(i ? "/subjects" : "/assets")
                jump(1)
                setFilter("all")
                setQuery("")
                toggle(false)
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <input
          type="file"
          multiple
          ref={upload}
          hidden
          accept="image/*,video/*,audio/*"
          onChange={(e) => {
            void uploadFiles(Array.from(e.target.files || []))
            e.target.value = ""
          }}
        />
        <div className="st-row">
          {!subjectMode && (
            <button className="st-soft" onClick={() => (batch ? clear() : setBatch(true))}>
              <ListChecks size={15} />
              {batch ? "取消多选" : "多选"}
            </button>
          )}
          <button className="st-primary" disabled={busy} onClick={() => upload.current?.click()}>
            <Upload size={15} />
            上传素材
          </button>
        </div>
      </div>
      <div className="st-tools">
        <div className="st-filters">
          {filters.map(({ id, label }) => (
            <button
              key={id}
              aria-pressed={filter === id}
              onClick={() => {
                setFilter(id)
                jump(1)
              }}
            >
              {label}
            </button>
          ))}
          <button
            aria-pressed={favorite}
            onClick={() => {
              toggle(!favorite)
              jump(1)
            }}
          >
            <Star size={14} />
            收藏
          </button>
        </div>
        <label className="st-search">
          <Search size={15} />
          <input
            placeholder="搜索名称"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              jump(1)
            }}
          />
          {query && (
            <button onClick={() => setQuery("")}>
              <X size={13} />
            </button>
          )}
        </label>
      </div>
      {batch && (
        <div className="st-row st-batch">
          <span>已选 {selected.length} 项</span>
          <button
            onClick={() =>
              setSelected((old) => [...old, ...list.filter((row) => !old.some((f) => f.id === row.id))])
            }
          >
            选中本页
          </button>
          <button onClick={() => setSelected([])}>清空</button>
          <button
            className="st-soft"
            disabled={!selected.length || selected.length > 50}
            onClick={() => choose(selected)}
          >
            用于创作
          </button>
          <button
            className="st-soft"
            disabled={busy || !selected.length}
            onClick={() =>
              void work(() =>
                downloadAssetBundle(
                  scope,
                  selected.map((r) => r.id),
                ),
              )
            }
          >
            批量下载
          </button>
          <button className="st-danger" disabled={busy || !selected.length} onClick={() => requestRemoval(true)}>
            移除
          </button>
        </div>
      )}
      {batchRemoval && (
        <Dialog title="批量移除" onClose={() => requestRemoval(false)}>
          <p>移除选中的 {selected.length} 份素材？如果有素材仍被引用，本次不会移除任何文件。</p>
          <div className="st-row st-end">
            <button onClick={() => requestRemoval(false)}>取消</button>
            <button
              className="st-primary st-red"
              onClick={() => {
                requestRemoval(false)
                void work(async () => {
                  await apiRequest("/assets/remove", { body: { assetIds: selected.map((x) => x.id) } })
                  clear()
                  jump(1)
                })
              }}
            >
              确认移除
            </button>
          </div>
        </Dialog>
      )}
      {editing && (
        <Dialog title="重命名主体" onClose={() => edit(undefined)}>
          <input
            value={subjectName}
            onChange={(e) => rename(e.target.value)}
            className="st-field"
            maxLength={200}
            aria-label="主体名称"
          />
          <Notice text={error} />
          <div className="st-row st-end">
            <button
              className="st-primary"
              disabled={!subjectName.trim() || busy}
              onClick={() =>
                void work(async () => {
                  await apiRequest("/subjects/" + editing.id, {
                    method: "PATCH",
                    body: { name: subjectName.trim(), stateVersion: editing.stateVersion },
                  })
                  edit(undefined)
                })
              }
            >
              保存
            </button>
          </div>
        </Dialog>
      )}
      <Notice text={error || failure} />
      {!list.length && (
        <Empty title={subjectMode ? "从素材库添加角色、场景和道具" : "这里还没有匹配的素材"}>
          <p>可以将图片、视频和音频直接拖入页面。</p>
        </Empty>
      )}
      <div className="st-grid st-assets">
        {list.map((item, i) => {
          const row = subjectMode ? items[i] : null
          const fav = row ? row.isFavorite : item.storagePinned
          return (
            <article key={row?.id || item.id} className="st-card">
              <button
                className="st-project"
                aria-pressed={batch ? selected.some((x) => x.id === item.id) : undefined}
                onClick={() => (batch ? include(item) : setPreview(item))}
              >
                <div className="st-cover">
                  <AssetThumb asset={item} />
                </div>
                <strong>{item.originalName}</strong>
              </button>
              <div className="st-row st-mini-tools">
                <button onClick={() => choose([item])}>用于创作</button>
                <button
                  aria-label={fav ? "取消收藏" : "收藏"}
                  onClick={() =>
                    void work(() =>
                      row
                        ? apiRequest("/subjects/" + row.id, {
                            method: "PATCH",
                            body: { stateVersion: row.stateVersion, isFavorite: !fav },
                          })
                        : apiRequest("/assets/" + item.id, { method: "PATCH", body: { favorite: !fav } }),
                    )
                  }
                >
                  <Star size={15} fill={fav ? "currentColor" : "none"} />
                </button>
                {row && (
                  <button
                    title="修改名称"
                    onClick={() => {
                      edit(row)
                      rename(row.name)
                    }}
                  >
                    <PenLine size={15} />
                  </button>
                )}
                {!row && (
                  <button onClick={() => setSubject(item)} title="添加到主体库">
                    <Box size={15} />
                  </button>
                )}
                <button
                  title="生成外链"
                  aria-label={"生成外链 " + (item.originalName || "参考素材")}
                  onClick={() => linkReference(item.id, item.originalName || "参考素材")}
                >
                  <Link2 size={15} />
                </button>
                <button onClick={() => void downloadAssetFile(item, scope)} title="下载">
                  <Download size={15} />
                </button>
                {!batch && (
                  <button onClick={() => setRemove({ ...item, ...(row ? { id: row.id } : {}) })} title="移除">
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
              {item.createdAt && <time>{formatTime(item.createdAt)}</time>}
            </article>
          )
        })}
      </div>
      {(page > 1 || (subjectMode ? more : value?.hasMore)) && (
        <div className="st-row st-end">
          <button className="st-soft" disabled={page === 1} onClick={() => jump(page - 1)}>
            <ChevronLeft size={16} />
            上一页
          </button>
          {page}
          <button
            className="st-soft"
            disabled={!(subjectMode ? more : value?.hasMore)}
            onClick={() => jump(page + 1)}
          >
            下一页
            <ChevronRight size={16} />
          </button>
        </div>
      )}
      {preview && <MediaPreview item={preview} close={() => setPreview(undefined)} />}
      {subject && (
        <AddSubjectDialog
          asset={{
            assetId: subject.id,
            mediaKind: subject.type as "image" | "audio" | "video",
            name: subject.originalName || "未命名",
            previewUrl: mediaPath(subject.id),
          }}
          onClose={() => setSubject(undefined)}
          onAdded={() => refresh((n) => n + 1)}
        />
      )}
      {remove && (
        <Dialog title="移除确认" onClose={() => setRemove(undefined)}>
          从{subjectMode ? "主体" : "素材"}库移除「{remove.originalName}」？
          <div className="st-row st-end">
            <button onClick={() => setRemove(undefined)}>取消</button>
            <button
              className="st-primary st-red"
              onClick={() => {
                const row = subjectMode ? items.find((r) => r.id === remove.id) : null
                void work(() =>
                  apiRequest((row ? "/subjects/" : "/assets/") + remove.id, {
                    method: "DELETE",
                    body: row ? { stateVersion: row.stateVersion } : {},
                  }),
                )
                setRemove(undefined)
              }}
            >
              确认移除
            </button>
          </div>
        </Dialog>
      )}
    </section>
  )
}
