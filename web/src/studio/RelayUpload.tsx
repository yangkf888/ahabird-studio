import { useRef, useState, useEffect } from "react"
import { ArrowRight, Check, CircleCheck, KeyRound, Server, UploadCloud } from "lucide-react"
import { ChoiceSelect } from "../components/ui/choice-select"
import { apiRequest, normalizeRequestErrorMessage } from "../lib/api"
import { Notice } from "./common"

type UploadGroup = {
  channelId: string
  channelName: string
  groupId: string
  groupName: string
  baseUrl: string
  protocol: "ahabird" | "openai"
  hasKey: boolean
  local: boolean
}
type RelayConfig = Pick<UploadGroup, "channelId" | "groupId" | "baseUrl" | "protocol"> & {
  format: "ahabird" | "multipart"
  strategy: "manual" | "auto" | "json"
  path?: string
  field?: string
  urlPath?: string
  auth?: "bearer" | "x-api-key" | "none"
}
export type UploadSettings = {
  version: string
  source?: "follow" | "relay" | "s3"
  modelsVersion?: string
  uploadGroups?: UploadGroup[]
  relay?: RelayConfig | null
}
export const followsModel = (s: UploadSettings) => s.source === "follow"
export const uploadGroups = (s: UploadSettings, follow: boolean) =>
  (s.uploadGroups ?? []).filter((g) => !follow || g.protocol === "ahabird")
const ready = (g: UploadGroup) => g.hasKey || g.local
export function currentUpload(s: UploadSettings, follow: boolean) {
  const groups = uploadGroups(s, follow)
  if (!follow && s.relay)
    return groups.find(
      (g) =>
        g.channelId === s.relay!.channelId &&
        g.groupId === s.relay!.groupId &&
        g.baseUrl === s.relay!.baseUrl &&
        g.protocol === s.relay!.protocol,
    )
  const usable = groups.filter(ready)
  return usable.length === 1 ? usable[0] : groups.length === 1 ? groups[0] : undefined
}
export function uploadAddress(group: UploadGroup, format?: string, path?: string) {
  return format === "multipart" ? new URL(group.baseUrl).origin + (path || "") : group.baseUrl + "/media/uploads"
}

export function GroupPicker({
  groups,
  group,
  choose,
}: {
  groups: UploadGroup[]
  group?: UploadGroup
  choose: (group: UploadGroup) => void
}) {
  const channels = Array.from(new Map(groups.map((g) => [g.channelId, g])).values())
  const active = groups.filter((g) => g.channelId === group?.channelId)
  return (
    <div className="st-store-grid">
      <label>
        上传渠道
        <ChoiceSelect
          label="上传渠道"
          menuWidth={220}
          value={group?.channelId ?? ""}
          placeholder={channels.length ? "请选择渠道" : "暂无可用渠道"}
          options={channels.map((c) => ({ value: c.channelId, label: c.channelName }))}
          onChange={(id) => {
            const candidates = groups.filter((g) => g.channelId === id)
            choose(candidates.find(ready) ?? candidates[0])
          }}
        />
      </label>
      <label>
        Key 分组
        <ChoiceSelect
          label="上传 Key 分组"
          menuWidth={220}
          value={group?.groupId ?? ""}
          placeholder="请选择分组"
          options={active.map((g) => ({
            value: g.groupId,
            label: g.groupName + (ready(g) ? "" : " · 待填 Key"),
          }))}
          onChange={(id) => choose(active.find((g) => g.groupId === id)!)}
        />
      </label>
    </div>
  )
}
export function UsageSelect({
  strategy,
  change,
}: {
  strategy: RelayConfig["strategy"]
  change: (value: RelayConfig["strategy"]) => void
}) {
  return (
    <>
      <label>
        什么时候使用外链
        <ChoiceSelect
          label="什么时候使用外链"
          value={strategy}
          menuWidth={340}
          onChange={(value) => change(value as RelayConfig["strategy"])}
          options={[
            { value: "auto", label: "生成时自动使用 · 保留接口原格式" },
            { value: "manual", label: "仅手动生成外链" },
            { value: "json", label: "自动使用 · 兼容接口用 URL 数组（JSON）" },
          ]}
        />
      </label>
      <small>
        {strategy === "manual"
          ? "在素材库或画布预览中手动生成。模型调用仍用原有传输方式。"
          : strategy === "auto"
            ? "确认后用于图像和视频理解、AhaBird 协议的图片编辑及视频参考。标准兼容接口的文件表单保持不变。"
            : "仅适合接受 images、videos、audios 等 URL 数组的接口。带参考的兼容接口将改用 JSON，替代文件表单。"}
      </small>
    </>
  )
}
type Props<T extends UploadSettings> = {
  config: T
  done: (saved: T) => void
  lock: (locked: boolean) => void
  models: () => void
}
export function RelayForm<T extends UploadSettings>({ config, done, lock, models }: Props<T>) {
  const saved = config.relay
  const [follow, setFollow] = useState(config.source === "follow" || !saved)
  const [group, pick] = useState(() => currentUpload(config, follow))
  const [format, setFormat] = useState(saved?.format ?? "ahabird")
  const [strategy, setStrategy] = useState(saved?.strategy ?? "auto")
  const [path, setPath] = useState(saved?.path ?? "/v1/upload")
  const [field, setField] = useState(saved?.field ?? "file")
  const [urlPath, setUrlPath] = useState(saved?.urlPath ?? "data.url")
  const [auth, setAuth] = useState(saved?.auth ?? "bearer")
  const [busy, setBusy] = useState("")
  const [notice, notify] = useState("")
  const [error, report] = useState("")
  const ongoing = useRef<AbortController | null>(null)
  useEffect(() => () => ongoing.current?.abort(), [])
  const groups = uploadGroups(config, follow)
  const form = !follow && format === "multipart"
  const anonymous = form && auth === "none"
  const available = group && (ready(group) || anonymous)
  const mismatch = !follow && saved && !currentUpload(config, false) && !group
  const endpoint = group ? uploadAddress(group, form ? "multipart" : "ahabird", path) : ""
  function reset() {
    notify("")
    report("")
  }
  function switchMode(next: boolean) {
    if (follow === next) return
    reset()
    setFollow(next)
    pick(currentUpload(config, next))
  }
  async function submit(test: boolean) {
    if (busy) return
    reset()
    if ((!follow || test) && !group) return report("请先选择上传渠道和 Key 分组。")
    if ((!follow || test) && !available) return report("请先在模型设置中为该分组填写 API Key 并保存。")
    const controller = new AbortController()
    ongoing.current = controller
    setBusy(test ? "test" : "save")
    lock(true)
    const body = {
      version: config.version,
      modelsVersion: config.modelsVersion,
      source: follow ? "follow" : "relay",
      groupId: group?.groupId,
      ...(!follow ? { format, strategy } : {}),
      ...(form ? { path, field, urlPath, auth } : {}),
    }
    try {
      if (test) {
        const result = await apiRequest<{ hostname: string }>("/object-storage/channel-test", {
          body,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(320000)]),
        })
        notify("上传和读取验证通过 · " + result.hostname)
      } else {
        done(await apiRequest<T>("/object-storage/channel", { method: "PUT", body }))
      }
    } catch (e) {
      report(controller.signal.aborted ? "已取消测试，已上传的小图由中转站管理。" : normalizeRequestErrorMessage(e))
    } finally {
      ongoing.current = null
      setBusy("")
      lock(false)
    }
  }
  return (
    <form
      className="st-storage st-relay"
      onSubmit={(e) => {
        e.preventDefault()
        void submit(false)
      }}
      onChange={reset}
    >
      <fieldset disabled={!!busy}>
        <section className="st-store-section">
          <h3>
            <Server size={16} />
            上传方式
          </h3>
          <div className="st-choice">
            {([true, false] as const).map((value) => (
              <button
                type="button"
                key={String(value)}
                aria-pressed={follow === value}
                onClick={() => switchMode(value)}
              >
                {value ? "跟随模型渠道" : "指定上传渠道"}
                {follow === value && <CircleCheck size={16} />}
              </button>
            ))}
          </div>
          <small>
            {follow
              ? "使用 AhaBird API 时，参考素材按需通过当前模型的 Key 分组上传。其他协议沿用原有传输方式。"
              : "只用下面选定的分组上传，模型继续使用自己的 Key。上传失败会停止本次请求。"}
          </small>
          {follow && (
            <h3 className="st-relay-target">
              <KeyRound size={16} />
              测试使用的分组
            </h3>
          )}
          <GroupPicker
            groups={groups}
            group={group}
            choose={(next) => {
              reset()
              pick(next)
            }}
          />
          {mismatch && <Notice text="原上传分组已停用、移除或更改地址。请重新选择并保存。" />}
          {group && <small className="st-relay-url">{group.baseUrl}</small>}
          {form && endpoint && <code className="st-relay-url">POST {endpoint}</code>}
          {!available && (!group || !anonymous) && (
            <div className="st-row st-relay-help">
              <small>
                {!groups.length
                  ? "请先添加并启用渠道。"
                  : !group
                    ? "请选择已保存的渠道与分组。"
                    : "该分组还没有载入 Key。"}
              </small>
              <button type="button" className="st-link" onClick={models}>
                模型设置 <ArrowRight size={13} />
              </button>
            </div>
          )}
          {!follow && (
            <UsageSelect
              strategy={strategy}
              change={(next) => {
                reset()
                setStrategy(next)
              }}
            />
          )}
          {follow && <small>此处选择仅用于测试。手动生成外链时可单独选择分组。</small>}
        </section>
        <section className="st-store-section">
          <h3>
            <UploadCloud size={16} />
            上传协议
          </h3>
          {follow ? (
            <strong>AhaBird 临时媒体</strong>
          ) : (
            <ChoiceSelect
              label="上传协议"
              value={format}
              menuWidth={270}
              onChange={(next) => {
                reset()
                setFormat(next as RelayConfig["format"])
              }}
              options={[
                { value: "ahabird", label: "AhaBird 临时媒体" },
                { value: "multipart", label: "通用表单 · multipart/form-data" },
              ]}
            />
          )}
          {form ? (
            <>
              <label>
                上传路径
                <input
                  className="st-field"
                  value={path}
                  required
                  maxLength={256}
                  autoComplete="off"
                  placeholder="/v1/upload"
                  onChange={(e) => setPath(e.target.value)}
                />
              </label>
              <div className="st-store-grid">
                <label>
                  文件字段
                  <input
                    className="st-field"
                    value={field}
                    required
                    maxLength={64}
                    placeholder="file"
                    onChange={(e) => setField(e.target.value)}
                  />
                </label>
                <label>
                  外链字段
                  <input
                    className="st-field"
                    value={urlPath}
                    required
                    maxLength={128}
                    placeholder="data.url"
                    onChange={(e) => setUrlPath(e.target.value)}
                  />
                </label>
              </div>
              <label>
                鉴权方式
                <ChoiceSelect
                  label="鉴权方式"
                  value={auth}
                  onChange={(next) => {
                    reset()
                    setAuth(next as typeof auth)
                  }}
                  menuWidth={230}
                  options={[
                    { value: "bearer", label: "Authorization · Bearer" },
                    { value: "x-api-key", label: "x-api-key" },
                    { value: "none", label: "不发送 Key" },
                  ]}
                />
              </label>
              <small>路径从站点根目录开始，外链字段按响应填写，如 url、data.url 或 data.0.url。</small>
            </>
          ) : (
            <>
              <div className="st-relay-flow">
                <span>申请地址</span>
                <ArrowRight size={14} />
                <span>直传文件</span>
                <ArrowRight size={14} />
                <span>确认外链</span>
              </div>
              <small>申请和确认使用同一分组的 Key，直传时仅使用签名。外链时效以站点返回为准。</small>
              <small>
                图片支持 PNG、JPEG、GIF 和 WebP，最大 20 MiB。MP4 最大 256 MiB，MP3 和 WAV 最大 64 MiB。
              </small>
            </>
          )}
          {!form && endpoint && <code className="st-relay-url">POST {endpoint}</code>}
          <small className="st-store-hint">
            测试仅上传一张内置小图并验证读取，不调用生成模型。文件保留时间与费用以中转站为准。
          </small>
        </section>
      </fieldset>
      <div className="st-store-footer">
        <Notice text={error} />
        {notice && (
          <p className="st-good" role="status">
            {notice}
          </p>
        )}
        <div className="st-row">
          {config.source === "s3" && <small>保存后切换至中转站，保留 S3 设置。</small>}
          {busy === "test" ? (
            <button type="button" className="st-soft st-push" onClick={() => ongoing.current?.abort()}>
              取消测试
            </button>
          ) : (
            <button
              type="button"
              className="st-soft st-push"
              disabled={!!busy || !available}
              onClick={() => void submit(true)}
            >
              <UploadCloud size={15} />
              测试上传
            </button>
          )}
          <button type="submit" className="st-primary" disabled={!!busy}>
            <Check size={15} />
            {busy === "save" ? "保存中…" : "保存配置"}
          </button>
        </div>
      </div>
    </form>
  )
}
