// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { buildSync } from "esbuild"
import { buildProtocol, thirdPartyNotices, vendorPaths } from "./runtime-notices.mjs"
import { zipSync, unzipSync } from "fflate"
import { createHash } from "node:crypto"
import { lstatSync, readFileSync, readdirSync, mkdirSync, writeFileSync, renameSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { dirname, join } from "node:path"
import assert from "node:assert/strict"
import { checkReleaseFile } from "./verify-release.mjs"
import { buildSource, exampleFiles, sourcePath } from "./package-source.mjs"
const root = fileURLToPath(new URL("../../", import.meta.url))
const output = join(root, "output")
const label = "AhaBird-Studio"
const manifest = new Map()
// Trace the real launchers. Development helpers and tests cannot pull extra
// service code into the portable package just by living under server/src.
const launchers = ["start", "studio", "backup", "skills"].map((name) => "server/scripts/" + name + ".mjs")
const graph = buildSync({
  absWorkingDir: root,
  entryPoints: [...launchers, "server/src/local/methods/worker.js"],
  platform: "node",
  format: "esm",
  bundle: true,
  packages: "external",
  write: false,
  outdir: "out",
  treeShaking: false,
  metafile: true,
})
const runtime = new Set(Object.keys(graph.metafile.inputs))
const accepted = [
  "LICENSE",
  "NOTICE",
  "server/src",
  ...launchers,
  "server/package.json",
  "server/package-lock.json",
  ...vendorPaths,
  "web/dist",
  "启动灵光鸟.command",
  "start-studio.cmd",
  "使用说明.md",
  ...exampleFiles,
  "docs/local-providers.md",
  "docs/call-methods.md",
  "docs/screenshots/channels.jpg",
  "docs/screenshots/preferences.jpg",
  "docs/screenshots/call-methods.jpg",
  "docs/licenses/infinite-canvas-MIT.txt",
  "docs/inspiration.md",
  "docs/agents-and-cli.md",
  "docs/distribution.md",
  "docs/docker.md",
  "web/director-desk/LICENSE",
]
const blocked =
  /(?:^|\/)(?:\.git|\.env.*|\.local|\.verify|\.npmrc|logs?|backups?|output|admin-web|deploy|auth|teams|membership|payment|billing|referrals)(?:\/|$)|\.(?:glb|mp3|sqlite\d*(?:-\w+)?|db|key|pem|pfx|log|bak|DS_Store)$/iu
function collect(path) {
  if (path === sourcePath) return // Only add the verified archive, never an arbitrary zip.
  assert.ok(
    !/^web\/dist\/(?:official-inspiration(?:\/|$)|official-inspiration-source\.json|inspiration-cache\/)/.test(
      path,
    ),
    "完整灵感素材请单独发布，不要放在 web/public 内。",
  )
  assert.ok(!blocked.test(path), "Excluded resource " + path)
  const file = join(root, path)
  const info = lstatSync(file)
  if (info.isDirectory()) {
    for (const name of readdirSync(file).sort()) collect(path + "/" + name)
    return
  }
  assert.ok(info.isFile() && !info.isSymbolicLink(), "Non-file " + path)
  // Dependency manuals contain example home directories. Ship executable
  // files and licenses without development declarations or source maps.
  if (
    path.startsWith("server/node_modules/") &&
    /(?:\/(?:README(?:\.template)?|CHANGELOG|HISTORY)\.md|\.d\.[cm]?ts|\.map)$/iu.test(path)
  )
    return
  if (path.endsWith("/.gitkeep") || path === "server/src/shared/text-protocol.d.ts") return
  if (path.startsWith("server/src/") && !runtime.has(path)) {
    if (path.endsWith(".js")) return
    assert.ok(
      path === "server/src/shared/qwen-tts-voice-ids-3.1.json" ||
        /^server\/src\/modules\/(?:agents\/skill|structured-generation\/(?:narrative-runtime-skill|professional-skill))-packages\/.+\.(?:md|json)$/u.test(
          path,
        ),
      "Unexpected runtime resource " + path,
    )
  }
  const data = readFileSync(file)
  manifest.set(label + "/" + path, data)
}
accepted.forEach(collect)

const { protocol, protocolSource, notice } = buildProtocol()
manifest.set(label + "/" + protocol, Buffer.from(protocolSource))
manifest.set(label + "/server/MCP-THIRD-PARTY.md", Buffer.from(notice))
assert.ok(
  manifest.get(label + "/web/dist/legal/THIRD-PARTY.txt")?.equals(Buffer.from(thirdPartyNotices(notice))),
  "第三方声明已变更，请重新构建。",
)

for (const required of [
  ...runtime,
  "LICENSE",
  "NOTICE",
  "web/dist/legal/LICENSE.txt",
  "web/dist/legal/NOTICE.txt",
  "server/node_modules/aws4fetch/LICENSE",
  "server/node_modules/@jitl/quickjs-wasmfile-release-sync/dist/emscripten-module.wasm",
  "server/src/local/methods/worker.js",
  "server/src/local/object-storage.js",
  "web/dist/index.html",
  "web/dist/director-desk/index.html",
  "web/dist/THIRD-PARTY.md",
  "web/dist/director-desk/THIRD-PARTY.md",
]) {
  assert.ok(manifest.has(label + "/" + required), "Missing " + required)
}
// Rebuild independently and compare before accepting a nested archive.
const source = buildSource()
assert.ok(readFileSync(join(root, sourcePath)).equals(source.bytes), "源码已变更，请重新运行 npm run build")
assert.equal(
  manifest
    .get(label + "/" + sourcePath + ".sha256")
    ?.toString()
    .split(" ")[0],
  source.sha256,
)
for (const file of ["LICENSE", "NOTICE"]) {
  assert.ok(manifest.get(label + "/web/dist/legal/" + file + ".txt").equals(manifest.get(label + "/" + file)))
}

// The portable archive already contains the verified build. Keep the same
// runtime stage as the source image, but don't ship an npm build toolchain.
const directoryOnly = process.argv.includes("--directory")
if (!directoryOnly) {
  collect("docker/serve.mjs")
  const inputs = [...manifest.keys()].map((name) => "!" + name.slice(label.length + 1))
  inputs.push("!" + sourcePath)
  manifest.set(label + "/.dockerignore", Buffer.from(["**", ...inputs, ""].join("\n")))
  const dockerfile = readFileSync(join(root, "Dockerfile"), "utf8")
  const runtimeStart = dockerfile.search(/^FROM \S+ AS runtime\s*$/m)
  assert.ok(runtimeStart >= 0, "Missing Docker runtime stage")
  const packaged = "FROM scratch AS build\nCOPY . /build/output/" + label + "/\n\n" + dockerfile.slice(runtimeStart)
  manifest.set(label + "/Dockerfile", Buffer.from(packaged))
  for (const file of ["compose.yaml", "启动Docker.command", "start-docker.cmd"]) collect(file)
}

// Verify the final bytes, including the generated protocol bundle.
for (const [file, content] of manifest) {
  checkReleaseFile(file.slice(label.length + 1), content, { portable: true })
}
manifest.set(label + "/" + sourcePath, source.bytes)
// Docker consumes the same checked files without archiving the source tree.
if (directoryOnly) {
  mkdirSync(output, { recursive: true })
  mkdirSync(join(output, label))
  for (const [name, data] of manifest) {
    const path = join(output, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, data, { flag: "wx", mode: executable(name) ? 0o755 : 0o644 })
  }
  console.log("已准备 " + manifest.size + " 个运行文件。")
} else {
  archive()
}

function executable(path) {
  return path.endsWith(".command") || path.endsWith("/studio.mjs")
}

function archive() {
  const files = Object.fromEntries(
    [...manifest].map(([path, data]) => [
      path,
      [
        data,
        {
          os: 3,
          mtime: new Date(1980, 0, 1),
          attrs: ((executable(path) ? 0o100755 : 0o100644) << 16) >>> 0,
          level: /\.(webp|jpg|mp4|png|woff2)$/i.test(path) ? 0 : 6,
        },
      ],
    ]),
  )
  const data = zipSync(files)
  const unpacked = unzipSync(data)
  assert.equal(Object.keys(unpacked).length, manifest.size)
  for (const [name, content] of manifest) assert.equal(Buffer.compare(content, unpacked[name]), 0)
  mkdirSync(output, { recursive: true })
  const target = join(output, label + ".zip")
  writeFileSync(target + ".tmp", data, { mode: 0o600 })
  renameSync(target + ".tmp", target)
  writeFileSync(target + ".sha256", createHash("sha256").update(data).digest("hex") + "  " + label + ".zip\n")
  console.log(
    `已打包并逐文件核对 ${manifest.size} 个文件，共 ${(data.length / 1024 / 1024).toFixed(1)} MiB。\n${target}`,
  )
}
