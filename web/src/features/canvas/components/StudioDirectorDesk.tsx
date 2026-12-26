import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { CanvasDirectorDeskDialog, type CanvasDirectorDeskDialogProps } from "./CanvasDirectorDeskDialog"
import { apiRequest, normalizeRequestErrorMessage } from "../../../lib/api"

export function StudioDirectorDesk({
  documentId,
  nodeId,
  saveFirst,
  onClose,
  onProjectChange,
  ...props
}: CanvasDirectorDeskDialogProps & { documentId: string; nodeId: string; saveFirst: () => Promise<boolean> }) {
  const path = "/director/" + documentId
  const [entry, load] = useState<{ version: number; project: unknown }>()
  const [error, report] = useState("")
  const [closing, close] = useState(false)
  const version = useRef(0)
  const draft = useRef<unknown>(null)
  const latest = useRef<unknown>(null)
  const timer = useRef<number>(undefined)
  const saving = useRef<Promise<boolean> | null>(null)
  const save = useRef(saveFirst)
  useEffect(() => {
    let live = true
    void (async () => {
      try {
        if (!(await save.current())) throw new Error("请先完成画布保存。")
        const stored = await apiRequest<{ version: number; project: unknown }>(
          path + "?node=" + encodeURIComponent(nodeId),
        )
        if (live) {
          version.current = stored.version
          load(stored)
        }
      } catch (e) {
        if (live) report(normalizeRequestErrorMessage(e))
      }
    })()
    const warn = (e: BeforeUnloadEvent) => {
      if (draft.current || saving.current) {
        e.preventDefault()
        e.returnValue = ""
      }
    }
    window.addEventListener("beforeunload", warn)
    return () => {
      live = false
      window.removeEventListener("beforeunload", warn)
      window.clearTimeout(timer.current)
    }
  }, [path, nodeId])
  const flush = (): Promise<boolean> => {
    if (saving.current) return saving.current
    if (!draft.current) return Promise.resolve(true)
    const pending = async () => {
      while (draft.current) {
        const project = draft.current
        draft.current = null
        try {
          const result = await apiRequest<{ version: number }>(path, {
            method: "PUT",
            body: { version: version.current, nodeId, project },
          })
          version.current = result.version
          report("")
        } catch (e) {
          draft.current ??= project
          report(normalizeRequestErrorMessage(e))
          return false
        }
      }
      return true
    }
    saving.current = pending().finally(() => {
      saving.current = null
    })
    return saving.current
  }
  const receive = (project: unknown) => {
    latest.current = project
    draft.current = project
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void flush(), 600)
  }
  const leave = async () => {
    if (closing) return
    close(true)
    window.clearTimeout(timer.current)
    if (await flush()) {
      if (latest.current) onProjectChange(latest.current)
      onClose()
    } else close(false)
  }
  const exportScene = () => {
    const a = document.createElement("a")
    a.href = URL.createObjectURL(new Blob([JSON.stringify(latest.current)], { type: "application/json" }))
    a.download = "director-scene.json"
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }
  return (
    <>
      {entry ? (
        <CanvasDirectorDeskDialog
          {...props}
          project={entry.project ?? props.project}
          onClose={() => void leave()}
          onProjectChange={receive}
        />
      ) : null}
      {(!entry || closing || error) &&
        createPortal(
          <div className="st-scene-save" role={error ? "alert" : "status"}>
            {error || (closing ? "正在保存场景…" : "正在打开导演台…")}
            {error && (
              <>
                {latest.current && <button onClick={exportScene}>导出当前场景</button>}
                {entry && <button onClick={() => void leave()}>重试保存</button>}
                <button onClick={onClose}>{latest.current ? "不保存并关闭" : "关闭"}</button>
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  )
}
