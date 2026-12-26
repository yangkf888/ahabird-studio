import { openAsBlob } from "node:fs"
import { checkedRead, createObjectStorage } from "./object-storage.js"
import { checkRelayFile, relayOptions, uploadRelay } from "./relay-upload.js"
import { problem, transaction, validate } from "./errors.js"

const key = "reference-upload-channel"
const testImage = new Blob(
  [
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    ),
  ],
  { type: "image/png" },
)
const changed = () => problem("上传通道已更改，请重新核对渠道地址与 Key 分组。", 409, "UPLOAD_CHANGED")
const currentGroup = (group, rule) =>
  group.channelId === rule.channelId &&
  group.groupId === rule.groupId &&
  group.baseUrl === rule.baseUrl &&
  group.protocol === rule.protocol

// Keep the optional S3 setup independent. Activating a relay never erases the
// user's bucket or transfers storage credentials into the model settings.
export function createReferenceUploads(db, library, models, { storageRequest, relayRequest = fetch } = {}) {
  const store = createObjectStorage(db, library, storageRequest)
  const stored = db.prepare("SELECT value FROM settings WHERE id=?").get(key)
  let config = stored
    ? JSON.parse(stored.value)
    : { source: store.view().configured ? "s3" : "follow", relay: null }
  let active = new AbortController()
  function view() {
    return { ...store.view(), ...config, modelsVersion: models.version, uploadGroups: models.uploadGroups() }
  }
  function checkVersion(version, modelsVersion) {
    if (modelsVersion != null && (!models.isCurrent(modelsVersion) || version !== store.view().version)) changed()
    store.checkVersion(version)
  }
  function save(next) {
    db.prepare("INSERT INTO settings VALUES(?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value").run(
      key,
      JSON.stringify(next),
    )
    config = next
    active.abort()
    active = new AbortController()
  }
  function target(groupId, modelsVersion, rule, modelUpload = false) {
    const group = models.uploadTarget(groupId, modelsVersion, rule?.auth === "none")
    if (rule ? !currentGroup(group, rule) : !modelUpload && group.protocol !== "ahabird") changed()
    const options = rule ? relayOptions(rule) : { format: "ahabird" }
    return { ...group, ...options }
  }
  function readRule(body) {
    checkVersion(body.version, body.modelsVersion)
    models.checkVersion(body.modelsVersion)
    validate(["follow", "relay"].includes(body.source), "请选择上传通道。")
    if (body.source === "follow") return null
    const options = relayOptions(body)
    const group = models.uploadTarget(body.groupId, body.modelsVersion, options.auth === "none")
    const { channelId, groupId, baseUrl, protocol } = group
    models.checkUploadFields([options.path, options.field, options.urlPath])
    return { channelId, groupId, baseUrl, protocol, ...options }
  }
  function describe(kind, connection, files) {
    if (!files.length || ["music", "audio"].includes(kind)) return null
    const refs = connection.callMethod?.references ?? "channel"
    if (refs === "inline" || refs === "file") return null
    const ahabird = refs === "ahabird" || (["channel", "url"].includes(refs) && connection.protocol === "ahabird")
    const requiresLink = refs === "url"
    if (config.source === "s3") {
      const s3 = store.describe(kind, ahabird || requiresLink ? "ahabird" : "openai", files)
      if (s3) return s3
    }
    const generator = kind === "image" || kind === "video"
    const rule = config.source === "relay" && config.relay.strategy !== "manual" ? config.relay : null
    // In follow mode only use an endpoint the selected protocol actually
    // supports. Preserve inline images/audio and standard multipart models.
    if (generator && !ahabird && !requiresLink && rule?.strategy !== "json") return null
    if (!rule && !ahabird) {
      validate(!requiresLink, "此调用方式要求素材外链，请先启用自动中转站上传或对象存储。")
      return null
    }
    const selected = files.filter((file) => generator || file.type === "video" || (rule && file.type === "image"))
    if (!selected.length) return null
    const group = target(rule?.groupId ?? connection.groupId, connection.version, rule, ahabird)
    for (const f of selected) checkRelayFile(group, f)
    return {
      version: store.view().version,
      modelsVersion: connection.version,
      source: rule ? "relay" : "follow",
      groupId: group.groupId,
      groupName: group.groupName,
      channelName: group.channelName,
      endpoint:
        group.format === "multipart"
          ? new URL(group.baseUrl).origin + group.path
          : group.baseUrl + "/media/uploads",
      format: group.format,
      assetIds: selected.map((f) => f.id),
      files: selected.map((f) => f.originalName),
    }
  }
  async function transfer(group, source, signal, version, modelsVersion, verify) {
    const combined = AbortSignal.any([signal, active.signal, group.signal, AbortSignal.timeout(300000)])
    try {
      checkVersion(version, modelsVersion)
      checkRelayFile(group, { mimeType: source.type, size: source.size })
      const result = await uploadRelay(relayRequest, group, source, combined)
      checkVersion(version, modelsVersion)
      if (verify)
        await checkedRead(relayRequest, result.url, AbortSignal.any([combined, AbortSignal.timeout(30000)]), source)
      combined.throwIfAborted()
      return result
    } catch (error) {
      checkVersion(version, modelsVersion)
      if (error.name === "StudioError") throw error
      problem(
        combined.aborted ? "中转站上传已取消或超时。" : "中转站上传未完成，请检查网络和上传协议。",
        422,
        "RELAY_UPLOAD_FAILED",
      )
    }
  }
  async function link(file, plan, signal) {
    checkVersion(plan.version, plan.modelsVersion)
    if (!plan.source) return store.link(file, plan.version, signal)
    const rule = plan.source === "relay" ? config.relay : null
    const group = target(plan.groupId, plan.modelsVersion, rule, plan.source === "follow")
    const blob = await openAsBlob(file.path, { type: file.mimeType })
    return transfer(group, blob, signal, plan.version, plan.modelsVersion, !!rule)
  }
  async function manual(body, res, test) {
    checkVersion(body.version, body.modelsVersion)
    const rule = test ? readRule(body) : config.source === "relay" ? config.relay : null
    const group = target(rule?.groupId ?? body.groupId, body.modelsVersion, rule)
    const controller = new AbortController()
    const cancel = () => controller.abort()
    res.once("close", cancel)
    try {
      const file = test ? null : library.file(body.assetId)
      const source = file ? await openAsBlob(file.path, { type: file.mimeType }) : testImage
      const result = await transfer(group, source, controller.signal, body.version, body.modelsVersion, true)
      return test ? { ok: true, hostname: new URL(result.url).host, expiresAt: result.expiresAt } : result
    } finally {
      res.off("close", cancel)
    }
  }
  function handle(context) {
    const { method, path, body, res } = context
    if (path === "/api/object-storage") {
      if (method === "GET") return view()
      if (method === "PUT" || method === "DELETE") {
        return transaction(db, () => {
          store.handle(context)
          save({
            ...config,
            source: method === "PUT" ? "s3" : config.source === "s3" ? "follow" : config.source,
          })
          return view()
        })
      }
    }
    if (method === "PUT" && path === "/api/object-storage/channel") {
      const relay = readRule(body)
      save({ source: body.source, relay })
      store.invalidate()
      return view()
    }
    if (method === "POST" && path === "/api/object-storage/channel-test") return manual(body, res, true)
    if (method === "POST" && path === "/api/object-storage/link" && config.source !== "s3")
      return manual(body, res, false)
    return store.handle(context)
  }
  return { handle, describe, link, checkVersion }
}
