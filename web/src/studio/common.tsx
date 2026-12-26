import type { AppliedPreferences } from "../app/ui/creation-defaults"
import type { Outputs } from "./Controls"
import { useEffect, useState, useRef, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { X, Frame, BookOpenText, Clapperboard, ShoppingBag } from "lucide-react"
import { apiRequest, normalizeRequestErrorMessage } from "../lib/api"
import type { V2CanvasDocumentSummary, V2CanvasProjectType } from "../features/canvas/v2-canvas-document-client"
import type { AgentSkillDescriptor } from "../features/agent-chat/skill-catalog-query"
import type { AssetItem } from "../features/assets/types"

export type Project = V2CanvasDocumentSummary
export type Kind = V2CanvasProjectType
export type Go = (path: string) => void
export type Skill = AgentSkillDescriptor
export type Draft = { message: string; skillId?: string; assets: AssetItem[]; mode?: string; output?: Outputs }
export type Info = {
  creation?: AppliedPreferences
  workspaceId: string
  skills: number
  localRig: boolean
  voicePreviews: boolean
}
export const tabs = {
  canvas: { title: "创作", name: "无限画布", icon: Frame, placeholder: "描述你想做的图片、视频或文字作品…" },
  novel: {
    title: "小说",
    name: "小说",
    icon: BookOpenText,
    placeholder: "说说故事的设定、人物，或粘贴需要续写的正文…",
  },
  comic: {
    title: "漫剧",
    name: "漫剧",
    icon: Clapperboard,
    placeholder: "提供故事或剧本，开始改编、提取主体和设计分镜…",
  },
  commerce: {
    title: "电商",
    name: "电商画布",
    icon: ShoppingBag,
    placeholder: "添加商品图，告诉我卖点、目标受众和想要的内容…",
  },
}
export const kinds = Object.keys(tabs) as Kind[]
export const emptyDraft = (): Draft => ({ message: "", assets: [] })
export const projectPath = (p: Pick<Project, "id" | "projectType">) => "/" + p.projectType + "/" + p.id
export const formatTime = (date: string) =>
  new Date(date).toLocaleString("zh-CN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
export function useRead<T>(path: string | null, revision = 0) {
  const [data, setData] = useState<{ path: string; value: T } | null>(null)
  const [error, setError] = useState("")
  useEffect(() => {
    setError("")
    if (!path) return
    const cancel = new AbortController()
    apiRequest<T>(path, { signal: cancel.signal })
      .then((value) => {
        if (!cancel.signal.aborted) setData({ path, value })
      })
      .catch((e) => {
        if (!cancel.signal.aborted) setError(normalizeRequestErrorMessage(e))
      })
    return () => cancel.abort()
  }, [path, revision])
  return { value: data?.path === path ? data.value : null, error }
}
export function Dialog({
  title,
  onClose,
  children,
  headerContent,
  wide = false,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  headerContent?: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => {
      el.close()
    }
  }, [])
  return createPortal(
    <dialog
      className={"st-dialog" + (wide ? " st-wide" : "")}
      ref={ref}
      onCancel={(e) => {
        // Portal events also bubble through ancestor React dialogs.
        e.stopPropagation()
        e.preventDefault()
        onClose()
      }}
      aria-label={title}
    >
      <div className="st-dialog-top">
        <h2>{title}</h2>
        {headerContent}
        <button className="st-icon" aria-label="关闭" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>,
    document.body,
  )
}

export function Notice({ text }: { text: string }) {
  return text ? (
    <p role="alert" className="st-error">
      {text}
    </p>
  ) : null
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="st-empty">
      <img alt="" src="/brand/lingguang-bird-agent.webp" />
      <h3>{title}</h3>
      {children}
    </div>
  )
}
export function newProject(projectType: Kind, title: string, source?: Draft) {
  return apiRequest<{ item: Project }>("/projects", {
    body: {
      projectType,
      title: title.trim() || "未命名" + tabs[projectType].name,
      idempotencyKey: crypto.randomUUID(),
      ...(source
        ? {
            draft: {
              message: source.message,
              skillId: source.skillId,
              assetIds: source.assets.map((a) => a.id),
              mode: source.mode,
              output: source.output,
            },
          }
        : {}),
    },
  })
}
