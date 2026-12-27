// SPDX-License-Identifier: AGPL-3.0-only
// Section 7 additional terms are in the project NOTICE.
import assert from "node:assert/strict"
import { createHash, randomUUID } from "node:crypto"
import { mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { unzipSync, zipSync } from "fflate"
import { buildProtocol, thirdPartyNotices } from "./runtime-notices.mjs"
import { checkReleaseFile, verifyRelease } from "./verify-release.mjs"

const root = fileURLToPath(new URL("../../", import.meta.url))
const label = "AhaBird-Studio-source"
export const sourcePath = "web/dist/legal/" + label + ".zip"
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex")

// No filesystem traversal on the request path. Only reviewed release inputs
// from these project directories may enter the downloadable build artifact.
export const exampleFiles = Object.freeze([
  "docs/examples/call-methods/video-demo.json",
  "docs/examples/tingchao/01-chapter.md",
  "docs/examples/tingchao/02-script.md",
  "docs/examples/tingchao/03-subjects.md",
  "docs/examples/tingchao/04-shots.md",
])
const required = [
  ...exampleFiles,
  "docs/qq-group.png",
  "docs/screenshots/canvas-dark.webp",
  "docs/screenshots/canvas-light.webp",
  "docs/screenshots/comic.webp",
  "docs/screenshots/battle.webp",
  "docs/screenshots/commerce-images.webp",
  "docs/screenshots/commerce-remix.webp",
  "docs/screenshots/commerce-video.webp",
  "docs/screenshots/fantasy.webp",
  "docs/screenshots/xiyou-canvas.webp",
  "docs/screenshots/xiyou-subjects.webp",
  "docs/screenshots/home.webp",
  "docs/screenshots/inspiration.webp",
  "docs/screenshots/novel.webp",
  "docs/screenshots/skills.webp",
  "LICENSE",
  "NOTICE",
  "CONTRIBUTING.md",
  "README.md",
  "AGENTS.md",
  "使用说明.md",
  ".gitattributes",
  ".gitignore",
  ".dockerignore",
  "Dockerfile",
  "compose.yaml",
  "docker/serve.mjs",
  "启动Docker.command",
  "启动灵光鸟.command",
  "start-docker.cmd",
  "start-studio.cmd",
  "package.json",
  "server/package.json",
  "server/package-lock.json",
  "web/package.json",
  "web/package-lock.json",
  "web/index.html",
  "web/tsconfig.app.json",
  "web/vite.config.ts",
  "web/director-desk/LICENSE",
  "web/director-desk/README.md",
  "web/director-desk/index.html",
  "web/director-desk/tsconfig.json",
  "web/director-desk/tsconfig.node.json",
  "web/director-desk/vite.config.ts",
  "web/director-desk/vitest.config.ts",
  "server/scripts/start.mjs",
  "server/scripts/package-source.mjs",
  "server/scripts/package-local.mjs",
  "server/scripts/verify-release.mjs",
  "docs/agents-and-cli.md",
  "docs/distribution.md",
  "docs/docker.md",
  "docs/inspiration.md",
  "docs/local-providers.md",
  "docs/call-methods.md",
  "docs/screenshots/channels.jpg",
  "docs/screenshots/preferences.jpg",
  "docs/screenshots/call-methods.jpg",
  "docs/licenses/infinite-canvas-MIT.txt",
  "docs/migration.md",
  "packages/frontend-core/src/agent-skill-metadata.json",
  "server/src/shared/qwen-tts-voice-ids-3.1.json",
  "server/src/shared/text-protocol.d.ts",
  "web/src/features/creation/inspiration-examples.json",
  "web/src/features/speech/qwen-dialect-presets-3.1.json",
  "web/src/features/speech/qwen-voice-catalog-3.1.json",
  "web/src/main.tsx",
  "web/director-desk/src/main.tsx",
]
export function sourceInput(path) {
  if (required.includes(path)) return true
  if (path.includes("\\") || path.includes("//")) return false
  if (path.split("/").some((part) => part.startsWith(".") && part !== ".gitkeep")) return false
  return [
    /^packages\/(?:frontend-core|generation-schema|model-catalog)\/(?:package\.json|src\/.+\.tsx?)$/,
    /^server\/scripts\/[\w-]+\.mjs$/,
    /^server\/(?:src|test)\/.+\.js$/,
    /^server\/test\/fixtures\/(?:narrative-runtime-package-baseline|professional-skill-package-baseline|studio-shot-profiles)\.json$/,
    /^server\/src\/modules\/(?:agents|structured-generation)\/[\w-]*skill-packages\/(?:registry|[\w-]+\/references\/(?:combat|variants))\.json$/,
    /^server\/src\/modules\/(?:agents|structured-generation)\/[\w-]*skill-packages\/.+\.md$/,
    /^web\/(?:director-desk\/)?src\/.+\.(?:tsx?|css)$/,
    /^web\/public\/(?:brand|expression-presets|fonts|home|images|style-presets)\/.+\.(?:webp|jpg|png|svg|woff2|mp4|txt|md|gitkeep)$/,
  ].some((pattern) => pattern.test(path))
}

export function buildSource(folder = root) {
  const candidates = verifyRelease(folder)
  const paths = candidates.filter(sourceInput)
  // A newly introduced data format within a source directory needs review:
  // neither publish unrecognized files nor silently omit a build input.
  for (const path of candidates) {
    if (/^(?:web|packages|server|docker)\//.test(path) && !sourceInput(path))
      throw new Error("请核对未登记的源码文件 " + path)
  }
  const files = Object.create(null)
  for (const path of required) assert.ok(paths.includes(path), "源码缺少 " + path)
  for (const path of paths) {
    const bytes = readFileSync(join(folder, path))
    checkReleaseFile(path, bytes)
    const mode = path.endsWith(".command") || path === "server/scripts/studio.mjs" ? 0o100755 : 0o100644
    files[label + "/" + path] = [
      bytes,
      {
        os: 3,
        attrs: (mode << 16) >>> 0,
        mtime: new Date(1980, 0, 1),
        level: /\.(?:webp|jpg|png|mp4|woff2)$/i.test(path) ? 0 : 6,
      },
    ]
  }
  const bytes = Buffer.from(zipSync(files))
  const readback = unzipSync(bytes)
  assert.equal(Object.keys(readback).length, paths.length)
  for (const [name, [data]] of Object.entries(files)) assert.equal(Buffer.compare(data, readback[name]), 0, name)
  return { bytes, count: paths.length, sha256: digest(bytes) }
}

function publish(file, content) {
  const path = join(root, file)
  mkdirSync(dirname(path), { recursive: true })
  const tmp = path + "." + randomUUID() + ".tmp"
  try {
    writeFileSync(tmp, content, { flag: "wx", mode: 0o600 })
    renameSync(tmp, path)
  } finally {
    rmSync(tmp, { force: true })
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const notices = Buffer.from(thirdPartyNotices(buildProtocol().notice))
  checkReleaseFile("web/dist/legal/THIRD-PARTY.txt", notices, { portable: true })
  const { bytes, count, sha256 } = buildSource()
  publish("web/dist/legal/THIRD-PARTY.txt", notices)
  const name = label + ".zip"
  const checksum = sha256 + "  " + name + "\n"
  for (const directory of ["output", "web/dist/legal"]) {
    publish(directory + "/" + name, bytes)
    publish(directory + "/" + name + ".sha256", checksum)
  }
  for (const file of ["LICENSE", "NOTICE"])
    publish("web/dist/legal/" + file + ".txt", readFileSync(join(root, file)))
  console.log("已核对并生成 " + count + " 个源码文件，SHA-256 " + sha256)
}
