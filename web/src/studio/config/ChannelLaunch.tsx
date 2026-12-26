import { useEffect, useState } from "react"
import { Check, Link2 } from "lucide-react"
import { apiRequest, normalizeRequestErrorMessage } from "../../lib/api"
import { signalModelChange } from "../../app/ui/model-changes"
import { Dialog, Notice } from "../common"
import { inferLane, type FetchedModel } from "./channels"

type Launch = { baseUrl: string; apiKey: string; channelName: string; groupName: string; sync: boolean }
type Result = { channelName: string; groupName: string; added: number }

// Only consume the fragment sent by the relay launcher. Never combine a
// query-provided host with a fragment key. Clear it before any network calls.
export function takeChannelLaunch(): Launch | string | null {
  const url = new URL(location.href)
  const hash = new URLSearchParams(url.hash.slice(1))
  const keys = ["baseUrl", "baseurl", "apiKey", "apikey", "channelName", "groupName", "autoSync"]
  const hasLaunch = keys.slice(0, 4).some((k) => hash.has(k))
  const queryKey = url.searchParams.has("apiKey") || url.searchParams.has("apikey")
  if (!hasLaunch && !queryKey) return null
  if (hasLaunch) url.hash = ""
  for (const key of keys) url.searchParams.delete(key)
  history.replaceState(history.state, "", url.pathname + url.search + url.hash)
  const invalid = "未连接。请从中转站重新打开个人版，或前往模型设置手动添加渠道。"
  if (queryKey) return "已移除查询参数中的 Key。请改用中转站的安全跳转方式，并在站点更换已暴露的密钥。"
  if (
    keys.some((k) => hash.getAll(k).length > 1) ||
    (hash.has("baseUrl") && hash.has("baseurl")) ||
    (hash.has("apiKey") && hash.has("apikey"))
  )
    return invalid
  const raw = (hash.get("baseUrl") ?? hash.get("baseurl"))?.trim()
  const apiKey = (hash.get("apiKey") ?? hash.get("apikey"))?.trim()
  if (
    !raw ||
    !apiKey ||
    apiKey.length > 4096 ||
    !/^[\x21-\x7e]+$/.test(apiKey) ||
    raw.length > 1024 ||
    /[?#\\\s]/.test(raw) ||
    !URL.canParse(raw)
  )
    return invalid
  const target = new URL(raw)
  if (
    target.username ||
    target.password ||
    (target.protocol !== "https:" &&
      !(target.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname)))
  )
    return invalid
  const baseUrl = target.origin + (target.pathname.replace(/\/+$/, "") || "/v1")
  const channelName = hash.get("channelName")?.trim() || target.hostname
  const groupName = hash.get("groupName")?.trim() || "默认分组"
  if (
    [channelName, groupName].some((s) => s.length > 60 || /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(s)) ||
    [channelName, groupName, baseUrl].some((s) => s.includes(apiKey) || s.includes(encodeURIComponent(apiKey)))
  )
    return invalid
  return { baseUrl, apiKey, channelName, groupName, sync: hash.get("autoSync") === "1" }
}

export function ChannelLaunch() {
  const [launch, setLaunch] = useState(takeChannelLaunch)
  const [busy, wait] = useState(false)
  const [error, report] = useState("")
  const [result, show] = useState<Result>()
  useEffect(() => {
    const receive = () => {
      const incoming = takeChannelLaunch()
      if (incoming && !busy) {
        report("")
        show(undefined)
        setLaunch(incoming)
      }
    }
    window.addEventListener("hashchange", receive)
    return () => window.removeEventListener("hashchange", receive)
  }, [busy])
  const close = () => {
    if (!busy) {
      setLaunch(null)
      show(undefined)
      report("")
    }
  }
  async function connect(sync: boolean) {
    if (busy || !launch || typeof launch === "string") return
    wait(true)
    report("")
    try {
      const { version } = await apiRequest<{ version: string }>("/settings")
      const { apiKey, baseUrl, channelName, groupName } = launch
      const entries = sync
        ? await apiRequest<FetchedModel[]>("/settings/discover", {
            body: { version, channelId: "launch", groupId: "launch", apiKey, baseUrl, format: "openai" },
          })
        : []
      const models = entries.map((m) => ({ name: m.name, kinds: [inferLane(m)] }))
      const saved = await apiRequest<Result>("/settings/connect", {
        body: { version, baseUrl, apiKey, channelName, groupName, models },
      })
      setLaunch(null)
      show(saved)
      signalModelChange()
      window.dispatchEvent(new Event("studio:storage-changed"))
    } catch (e) {
      report(normalizeRequestErrorMessage(e))
    } finally {
      wait(false)
    }
  }
  if (!launch && !result) return null
  return (
    <Dialog title={result ? "已连接中转站" : "连接中转站"} onClose={close}>
      <div className="st-storage st-ref-link">
        {typeof launch === "string" ? (
          <Notice text={launch} />
        ) : launch ? (
          <>
            <div className="st-transfer">
              <b>
                <Link2 size={16} />
                {launch.channelName} / {launch.groupName}
              </b>
              <span>{launch.baseUrl}</span>
              <small>AhaBird API · 已收到 Key，仅本次运行使用</small>
            </div>
            <p>请确认这是你选择的中转站。连接后可使用该分组上传参考素材。已设置的固定上传通道和 S3 不会改变。</p>
            <small>
              同名且未载入 Key 的分组会沿用原配置。已有的 Key
              和模型会保留。同步时仅向上方地址请求模型列表，不上传素材。
            </small>
            <Notice text={error} />
            <div className="st-row st-end">
              <button type="button" disabled={busy} onClick={close}>
                取消
              </button>
              {launch.sync && (
                <button type="button" className="st-soft" disabled={busy} onClick={() => void connect(false)}>
                  仅连接
                </button>
              )}
              <button
                type="button"
                className="st-primary"
                disabled={busy}
                onClick={() => void connect(launch.sync)}
              >
                {busy ? "正在连接…" : launch.sync ? "连接并同步模型" : "确认连接"}
              </button>
            </div>
          </>
        ) : result ? (
          <>
            <b>
              {result.channelName} / {result.groupName}
            </b>
            <p>
              {result.added
                ? "已添加 " + result.added + " 个新模型。请在模型设置中核对用途。"
                : "分组已连接。可以在模型设置中添加模型，或直接用于上传。"}
            </p>
            <div className="st-row st-end">
              <button
                className="st-soft"
                onClick={() => {
                  close()
                  window.dispatchEvent(new Event("studio:storage"))
                }}
              >
                上传通道
              </button>
              <button className="st-primary" onClick={close}>
                <Check size={15} />
                完成
              </button>
            </div>
          </>
        ) : null}
      </div>
    </Dialog>
  )
}
