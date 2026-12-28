import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import test from "node:test"
import { sourceInput } from "../scripts/package-source.mjs"
import { checkReleaseFile } from "../scripts/verify-release.mjs"

const read = (path) => readFileSync(new URL("../../" + path, import.meta.url), "utf8")

test("the project ships an unmodified AGPLv3 text with separately identified section 7 terms", () => {
  const text = read("LICENSE").replaceAll("\r\n", "\n")
  assert.equal(
    createHash("sha256").update(text).digest("hex"),
    "8486a10c4393cee1c25392769ddd3b2d6c242d6ec7928e1414efff7dfb2f07ef",
  )
  const notice = read("NOTICE")
  for (const value of [
    "AhaBird Studio · 灵光鸟",
    "https://ahabird.com/",
    "AGPL-3.0-only",
    "7(b)",
    "7(c)",
    "7(e)",
  ]) {
    assert.ok(notice.includes(value))
  }
  for (const dir of [
    "",
    "server/",
    "web/",
    "packages/frontend-core/",
    "packages/generation-schema/",
    "packages/model-catalog/",
  ]) {
    assert.equal(JSON.parse(read(dir + "package.json")).license, "AGPL-3.0-only")
  }
  assert.match(read("web/director-desk/LICENSE"), /^MIT License/u)
  assert.match(read("web/public/fonts/ahabird-brand/OFL.txt"), /SIL Open Font License/iu)
})

test("source release selects build inputs without exporting personal files", () => {
  for (const path of [
    "LICENSE",
    "NOTICE",
    "Dockerfile",
    ".dockerignore",
    "compose.yaml",
    "web/src/main.tsx",
    "server/src/local/http.js",
    "server/scripts/package-local.mjs",
    "web/director-desk/LICENSE",
  ]) {
    assert.equal(sourceInput(path), true, path)
  }
  for (const path of [
    ".env",
    ".git/config",
    "data/notes.md",
    "docs/private.md",
    "docs/examples/tingchao/private.md",
    "docs/screenshots/private.webp",
    "server/src/local/credentials.json",
    "web/src/session.json",
    "server/test/temp/notes.json",
    "server/src/../secret.js",
    "output/archive.zip",
    "web/dist/assets/app.js",
    "web/public/audio/voice.mp3",
    "server/src/.private/example.json",
    "workspace/project.json",
    "server/src/personal/media/sample.webp",
    ".local/audio/sample.mp3",
    "web/node_modules/package/index.js",
  ]) {
    assert.equal(sourceInput(path), false, path)
  }
  const example = "server/src/modules/agents/skill-packages/sample/SKILL.md"
  assert.throws(() => checkReleaseFile(example, Buffer.from("未经许可，禁止转载与分发。")), /再分发限制/u)
  checkReleaseFile(example, Buffer.from("MIT License"))
})

test("README images in docs are explicitly included in the source archive and Docker build", () => {
  const paths = new Set(read("README.md").match(/docs\/[\w/-]+\.(?:webp|jpg|png)/gu))
  const rules = new Set(read(".dockerignore").split(/\r?\n/u))
  assert.ok(paths.size > 0)
  for (const path of paths) {
    assert.ok(sourceInput(path), path)
    assert.ok(rules.has("!" + path), path)
    assert.ok(readFileSync(new URL("../../" + path, import.meta.url)).length > 0, path)
  }
})

test("the published README leads to official release assets and keeps local setup separate from hosted services", () => {
  const readme = read("README.md")
  const links = new Set([...readme.matchAll(/(?:href="|\()(https:\/\/[^"\s)]+)/gu)].map((match) => match[1]))
  const latest = "https://github.com/yangkf888/ahabird-studio/releases/latest"
  for (const url of [
    latest,
    latest + "/download/AhaBird-Studio.zip",
    latest + "/download/AhaBird-Studio-source.zip",
    "https://ahabird.com/studio",
    "https://ahabird.com/create",
    "https://ahabird.com/about",
    "https://api.ahabird.com/docs",
  ]) {
    assert.ok(links.has(url), url)
  }
  assert.ok(![...links].some((url) => url.startsWith("https://canvas.ahabird.com")))
  assert.match(read("web/index.html"), /name="robots" content="noindex,nofollow,noarchive"/u)
})
