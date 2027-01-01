// Local only. Report the file and category, never the matching text or secret.
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../../", import.meta.url))
const privateFile =
  /(?:^|\/)(?:\.env(?:\..*)?|\.npmrc|\.envrc|\.dev\.vars.*|\.wrangler|\.studio-(?:agent\.json|process)(?:\..*)?|\.ahabird-studio|ahabird-settings.*\.json|\.local|studio-data|backups?|inspiration-cache|official-inspiration(?:-source\.json)?|R2-灵感库|\.verify|output|node_modules|\.git|\.ssh|\.aws|id_(?:rsa|dsa|ed25519|ecdsa))($|\/)|\.(?:sqlite\d*(?:-\w+)?|db(?:-\w+)?|pem|key|p8|p12|jks|pfx|keystore|bak|dump|har|log|tgz|gz|zip|glb|mp3)$/iu
const privateMedia = /(?:^|\/)media\//iu
const testFile = /(?:^server\/test\/|\.test\.[cm]?[jt]sx?$)/u
const knownBinary = /\.(?:woff2?|png|webp|jpe?g|mp4|webm|ico|gif)$/iu
const personalEmail =
  /[\p{L}\d_.%+-]+@(?:gmail|hotmail|outlook|qq|foxmail|icloud|sina|163|126|yahoo|protonmail)\.(?:com|cn|net)\b/iu
const personalContact =
  /(?:微\s*信(?:号|联系)?|联[系絡](?:人|方式|作者)?|[V微][X信]|wechat(?:\s*id)?|QQ号?)\s*[:：=]\s*[@a-z0-9][a-z0-9_@.+-]{4,}|\bwxid_[a-z0-9]{6,}/iu
const qqNumber = /QQ\s*(?:号|(?:交流)?群号?)?[\s*_\x60:=]+[1-9]\d{4,11}(?!\d)/iu
const rules = [
  [
    "个人目录",
    /(?:\/Users\/[^/\s"'<>]+\/|(?:^|[\s"'=])\/home\/(?!hero\/|inspiration\/)[^/\s"']+\/|\/(?:private\/)?var\/folders\/|\/opt\/homebrew\/Cellar\/|(?<![\w.+-])[a-z]:[\\/](?![\\/])[^\\/\s]+[\\/])/iu,
  ],
  ["个人联系方式", personalContact],
  ["联系号码", /(?<![a-z0-9_.])(?:\+?86[ -]?)?1[3-9]\d{9}(?![a-z0-9_.])/iu],
  ["本机邮箱", /@[^\s@/<>"]+\.(?:local|lan|localdomain)\b/iu],
  [
    "内部版本记录",
    /(?:source commit|源码快照|基准提交|迁移起点|baselineCommit|baseCommit)[^\n]{0,20}\b[a-f0-9]{7,40}\b/iu,
  ],
  ["私钥", /-{5}BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-{5}/u],
  [
    "服务密钥",
    /(?:\b(?:sk-(?:proj-|ant-|live-)?|gh[opusr]_|github_pat_|xox[bpars]-)[a-zA-Z0-9_-]{20,}|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\bAIza[0-9A-Za-z_-]{35}\b|\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{12,})/u,
  ],
  [
    "授权信息",
    /(?:\bBearer\s+[a-z0-9._~+/-]{24,}|(?:api[_-]?key|access[_-]?key(?:id)?|secret(?:accesskey)?|access[_-]?token|password|auth[_-]?token)["']?\s*[:=]\s*["'][a-z0-9_+/=-]{24,}["'])/iu,
  ],
  [
    "连接凭据",
    /(?:\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/|https?:\/\/[^/\s"']+:[^/\s"'@]{8,}@|[?&](?:X-Amz-Signature|access_token|sealed_token|api[_-]?key)=[a-z0-9_-]{16,})/iu,
  ],
]
const hardcodedLoopback = /(?:127\.0\.0\.1|localhost):(?!(?:17826|17827)\b)\d{2,5}\b/u
const publicCopy =
  /(?:系统报价确认|进入报价|真实报价卡|积分不足|充值中心|会员专享|邀请奖励|每日签到|\.(?:credits?|unlock|app-account|saas|member-checkin|app-header-referral)-)/u
const internalReference = /(?:漫剧|小说)指令[\\/]|docs[\\/](?:audits|agent-skills)[\\/]/u
const fixedCredits = /\d\s*(?:credits?\b|积分)/iu
const hostedMediaRoute = /\/api\/(?:uploads\/|inspiration\/storage\/entries\/)/u

// Keep private service names out of the checker itself. Check literal hosts
// in model integrations and provider fields in source and test fixtures.
const modelSources = [
  /^server\/src\/(?:local\/(?:methods\/|channel-|official-channel|provider|models|relay-upload|reference-uploads)|shared\/text-protocol)/u,
  /^server\/test\/studio-(?:channels|methods|preferences|relay|video-remake)/u,
  /^web\/src\/(?:studio\/config\/|features\/(?:providers|model-scenes|generation-composer)\/)/u,
  /^packages\/(?:model-catalog|generation-schema)\/src\//u,
]
const sampleHost = /(?:^|\.)(?:example\.(?:com|org|net)|example|invalid|test)$/iu
const sampleProvider = /^(?:ahabird|private|example[- ][a-z0-9-]+)$/iu
const providerLiteral = /\b\w*provider(?:Id|Label)["']?\s*:\s*["']([^"'\n]+)["']|\b(?:image|video|audio|music|text|chat|prompt|upload)::([\w.-]+)::/giu
function checkModelLiterals(path, text) {
  if (modelSources.some((pattern) => pattern.test(path))) {
    for (const [, host] of text.matchAll(/https?:\/\/(?:[^\s/"'@]+@)?([\w.-]+|\[::1\])/giu)) {
      if (["api.ahabird.com", "localhost", "127.0.0.1", "[::1]", "www.w3.org"].includes(host) || sampleHost.test(host)) continue
      throw new Error("模型代码中包含固定的第三方地址，请核对 " + path)
    }
  }
  if (!/^(?:server\/(?:src|test)|web\/src|packages)\/.+\.[cm]?[jt]sx?$/u.test(path)) return
  for (const [, field, route] of text.matchAll(providerLiteral)) {
    if (!sampleProvider.test(field ?? route)) throw new Error("请使用通用的渠道标识或示例名称 " + path)
  }
}

const normalizeForScan = (source) => source.normalize("NFKC").replace(/[\u200B-\u200D\uFEFF]/gu, "")

// Approve only the three reviewed lines in the root README. Recheck the
// contact details before updating this digest. Keep all other scans intact.
const publicContactsSha256 = "0621bd1bf3ddcb28a9454c8c7f092ae26c7468b0d9228284286a7ef085165c01"
function withoutPublicContacts(source) {
  return source.replaceAll("\r\n", "\n").replace(/^## 联系方式\n\n(?:- [^\n]+\n){3}/mu, (block) =>
    createHash("sha256").update(block).digest("hex") === publicContactsSha256 ? "\n" : block,
  )
}

// In a minified bundle a local binding can look like the contact prefix.
// Only mask the identifier of a parsed method-call declaration. Recheck the
// entire file, including its arguments, comments and string literals.
function onlyMinifiedBindings(source) {
  const ts = createRequire(new URL("../../web/package.json", import.meta.url))("typescript")
  const file = ts.createSourceFile("bundle.js", source, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS)
  if (file.parseDiagnostics.length) return false
  const bindings = new Set()
  function visit(node) {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      /^vx$/iu.test(node.name.text) &&
      node.initializer &&
      ts.isCallExpression(node.initializer) &&
      ts.isPropertyAccessExpression(node.initializer.expression)
    ) {
      bindings.add(node.name.getStart(file))
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  const checked = source.replace(/\bvx\b/giu, (name, offset) => (bindings.has(offset) ? "  " : name))
  return bindings.size > 0 && !personalContact.test(normalizeForScan(checked))
}

export function checkReleaseFile(path, data, { portable = false } = {}) {
  if (/^(?:\/|[a-z]:)|(?:^|\/)\.\.?(?:\/|$)|[\\\x00-\x1f]/iu.test(path)) throw new Error("发布清单包含无效路径")
  const vendor = portable && path.startsWith("server/node_modules/")
  const localPath = vendor
    ? path.slice("server/node_modules/".length)
    : portable && path.startsWith("web/dist/")
      ? path.slice("web/dist/".length)
      : path
  if (
    privateFile.test(localPath) ||
    (!portable && /(?:^|\/)dist\//u.test(path)) ||
    (privateMedia.test(path) && !path.startsWith("web/src/features/media/"))
  ) {
    throw new Error("发布清单包含本机文件 " + path)
  }
  if (vendor && path === "server/node_modules/@jitl/quickjs-wasmfile-release-sync/dist/emscripten-module.wasm")
    return
  if (knownBinary.test(path)) return
  const source = data.toString("utf8")
  const text = normalizeForScan(source)
  if (text.includes("\0")) throw new Error("未识别的二进制文件 " + path)
  checkModelLiterals(path, text)
  for (const [category, pattern] of rules) {
    if (!pattern.test(text)) continue
    if (
      pattern === personalContact &&
      portable &&
      /^web\/dist\/(?:director-desk\/)?assets\/[^/]+\.js$/u.test(path) &&
      onlyMinifiedBindings(source)
    )
      continue
    throw new Error(category + "，请核对 " + path)
  }
  if (
    /\/skill-packages\/.+\.md$/u.test(path) &&
    /未经(?:授权|许可)[^\n]{0,18}(?:禁止|严禁|不得)[^\n]{0,42}(?:分发|转售|转载)|仅限个人非商业使用/u.test(text)
  )
    throw new Error("Skill 包含再分发限制，请核实授权 " + path)
  // Dependency attribution can include the authors' public contact details.
  // All credential and local-path checks above still apply to these files.
  const attribution =
    (portable && path === "web/dist/legal/THIRD-PARTY.txt") ||
    (vendor && /\/(?:package\.json|LICENSE(?:\.\w+)?|COPYING|NOTICE)$/iu.test(path)) ||
    (portable && /^web\/dist\/(?:director-desk\/)?THIRD-PARTY\.md$/u.test(path))
  const contactText = !portable && path === "README.md" ? normalizeForScan(withoutPublicContacts(source)) : text
  if (!attribution && personalEmail.test(contactText)) throw new Error("个人邮箱，请核对 " + path)
  if (qqNumber.test(contactText)) throw new Error("个人联系方式，请核对 " + path)
  const product = !vendor && !testFile.test(path) && /^(?:server\/src|packages|web)\//u.test(path)
  if (product && hardcodedLoopback.test(text)) throw new Error("固定本机服务地址，请核对 " + path)
  if (product && publicCopy.test(text)) throw new Error("不适用于个人版的文案或样式 " + path)
  if (product && internalReference.test(text)) throw new Error("内部资料路径，请核对 " + path)
  if (path.startsWith("server/src/modules/") && fixedCredits.test(text))
    throw new Error("固定积分标价，请核对 " + path)
  if (product && hostedMediaRoute.test(text)) throw new Error("在线版媒体路径，请核对 " + path)
}

// An extracted source archive can also be verified without Git.
function fromDirectory(folder, parent = "") {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = parent + entry.name
    if (
      /^(?:\.git|\.verify|\.local|\.playwright-cli|output|design-qa\.md|web\/(?:dist|public\/(?:director-desk|audio)))$/u.test(
        path,
      ) ||
      /^(?:node_modules|\.vite|\.cache|coverage|\.DS_Store)$/u.test(entry.name) ||
      path.endsWith(".tsbuildinfo") ||
      /^web\/director-desk\/public\/models\/[^/]+\.glb$/u.test(path)
    )
      return []
    return entry.isDirectory() ? fromDirectory(join(folder, entry.name), path + "/") : [path]
  })
}

function gitPaths(folder, args) {
  return execFileSync("git", [...args, "-z"], { cwd: folder, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 })
    .split("\0")
    .filter(Boolean)
}

export function verifyRelease(folder = root) {
  const git = existsSync(join(folder, ".git"))
  const paths = git
    ? gitPaths(folder, ["ls-files", "--cached", "--others", "--exclude-standard"])
    : fromDirectory(folder)
  if (!paths.includes("package.json") || !paths.includes("server/scripts/start.mjs"))
    throw new Error("源码清单不完整")
  const realRoot = realpathSync(folder)
  for (const path of paths) {
    const file = join(folder, path)
    if (!lstatSync(file).isFile() || realpathSync(file) !== join(realRoot, path))
      throw new Error("请检查文件类型 " + path)
    checkReleaseFile(path, readFileSync(file))
  }
  // A cleaned working copy may still have an older staged blob awaiting commit.
  if (git)
    for (const path of gitPaths(folder, [
      "diff",
      "--no-ext-diff",
      "--no-textconv",
      "--name-only",
      "--diff-filter=M",
    ])) {
      const contents = execFileSync("git", ["cat-file", "blob", ":" + path], {
        cwd: folder,
        maxBuffer: 32 * 1024 * 1024,
      })
      checkReleaseFile(path, contents)
    }
  return paths.sort()
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log("已核对 " + verifyRelease().length + " 个源码文件。请另行确认 Git 署名和资源授权。")
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
