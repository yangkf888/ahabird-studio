import { useRef, useState } from "react"
import { Download, FileUp, PenLine, Plus, Trash2 } from "lucide-react"
import { apiRequest, normalizeRequestErrorMessage } from "../lib/api"
import { Dialog, Notice, useRead, type Skill } from "./common"
type Method = {
  id?: string
  revision?: string
  title: string
  description: string
  example: string
  instruction: string
}
const blank: Method = { title: "", description: "", example: "", instruction: "" }
export function PersonalSkills({
  refresh,
  choose,
}: {
  refresh: () => void
  choose: (s: Pick<Skill, "id" | "title">) => void
}) {
  const [opened, expand] = useState(false)
  const [revision, tick] = useState(0)
  const [current, edit] = useState<Method>()
  const [error, report] = useState("")
  const [busy, wait] = useState(false)
  const [removal, remove] = useState<Method>()
  const { value, error: failed } = useRead<Method[]>(opened ? "/skills/mine" : null, revision)
  const upload = useRef<HTMLInputElement>(null)
  async function perform(action: () => Promise<void>) {
    wait(true)
    report("")
    try {
      await action()
    } catch (e) {
      report(normalizeRequestErrorMessage(e))
    } finally {
      wait(false)
    }
  }
  function changed() {
    tick((n) => n + 1)
    refresh()
    remove(undefined)
    edit(undefined)
  }
  function download(item: Method) {
    const a = document.createElement("a")
    const md = [
      "---",
      "name: " + item.id!.replaceAll("_", "-"),
      "description: " + JSON.stringify(item.description),
      "---",
      item.instruction,
    ].join("\n")
    a.href = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }))
    a.download = "SKILL.md"
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }
  return (
    <>
      <button className="st-soft st-personal-skills" onClick={() => expand(true)}>
        <PenLine size={15} />
        个人 Skill
      </button>
      {opened && (
        <Dialog
          title={current ? (current.id ? "编辑个人 Skill" : "新建个人 Skill") : "个人 Skill"}
          onClose={() => {
            if (busy) return
            if (current || removal) {
              edit(undefined)
              remove(undefined)
            } else expand(false)
            report("")
          }}
        >
          <Notice text={error || failed} />
          {removal ? (
            <>
              <p>从目录移除「{removal.title}」？已完成的创作会保留。</p>
              <div className="st-row st-end">
                <button onClick={() => remove(undefined)}>取消</button>
                <button
                  className="st-primary st-red"
                  disabled={busy}
                  onClick={() =>
                    void perform(async () => {
                      await apiRequest("/skills/" + removal.id, {
                        method: "DELETE",
                        body: { revision: removal.revision },
                      })
                      changed()
                    })
                  }
                >
                  确认移除
                </button>
              </div>
            </>
          ) : current ? (
            <form
              className="st-block"
              onSubmit={(e) => {
                e.preventDefault()
                void perform(async () => {
                  await apiRequest("/skills" + (current.id ? "/" + current.id : ""), {
                    method: current.id ? "PUT" : "POST",
                    body: current,
                  })
                  changed()
                })
              }}
            >
              <label>
                名称
                <input
                  className="st-field"
                  maxLength={100}
                  required
                  value={current.title}
                  onChange={(e) => edit({ ...current, title: e.target.value })}
                />
              </label>
              <label>
                用途
                <input
                  className="st-field"
                  maxLength={500}
                  required
                  value={current.description}
                  onChange={(e) => edit({ ...current, description: e.target.value })}
                />
              </label>
              <label>
                创作指令
                <textarea
                  className="st-field"
                  rows={10}
                  maxLength={32000}
                  required
                  value={current.instruction}
                  onChange={(e) => edit({ ...current, instruction: e.target.value })}
                />
              </label>
              <label>
                示例需求（选填）
                <textarea
                  className="st-field"
                  rows={2}
                  maxLength={4000}
                  value={current.example}
                  onChange={(e) => edit({ ...current, example: e.target.value })}
                />
              </label>
              <small>仅在手动选择时发送给所选模型。请勿在指令中放入密钥、令牌或个人隐私。</small>
              <div className="st-row st-end">
                <button type="button" onClick={() => edit(undefined)}>
                  返回
                </button>
                <button disabled={busy} className="st-primary">
                  保存方法
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="st-row">
                <button className="st-primary" onClick={() => edit(blank)}>
                  <Plus size={15} />
                  新建
                </button>
                <button className="st-soft" onClick={() => upload.current?.click()}>
                  <FileUp size={15} />
                  导入 Markdown
                </button>
                <input
                  type="file"
                  ref={upload}
                  hidden
                  accept=".md,.markdown"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ""
                    if (!file) return
                    void perform(async () => {
                      if (file.size > 400000) throw new Error("请选择较小的 Markdown 文件。")
                      const content = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer())
                      const data = await apiRequest<Partial<Method>>("/skills/preview", { body: { content } })
                      edit({ ...blank, title: file.name.replace(/\.m(d|arkdown)$/i, ""), ...data })
                    })
                  }}
                />
              </div>
              <p className="st-explain">
                只读取单个 Markdown 的文字指令，不执行脚本，也不读取关联文件。保存前可查看和编辑全文。
              </p>
              {value?.map((row) => (
                <div key={row.id} className="st-list-row">
                  <span className="st-grow">{row.title}</span>
                  <button title="导出 Skill" onClick={() => download(row)}>
                    <Download size={15} />
                  </button>
                  <button title="修改" onClick={() => edit(row)}>
                    <PenLine size={15} />
                  </button>
                  <button title="移除" onClick={() => remove(row)}>
                    <Trash2 size={15} />
                  </button>
                  <button
                    className="st-soft"
                    onClick={() => {
                      choose({ id: row.id!, title: row.title })
                      expand(false)
                    }}
                  >
                    使用
                  </button>
                </div>
              ))}
            </>
          )}
        </Dialog>
      )}
    </>
  )
}
