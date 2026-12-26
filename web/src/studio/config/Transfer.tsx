import { useState } from "react"
import { Download, FileUp, LockKeyhole } from "lucide-react"
import { apiRequest, normalizeRequestErrorMessage } from "../../lib/api"
import { Dialog, Notice } from "../common"
import { counts, type Settings } from "./channels"
type TransferFile = { type: string; encrypted: boolean }
type Preview = { token: string; config: Settings; keyCount: number }
export function Transfer({
  action,
  version,
  close,
  imported,
}: {
  action: "export" | "import"
  version: string
  close: () => void
  imported: (s: Settings) => void
}) {
  const exporting = action === "export"
  const [includeKeys, include] = useState(false)
  const [passphrase, password] = useState("")
  const [repeat, confirm] = useState("")
  const [file, setFile] = useState<TransferFile>()
  const [preview, show] = useState<Preview>()
  const [error, report] = useState("")
  const [busy, wait] = useState(false)
  const requires = exporting ? includeKeys : file?.encrypted
  const endpoint = "/settings/transfer"
  function dismiss() {
    if (busy) return
    if (preview)
      void apiRequest(endpoint, { body: { version, action: "cancel", token: preview.token } }).catch(() => {})
    close()
  }
  async function load(value?: File) {
    setFile(undefined)
    report("")
    password("")
    if (!value) return
    try {
      if (value.size > 12 * 1024 * 1024) throw Error()
      const parsed = JSON.parse(await value.text())
      if (parsed?.type !== "ahabird-studio-settings-v1" || typeof parsed.encrypted !== "boolean") throw Error()
      setFile(parsed)
    } catch {
      report("请选择不超过 12 MiB 的个人版模型配置文件。")
    }
  }
  async function run() {
    if (busy) return
    wait(true)
    report("")
    try {
      if (preview) {
        imported(
          await apiRequest<Settings>("/settings", { method: "PUT", body: { version, importToken: preview.token } }),
        )
        return
      }
      if (requires && (passphrase.length < 10 || passphrase.length > 256))
        throw new Error("密码长度为 10 至 256 个字符。")
      if (exporting) {
        if (includeKeys && passphrase !== repeat) throw new Error("两次输入的密码不同。")
        const data = await apiRequest<TransferFile>(endpoint, {
          body: { action: "export", version, includeKeys, passphrase: includeKeys ? passphrase : undefined },
        })
        if (data.encrypted !== includeKeys) throw new Error("导出方式发生变化，请重新检查。")
        const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }))
        const link = document.createElement("a")
        link.href = url
        link.download = includeKeys ? "ahabird-settings.encrypted.json" : "ahabird-settings.json"
        document.body.append(link)
        link.click()
        link.remove()
        setTimeout(() => URL.revokeObjectURL(url), 10000)
        close()
      } else {
        const result = await apiRequest<Preview>(endpoint, {
          body: { action: "preview", file, version, passphrase: requires ? passphrase : undefined },
        })
        password("")
        show(result)
      }
    } catch (e) {
      report(normalizeRequestErrorMessage(e))
    } finally {
      wait(false)
    }
  }
  return (
    <Dialog title={exporting ? "导出配置" : "导入配置"} onClose={dismiss}>
      <div className="cfg-transfer">
        {preview ? (
          <>
            <h3>{counts(preview.config.channels)}</h3>
            {preview.config.channels.map((c) => (
              <div className="cfg-transfer-channel" key={c.id}>
                <strong>{c.name}</strong>
                <small>{c.baseUrl}</small>
              </div>
            ))}
            {preview.config.callProfiles?.map((m) => (
              <details className="cfg-incoming-method" key={m.id}>
                <summary>
                  {m.name} · {m.auth}
                </summary>
                <small>
                  {m.base} · {m.references}
                </small>
                <pre>{JSON.stringify(m.paths, null, 2) + "\n\n" + (m.script || "沿用内置转换")}</pre>
              </details>
            ))}
            <p>
              将替换现有的渠道、默认模型、调用方式、内置 Agent 和偏好设置，包含{" "}
              {preview.config.callProfiles?.length ?? 0} 份外部或自定义脚本，并载入 {preview.keyCount}{" "}
              个密钥。请核对服务地址。导入后请检查指定上传分组是否仍可用，项目和 S3 设置会保留。
            </p>
          </>
        ) : (
          <>
            <p>
              {exporting
                ? "导出已保存的渠道、模型、调用方式与脚本、内置 Agent 指令和偏好。默认不含密钥。上传通道、对象存储、外部连接与作品单独管理。"
                : "请先预览再确认替换。只导入来源可信的配置，请仔细核对服务地址、指令和调用脚本。"}
            </p>
            {exporting ? (
              <label className="cfg-check">
                <input type="checkbox" checked={includeKeys} onChange={(e) => include(e.target.checked)} />
                加密导出，包含本次运行已载入的 API Key
              </label>
            ) : (
              <label>
                配置文件
                <input
                  type="file"
                  accept=".json,application/json"
                  disabled={busy}
                  onChange={(e) => void load(e.target.files?.[0])}
                />
              </label>
            )}
            {requires && (
              <>
                <div className="cfg-warning">
                  <LockKeyhole size={15} />
                  请妥善保管文件和密码，密码遗失无法恢复。
                </div>
                <label>
                  {exporting ? "设置导出密码" : "输入导入密码"}
                  <input
                    type="password"
                    className="st-field"
                    autoComplete="new-password"
                    maxLength={256}
                    value={passphrase}
                    onChange={(e) => password(e.target.value)}
                  />
                </label>
                {exporting && (
                  <label>
                    再次输入密码
                    <input
                      type="password"
                      autoComplete="new-password"
                      className="st-field"
                      maxLength={256}
                      value={repeat}
                      onChange={(e) => confirm(e.target.value)}
                    />
                  </label>
                )}
              </>
            )}
          </>
        )}
        <Notice text={error} />
        <div className="cfg-row cfg-right">
          <button className="st-soft" disabled={busy} onClick={dismiss}>
            取消
          </button>
          <button className="st-primary" disabled={busy || (!exporting && !file)} onClick={() => void run()}>
            {exporting ? <Download size={15} /> : <FileUp size={15} />}
            {busy ? "处理中…" : exporting ? "下载配置" : preview ? "确认替换配置" : "预览配置"}
          </button>
        </div>
      </div>
    </Dialog>
  )
}
