// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { useState, useRef } from "react"
import { ChevronLeft, Play, Check } from "lucide-react"
import { ChoiceSelect } from "../../components/ui/choice-select"
import { normalizeRequestErrorMessage } from "../../lib/api"
import { Notice } from "../common"
import type { Settings } from "./channels"
import { exchange, videoDemo, type CallMethod, type MethodType } from "./methods"

import { methodAuth as auth, referenceLabels as refs } from "./methods"
const pathNames = { create: "提交", edit: "编辑", poll: "查询", content: "下载" }
type Phase = keyof typeof pathNames
const example = (kind: MethodType, phase: Phase) => {
  const prompt = "阳光穿过清晨的树林"
  const content = {
    video: { job: { number: "demo-1" } },
    image: { data: [{ url: "https://media.example.com/example.png" }] },
    text: { choices: [{ message: { content: "这段文字可以用作分镜描述。" } }] },
    audio: { url: "https://media.example.com/example.mp3" },
    music: { url: "https://media.example.com/example.mp3" },
  }
  return JSON.stringify(
    phase === "poll"
      ? {
          phase,
          taskId: "demo-1",
          response: { job: { state: "ready", file: "https://media.example.com/example.mp4" } },
        }
      : {
          phase,
          model: "demo-model",
          prompt,
          options:
            kind === "video"
              ? { seconds: 5, ratio: "16:9", resolution: "720p" }
              : kind === "image"
                ? { count: 1, ratio: "1:1", resolution: "1K" }
                : undefined,
          response: content[kind],
        },
    null,
    2,
  )
}

type Props = {
  settings: Settings
  initial: CallMethod
  hasModel: boolean
  used: number
  dirty: () => void
  onSave: (m: CallMethod) => void
  leave: () => void
  busy: boolean
  wait: (busy: boolean) => void
}

export function MethodEditor({ settings, initial, hasModel, used, dirty, onSave, leave, busy, wait }: Props) {
  const [m, set] = useState(initial)
  const [error, report] = useState("")
  const [sample, input] = useState(() => example(initial.type, "create"))
  const [preview, show] = useState("")
  const [testing, open] = useState(initial.script === videoDemo.script)
  const trial = useRef<HTMLDivElement>(null)
  function revealTrial() {
    window.requestAnimationFrame?.(() => trial.current?.scrollIntoView?.({ block: "nearest" }))
  }
  const templates = (settings.builtinMethods ?? []).filter((t) => t.type === m.type)
  const template = templates.find((t) => t.id === m.base)!
  const media = m.type === "image" || m.type === "video"
  function patch(v: Partial<CallMethod>) {
    dirty()
    set({ ...m, ...v })
    report("")
    show("")
  }
  function changeBase(id: string) {
    const base = templates.find((t) => t.id === id)!
    patch({ base: id, auth: base.auth, references: base.references, paths: { ...base.paths } })
  }
  async function submit(test: boolean) {
    if (busy) return
    report("")
    show("")
    if (!test && !m.name.trim()) {
      report("请填写调用方式名称。")
      return
    }
    wait(true)
    try {
      if (!test) {
        const data = await exchange<{ method: CallMethod }>(settings, { action: "validate", method: m })
        onSave(data.method)
        return
      }
      let value
      try {
        value = JSON.parse(sample)
      } catch {
        report("示例数据不是有效的 JSON，请检查引号和逗号。")
        return
      }
      const data = await exchange<{ preview: unknown }>(settings, {
        action: "test",
        method: { ...m, name: m.name.trim() || "本地试跑" },
        example: value,
      })
      show(JSON.stringify(data.preview, null, 2))
      revealTrial()
    } catch (e) {
      report(normalizeRequestErrorMessage(e))
    } finally {
      wait(false)
    }
  }
  const phases: Phase[] = [
    "create",
    ...(template.paths.edit ? ["edit" as const] : []),
    ...(template.paths.poll ? ["poll" as const] : []),
  ]
  return (
    <>
      {used > 0 && (
        <p className="method-note">这份脚本已用于 {used} 个模型用途。保存设置后，新任务将使用修改后的脚本。</p>
      )}
      <div className="method-scroll method-editor">
        <div className="method-form">
          <label>
            调用方式名称
            <input
              className="st-field"
              value={m.name}
              onChange={(e) => patch({ name: e.target.value })}
              placeholder="例如 我的中转站"
              maxLength={60}
              disabled={busy}
            />
          </label>
          <div>
            <span>基础模板</span>
            <ChoiceSelect
              label="基础模板"
              value={m.base}
              options={templates.map((t) => ({ value: t.id, label: t.name }))}
              onChange={changeBase}
              disabled={busy}
            />
            <small>切换模板会重置路径、鉴权和素材方式，保留脚本。</small>
          </div>
          <div>
            <span>鉴权方式</span>
            <ChoiceSelect
              label="鉴权方式"
              value={m.auth}
              options={Object.entries(auth).map(([value, label]) => ({ value, label }))}
              onChange={(v) => patch({ auth: v as CallMethod["auth"] })}
              disabled={busy}
            />
          </div>
          {media && (
            <div>
              <span>参考素材</span>
              <ChoiceSelect
                label="参考素材"
                value={m.references}
                disabled={busy}
                options={Object.entries(refs)
                  .filter(([id]) => id === template.references || ["file", "url", "inline"].includes(id))
                  .map(([value, label]) => ({ value, label }))}
                onChange={(v) => patch({ references: v as CallMethod["references"] })}
              />
            </div>
          )}
          <div>
            <span>接口路径</span>
            {(Object.keys(template.paths) as Phase[]).map((phase) => (
              <label className="method-path" key={phase}>
                <span>
                  {pathNames[phase]} <code>{phase === "create" || phase === "edit" ? "POST" : "GET"}</code>
                </span>
                <input
                  className="st-field"
                  aria-label={pathNames[phase] + "路径"}
                  disabled={busy}
                  spellCheck={false}
                  autoComplete="off"
                  value={m.paths[phase] ?? ""}
                  onChange={(e) => patch({ paths: { ...m.paths, [phase]: e.target.value } })}
                  placeholder={phase === "content" ? "可留空，直接使用结果链接" : template.paths[phase]}
                />
              </label>
            ))}
            <small>
              以 / 开头，限当前渠道。可用 {"{model}"} 代入模型
              {m.type === "video" ? "，查询和下载路径用 {id} 代入任务 ID" : ""}。
            </small>
          </div>
          <label>
            简要说明
            <textarea
              className="st-field"
              rows={2}
              maxLength={400}
              value={m.description}
              disabled={busy}
              onChange={(e) => patch({ description: e.target.value })}
              placeholder="适用上游、调用限制等（选填）"
            />
          </label>
        </div>
        <div className="method-code">
          <div className="method-bar">
            <strong>转换脚本</strong>
            <span>JavaScript · 同步执行 · 请勿写入密钥</span>
          </div>
          <textarea
            spellCheck={false}
            className="method-source"
            aria-label="转换脚本"
            autoCapitalize="none"
            autoComplete="off"
            value={m.script ?? ""}
            readOnly={busy}
            onChange={(e) => patch({ script: e.target.value })}
          />
          <p className="method-help">
            <code>build(ctx)</code> 修改 <code>ctx.body</code>。<code>parse(ctx)</code> 读取{" "}
            <code>ctx.response</code>，返回 <code>null</code> 沿用模板解析。
            {m.type === "video" && (
              <>
                按 <code>ctx.phase</code> 区分提交和查询，分别返回 <code>{"{ id }"}</code> 和{" "}
                <code>{"{ status, url }"}</code>。
              </>
            )}
          </p>
          {testing && (
            <div className="method-sandbox" ref={trial}>
              <div className="method-bar">
                <strong>离线试跑</strong>
                <button type="button" className="cfg-link" onClick={() => open(false)} disabled={busy}>
                  收起
                </button>
                <span>只处理示例数据，不会发送请求</span>
              </div>
              <div className="method-examples">
                <span>填入示例</span>
                {phases.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className="cfg-link"
                    disabled={busy}
                    onClick={() => {
                      input(example(m.type, p))
                      show("")
                      report("")
                    }}
                  >
                    {pathNames[p]}
                  </button>
                ))}
              </div>
              <div className="method-trial">
                <label>
                  示例数据 · JSON
                  <textarea
                    className="method-source"
                    value={sample}
                    spellCheck={false}
                    rows={10}
                    readOnly={busy}
                    onChange={(e) => {
                      input(e.target.value)
                      show("")
                      report("")
                    }}
                  />
                </label>
                <div>
                  <span>试跑结果</span>
                  <pre aria-live="polite">{preview || (busy ? "正在试跑…" : "修改示例后点击「运行示例」。")}</pre>
                </div>
              </div>
              <p className="method-help">可用 body 覆盖请求体。parsed 为 null 时沿用模板解析。</p>
            </div>
          )}
        </div>
      </div>
      <Notice text={error} />
      <div className="method-footer">
        <button type="button" className="cfg-link" onClick={leave} disabled={busy}>
          <ChevronLeft size={16} />
          返回
        </button>
        <div className="st-row">
          <button
            type="button"
            className="st-soft"
            disabled={busy}
            onClick={() => {
              if (!testing) {
                open(true)
                revealTrial()
                return
              }
              void submit(true)
            }}
          >
            <Play size={14} />
            {testing ? "运行示例" : "离线试跑"}
          </button>
          <button type="button" className="st-primary" disabled={busy} onClick={() => void submit(false)}>
            <Check size={16} />
            {hasModel ? "保存并选用" : "保存到草稿"}
          </button>
        </div>
      </div>
    </>
  )
}
