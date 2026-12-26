import { createCipheriv, createDecipheriv, randomBytes, randomUUID, scrypt } from "node:crypto"
import { promisify } from "node:util"
import { problem, validate } from "./errors.js"
import { checkScripts } from "./methods/scripts.js"
import { incomingKeys, normalizeConfig, checkChannelEndpoint } from "./channel-config.js"

const derive = promisify(scrypt)
const type = "ahabird-studio-settings-v1"
const base64 = (bytes) => bytes.toString("base64")
function decode(value, length) {
  validate(typeof value === "string" && value.length < 12 * 1024 * 1024)
  const buf = Buffer.from(value, "base64")
  validate(base64(buf) === value && (!length || buf.length === length), "配置文件格式不正确。")
  return buf
}
async function deriveKey(passphrase, salt) {
  validate(
    typeof passphrase === "string" && passphrase.length >= 10 && passphrase.length <= 256,
    "导出密码请输入 10 至 256 个字符。",
  )
  return derive(passphrase, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
}
async function pack(config, keys, passphrase) {
  if (!passphrase) return { type, encrypted: false, config: structuredClone(config) }
  const payload = {
    ...config,
    channels: config.channels.map((c) => ({
      ...c,
      groups: c.groups.map((g) => ({ ...g, apiKey: keys.get(g.id) })),
    })),
  }
  const salt = randomBytes(16),
    iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", await deriveKey(passphrase, salt), iv)
  cipher.setAAD(Buffer.from(type))
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()])
  return {
    type,
    encrypted: true,
    salt: base64(salt),
    iv: base64(iv),
    tag: base64(cipher.getAuthTag()),
    data: base64(encrypted),
  }
}
async function unpack(file, passphrase) {
  validate(file?.type === type && typeof file.encrypted === "boolean", "请选择灵光鸟个人版导出的模型配置文件。")
  if (!file.encrypted) return file.config
  try {
    const key = await deriveKey(passphrase, decode(file.salt, 16))
    const cipher = createDecipheriv("aes-256-gcm", key, decode(file.iv, 12))
    cipher.setAAD(Buffer.from(type))
    cipher.setAuthTag(decode(file.tag, 16))
    return JSON.parse(Buffer.concat([cipher.update(decode(file.data)), cipher.final()]).toString("utf8"))
  } catch {
    problem("导入密码不正确或文件已损坏。")
  }
}

// The import preview contains only public field names. Decrypted credentials
// never travel back to the browser and are discarded on expiry or any save.
export function createSettingsTransfer(checkVersion) {
  let pending = null,
    timer,
    busy = false
  function clear() {
    clearTimeout(timer)
    pending = null
  }
  async function handle(body, config, keys) {
    checkVersion(body.version)
    if (busy) problem("正在处理上一份配置，请稍后再试。", 409)
    busy = true
    try {
      if (body.action === "export") {
        if (body.includeKeys) validate(body.passphrase, "请选择导出密码。")
        const result = await pack(config, keys, body.includeKeys ? body.passphrase : null)
        checkVersion(body.version)
        return result
      }
      if (body.action === "cancel") {
        if (body.token === pending?.token) clear()
        return { ok: true }
      }
      validate(body.action === "preview")
      const raw = await unpack(body.file, body.passphrase)
      checkVersion(body.version)
      validate([2, 3].includes(raw?.schemaVersion), "配置版本不兼容。")
      const next = normalizeConfig(raw)
      checkChannelEndpoint(
        config.channels.find((c) => c.id === "default"),
        next.channels.find((c) => c.id === "default"),
      )
      await checkScripts(next.callProfiles ?? [])
      checkVersion(body.version)
      const imported = body.file.encrypted ? incomingKeys(raw, next, null, new Map()) : new Map()
      clear()
      const token = randomUUID()
      pending = { token, config: next, keys: imported }
      timer = setTimeout(clear, 5 * 60_000)
      timer.unref()
      return { token, config: structuredClone(next), keyCount: imported.size }
    } finally {
      busy = false
    }
  }
  function take(token) {
    if (!pending || token !== pending.token) problem("导入预览已过期，请重新选择文件。", 409)
    return pending
  }
  return { handle, clear, take }
}
