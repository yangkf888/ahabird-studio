import { ChoiceSelect } from "../components/ui/choice-select"
import { useEffect, useRef, useState } from "react"
import {
  Check,
  CircleCheck,
  Copy,
  Database,
  Link2,
  LockKeyhole,
  ShieldCheck,
  UploadCloud,
  Server,
} from "lucide-react"
import { apiRequest, normalizeRequestErrorMessage } from "../lib/api"
import { Dialog, Notice } from "./common"
import {
  currentUpload,
  followsModel,
  GroupPicker,
  RelayForm,
  uploadAddress,
  uploadGroups,
  UsageSelect,
  type UploadSettings,
} from "./RelayUpload"
import "./object-storage.css"

type Config = UploadSettings & {
  version: string
  configured: boolean
  hasCredentials: boolean
  endpoint: string
  region: string
  bucket: string
  prefix: string
  forcePathStyle: boolean
  strategy: "manual" | "auto" | "json"
  linkType: "signed" | "public"
  expiresIn: number
  publicBaseUrl: string
}
type RefFile = { id: string; name: string }
type Link = { url: string; expiresAt: string | null; assetExpiresAt?: string | null }
export type UploadNotice = { endpoint: string; files: string[] } & (
  | {
      source: "follow" | "relay"
      channelName: string
      groupName: string
      format: "ahabird" | "multipart"
    }
  | {
      source?: undefined
      bucket: string
      hostname: string
      expiresIn: number | null
    }
)
const endpoint = "/object-storage"
const eventName = "studio:storage"
export const storageChanged = "studio:storage-changed"
export const editObjectStorage = () => window.dispatchEvent(new CustomEvent(eventName))
export const linkReference = (id: string, name: string) =>
  window.dispatchEvent(new CustomEvent(eventName, { detail: { id, name } }))
const lifetime = (seconds: number) =>
  seconds % 86400 === 0
    ? seconds / 86400 + " 天"
    : seconds % 3600 === 0
      ? seconds / 3600 + " 小时"
      : seconds / 60 + " 分钟"

export function StorageNotice({ upload }: { upload: UploadNotice }) {
  if (upload.source)
    return (
      <div className="st-transfer">
        <b>
          <UploadCloud size={16} />
          参考素材将通过中转站上传
        </b>
        <p>{upload.files.join("、")}</p>
        <small>
          上传通道　{upload.channelName} / {upload.groupName} ·{" "}
          {upload.source === "follow" ? "跟随模型渠道" : "指定上传渠道"}
        </small>
        <small>{upload.endpoint}</small>
        <small>模型将收到{upload.format === "ahabird" ? "临时" : ""}外链。文件保留时间和费用由中转站决定。</small>
      </div>
    )
  return (
    <div className="st-transfer">
      <b>
        <UploadCloud size={16} />
        参考素材将上传到对象存储
      </b>
      <p>{upload.files.join("、")}</p>
      <small>
        存储桶 {upload.bucket} · {upload.endpoint}
      </small>
      <small>
        模型将收到来自 {upload.hostname} 的
        {upload.expiresIn ? "签名链接，有效期 " + lifetime(upload.expiresIn) : "公开链接"}
        。存储服务可能收费，桶内文件需自行清理。
      </small>
    </div>
  )
}

function StorageForm({
  config,
  done,
  lock,
}: {
  config: Config
  done: (saved: Config) => void
  lock: (value: boolean) => void
}) {
  const [form, change] = useState(config)
  const [accessKeyId, key] = useState("")
  const [secretAccessKey, secret] = useState("")
  const [error, report] = useState("")
  const [notice, notify] = useState("")
  const [busy, wait] = useState("")
  const [clearing, clear] = useState(false)
  const reusable =
    config.hasCredentials &&
    config.endpoint === form.endpoint.trim().replace(/\/+$/, "") &&
    config.region === form.region.trim() &&
    config.bucket === form.bucket.trim() &&
    config.forcePathStyle === form.forcePathStyle
  function update(patch: Partial<Config>) {
    notify("")
    report("")
    clear(false)
    if ("endpoint" in patch) {
      key("")
      secret("")
    }
    change({ ...form, ...patch })
  }
  async function submit(action: "save" | "test" | "clear") {
    if (busy) return
    wait(action)
    lock(true)
    report("")
    notify("")
    try {
      if (action === "clear") {
        const next = await apiRequest<Config>(endpoint, {
          method: "DELETE",
          body: { version: config.version },
        })
        done(next)
        return
      }
      if (Boolean(accessKeyId.trim()) !== Boolean(secretAccessKey.trim()))
        throw new Error("需要同时填写存储访问 ID 和密钥。")
      if (
        !reusable &&
        !accessKeyId.trim() &&
        !(action === "save" && form.strategy === "manual" && config.configured)
      )
        throw new Error("请填写对象存储的 Access Key ID 和 Secret Access Key。")
      const {
        version,
        endpoint: address,
        region,
        bucket,
        prefix,
        forcePathStyle,
        strategy,
        linkType,
        expiresIn,
        publicBaseUrl,
      } = form
      const body = {
        version,
        endpoint: address,
        region,
        bucket,
        prefix,
        forcePathStyle,
        strategy,
        linkType,
        expiresIn,
        publicBaseUrl,
        accessKeyId,
        secretAccessKey,
      }
      if (action === "test") {
        await apiRequest(endpoint + "/test", { body })
        notify("可以访问存储桶。首次生成外链时还会验证文件上传和读取。")
        return
      }
      done(await apiRequest<Config>(endpoint, { method: "PUT", body }))
    } catch (e) {
      report(normalizeRequestErrorMessage(e))
    } finally {
      wait("")
      lock(false)
      clear(false)
    }
  }
  return (
    <form
      className="st-storage"
      onSubmit={(e) => {
        e.preventDefault()
        void submit("save")
      }}
      onChange={() => {
        report("")
        notify("")
        clear(false)
      }}
    >
      <p className="st-storage-lead">用 S3 兼容服务为参考图片、视频或音频生成外链。原文件和作品仍保存在本机。</p>
      <fieldset disabled={!!busy}>
        <section className="st-store-section">
          <div className="st-row st-spread">
            <h3>
              <Database size={16} />
              存储桶
            </h3>
            <small>
              {config.configured
                ? config.hasCredentials
                  ? "本次已载入密钥"
                  : "已保存配置 · 待输入密钥"
                : "尚未配置"}
            </small>
          </div>
          <label>
            服务地址（Endpoint）
            <input
              className="st-field"
              type="url"
              placeholder="https://s3.example.com"
              autoComplete="off"
              required
              value={form.endpoint}
              onChange={(e) => update({ endpoint: e.target.value })}
            />
          </label>
          <div className="st-store-grid">
            <label>
              存储桶名称（Bucket）
              <input
                className="st-field"
                placeholder="my-bucket"
                required
                maxLength={63}
                value={form.bucket}
                onChange={(e) => update({ bucket: e.target.value })}
              />
            </label>
            <label>
              存储区域（Region）
              <input
                className="st-field"
                required
                maxLength={64}
                value={form.region}
                placeholder="auto / us-east-1"
                onChange={(e) => update({ region: e.target.value })}
              />
            </label>
            <label>
              目录前缀
              <input
                className="st-field"
                maxLength={180}
                placeholder="可选"
                value={form.prefix}
                onChange={(e) => update({ prefix: e.target.value })}
              />
            </label>
            <label>
              寻址方式
              <ChoiceSelect
                label="寻址方式"
                value={form.forcePathStyle ? "path" : "host"}
                menuWidth={230}
                onChange={(style) => update({ forcePathStyle: style === "path" })}
                options={[
                  { value: "path", label: "路径式 · 地址/桶名" },
                  { value: "host", label: "虚拟主机式 · 桶名.地址" },
                ]}
              />
            </label>
          </div>
          <small>服务地址不含桶名。Cloudflare R2 填账户的 S3 API 地址，区域填 auto。</small>
          <div className="st-store-grid">
            <label>
              Access Key ID
              <input
                className="st-field"
                autoComplete="off"
                spellCheck={false}
                type="password"
                placeholder={reusable ? "已载入，留空沿用" : "存储访问 ID"}
                value={accessKeyId}
                onChange={(e) => key(e.target.value)}
              />
            </label>
            <label>
              Secret Access Key
              <input
                className="st-field"
                autoComplete="new-password"
                type="password"
                placeholder={reusable ? "已载入，留空沿用" : "存储访问密钥"}
                value={secretAccessKey}
                onChange={(e) => secret(e.target.value)}
              />
            </label>
          </div>
          <small>请使用有该目录读写权限的存储密钥。密钥仅在本次运行有效，重启后需重新填写。</small>
        </section>
        <section className="st-store-section">
          <h3>
            <Link2 size={16} />
            外链与上传
          </h3>
          <div className="st-choice">
            <button
              type="button"
              aria-pressed={form.linkType === "signed"}
              onClick={() => update({ linkType: "signed" })}
            >
              <span>限时签名链接</span>
              {form.linkType === "signed" && <CircleCheck size={16} />}
            </button>
            <button
              type="button"
              aria-pressed={form.linkType === "public"}
              onClick={() => update({ linkType: "public" })}
            >
              <span>公开访问地址</span>
              {form.linkType === "public" && <CircleCheck size={16} />}
            </button>
          </div>
          {form.linkType === "signed" ? (
            <label>
              链接有效期
              <ChoiceSelect
                label="链接有效期"
                value={form.expiresIn}
                onChange={(seconds) => update({ expiresIn: Number(seconds) })}
                options={[900, 3600, 21600, 86400, 604800].map((seconds) => ({
                  value: seconds,
                  label: lifetime(seconds),
                }))}
              />
            </label>
          ) : (
            <label>
              公开访问地址（含自定义域名）
              <input
                type="url"
                className="st-field"
                required
                placeholder="https://media.example.com"
                value={form.publicBaseUrl}
                onChange={(e) => update({ publicBaseUrl: e.target.value })}
              />
            </label>
          )}
          <small>
            {form.linkType === "signed"
              ? "适合私有桶。签名链接包含访问 ID，持有链接的人可在有效期内读取文件。"
              : "请确保域名已映射至桶的根目录并允许公开读取。Studio 不会修改桶权限。"}
          </small>
          <UsageSelect strategy={form.strategy} change={(strategy) => update({ strategy })} />
          <small className="st-store-hint">
            {config.source && config.source !== "s3"
              ? "保存后改用 S3 对象存储，保留已配置的中转站。"
              : "桶内文件需要自行清理。可在存储服务中为这个目录设置到期删除规则。"}
          </small>
        </section>
      </fieldset>
      <div className="st-store-footer">
        <Notice text={error} />
        {notice && (
          <p role="status" className="st-good">
            {notice}
          </p>
        )}
        {clearing ? (
          <div className="st-row st-spread">
            <span>清除本机设置？桶内文件会保留。</span>
            <button type="button" onClick={() => clear(false)}>
              取消
            </button>
            <button
              type="button"
              disabled={!!busy}
              className="st-soft st-danger"
              onClick={() => void submit("clear")}
            >
              确认清除
            </button>
          </div>
        ) : (
          <div className="st-row">
            {config.configured && (
              <button type="button" className="st-danger" disabled={!!busy} onClick={() => clear(true)}>
                清除配置
              </button>
            )}
            <button type="button" className="st-soft st-push" disabled={!!busy} onClick={() => void submit("test")}>
              <ShieldCheck size={15} />
              {busy === "test" ? "检查中…" : "测试连接"}
            </button>
            <button type="submit" className="st-primary" disabled={!!busy}>
              <Check size={15} />
              {busy === "save" ? "正在保存…" : "保存配置"}
            </button>
          </div>
        )}
      </div>
    </form>
  )
}

function ReferenceLink({
  file,
  config,
  configure,
  lock,
}: {
  file: RefFile
  config: Config
  configure: () => void
  lock: (value: boolean) => void
}) {
  const relay = config.source === "follow" || config.source === "relay"
  const follow = followsModel(config)
  const [group, pick] = useState(() => currentUpload(config, follow))
  const rule = !follow ? config.relay : undefined
  const [result, setResult] = useState<Link>()
  const [error, report] = useState("")
  const [busy, setBusy] = useState(false)
  const [copied, copy] = useState(false)
  const transfer = useRef<AbortController | null>(null)
  const copyButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (result) copyButton.current?.focus()
  }, [result])
  useEffect(() => () => transfer.current?.abort(), [])
  async function upload() {
    if (busy) return
    setBusy(true)
    lock(true)
    report("")
    copy(false)
    const controller = new AbortController()
    transfer.current = controller
    try {
      setResult(
        await apiRequest<Link>(endpoint + "/link", {
          body: {
            version: config.version,
            assetId: file.id,
            ...(relay ? { modelsVersion: config.modelsVersion, groupId: group?.groupId } : {}),
          },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(320000)]),
        }),
      )
    } catch (e) {
      report(
        controller.signal.aborted
          ? relay
            ? "已取消。已上传的文件将按中转站规则保留。"
            : "已取消。若文件已上传，请在存储服务中自行清理。"
          : normalizeRequestErrorMessage(e),
      )
    } finally {
      transfer.current = null
      setBusy(false)
      lock(false)
    }
  }
  const ready = relay
    ? group && (group.hasKey || group.local || rule?.auth === "none")
    : config.configured && config.hasCredentials
  return (
    <div className="st-storage st-ref-link">
      <div className="st-row">
        <UploadCloud size={18} />
        <strong>{file.name}</strong>
      </div>
      {relay ? (
        <>
          {follow && !busy && !result && (
            <GroupPicker
              groups={uploadGroups(config, true)}
              group={group}
              choose={(next) => {
                pick(next)
                report("")
              }}
            />
          )}
          {group && (
            <div className="st-transfer">
              <b>
                <Server size={16} />
                {group.channelName} / {group.groupName}
              </b>
              <small>{uploadAddress(group, rule?.format, rule?.path)}</small>
            </div>
          )}
          {ready ? (
            <small>仅上传这份原文件。持有外链的人可以读取素材，保留时间和费用由中转站决定。</small>
          ) : (
            <p>
              {group
                ? "该分组未载入 Key，请先在模型设置中填写并保存。"
                : !follow
                  ? "上传渠道已变更，请重新配置。"
                  : "请选择 AhaBird 分组，或在上传通道设置中指定其他服务。"}
            </p>
          )}
        </>
      ) : !ready ? (
        <p>
          {config.configured ? "请重新填写本次运行要使用的存储密钥。" : "请先配置对象存储。原文件会保留在本机。"}
        </p>
      ) : (
        <>
          <p>
            目标存储桶 <b>{config.bucket}</b>
            <br />
            <small>{config.endpoint}</small>
          </p>
          <p>
            {config.linkType === "signed"
              ? "链接有效期为 " + lifetime(config.expiresIn) + "，请只分享给需要访问的人。"
              : "使用 " + config.publicBaseUrl + " 生成公开链接，任何拿到链接的人都可能访问原文件。"}
          </p>
          <small>仅上传这一份原文件。存储服务可能收费，文件需在桶内自行清理。</small>
        </>
      )}
      {result && (
        <>
          <label>
            素材外链
            <input className="st-field" readOnly value={result.url} onFocus={(e) => e.currentTarget.select()} />
          </label>
          <small>
            {result.expiresAt
              ? "预计到期时间 " + new Date(result.expiresAt).toLocaleString()
              : relay
                ? "站点未返回链接到期时间，请仅分享给需要访问的人。"
                : "公开地址没有自动到期时间。"}
          </small>
          {result.assetExpiresAt && <small>素材保留至 {new Date(result.assetExpiresAt).toLocaleString()}</small>}
        </>
      )}
      <Notice text={error} />
      <div className="st-row">
        {busy ? (
          <button className="st-soft" onClick={() => transfer.current?.abort()}>
            取消上传
          </button>
        ) : (
          <button className="st-soft" onClick={configure}>
            <LockKeyhole size={15} />
            {relay ? "上传通道设置" : "对象存储设置"}
          </button>
        )}
        {ready &&
          (!result ? (
            <button className="st-primary st-push" disabled={busy} onClick={() => void upload()}>
              {busy ? "上传并验证中…" : "上传并生成外链"}
            </button>
          ) : (
            <button
              ref={copyButton}
              className="st-primary st-push"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(result.url)
                  copy(true)
                  report("")
                } catch {
                  report("请选中链接后手动复制。")
                }
              }}
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? "已复制" : "复制外链"}
            </button>
          ))}
      </div>
    </div>
  )
}

export function StorageDialogs() {
  const [target, open] = useState<RefFile | null | undefined>()
  const [config, setConfig] = useState<Config>()
  const [editing, edit] = useState(false)
  const [locked, lock] = useState(false)
  const [section, selectSection] = useState<"relay" | "s3">("s3")
  const [error, report] = useState("")
  const [revision, refresh] = useState(0)
  const [message, feedback] = useState("")
  useEffect(() => {
    if (!message) return
    const timeout = window.setTimeout(() => feedback(""), 2500)
    return () => window.clearTimeout(timeout)
  }, [message])
  useEffect(() => {
    const show = (event: Event) => {
      // Clear the last form before the dialog opens. A delayed read must not
      // replace an input the user just changed on a stale form.
      setConfig(undefined)
      report("")
      feedback("")
      open((event as CustomEvent<RefFile | null>).detail ?? null)
      edit(false)
      refresh((n) => n + 1)
    }
    window.addEventListener(eventName, show)
    return () => window.removeEventListener(eventName, show)
  }, [])
  useEffect(() => {
    if (target === undefined) return
    let current = true
    report("")
    apiRequest<Config>(endpoint)
      .then((value) => {
        if (current) {
          setConfig(value)
          selectSection(value.source && value.source !== "s3" ? "relay" : "s3")
        }
      })
      .catch((e) => {
        if (current) report(normalizeRequestErrorMessage(e))
      })
    return () => {
      current = false
    }
  }, [target, revision])
  const close = () => {
    if (locked) return
    if (editing && target) edit(false)
    else open(undefined)
  }
  const done = (saved: Config) => {
    setConfig(saved)
    window.dispatchEvent(new Event(storageChanged))
    if (target) edit(false)
    else {
      feedback(
        section === "relay"
          ? "上传通道已保存"
          : saved.configured
            ? "对象存储配置已保存"
            : "已清除本机的对象存储配置",
      )
      open(undefined)
    }
  }
  if (target === undefined)
    return message ? (
      <div className="st-store-feedback" role="status">
        <CircleCheck size={16} />
        {message}
      </div>
    ) : null
  return (
    <Dialog title={editing || !target ? "上传与存储" : "生成素材外链"} onClose={close}>
      {error ? (
        <>
          <Notice text={error} />
          <button className="st-soft" onClick={() => refresh((n) => n + 1)}>
            重新读取
          </button>
        </>
      ) : !config ? (
        <p>正在读取设置…</p>
      ) : target && !editing ? (
        <ReferenceLink
          key={config.version}
          file={target}
          config={config}
          configure={() => edit(true)}
          lock={lock}
        />
      ) : (
        <>
          {config.source && (
            <div className="st-store-tabs" role="group" aria-label="参考素材上传通道">
              <button
                type="button"
                disabled={locked}
                aria-pressed={section === "relay"}
                onClick={() => selectSection("relay")}
              >
                <Server size={16} />
                中转站上传{config.source !== "s3" && <i>使用中</i>}
              </button>
              <button
                type="button"
                disabled={locked}
                aria-pressed={section === "s3"}
                onClick={() => selectSection("s3")}
              >
                <Database size={16} />
                S3 对象存储{config.source === "s3" && <i>使用中</i>}
              </button>
            </div>
          )}
          <div hidden={section !== "s3"}>
            <StorageForm key={config.version} config={config} done={done} lock={lock} />
          </div>
          {config.source && (
            <div hidden={section !== "relay"}>
              <RelayForm
                key={config.version}
                config={config}
                done={done}
                lock={lock}
                models={() => {
                  open(undefined)
                  window.dispatchEvent(new Event("studio:settings"))
                }}
              />
            </div>
          )}
        </>
      )}
    </Dialog>
  )
}
