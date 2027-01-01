import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { checkReleaseFile, verifyRelease } from "../scripts/verify-release.mjs"

test("release checks reject private content in source and compiled copies without echoing the value", () => {
  for (const value of [
    ["联系", "微信", "：", "example123"].join(""),
    ["微", "\u200b", "信号", ": ", "example123"].join(""),
    ["", "Users", "sample", "demo"].join("/"),
    ["C:", "Users", "sample", "demo"].join("\\"),
    "sk-" + "x".repeat(29),
    "AKIA" + "A".repeat(16),
    ["Bearer", "a".repeat(30)].join(" "),
    ["apiKey", "=", JSON.stringify("x".repeat(32))].join(" "),
    ["-----BEGIN ", "PRIVATE KEY-----"].join(""),
    ["postgresql", "//demo.invalid"].join(":"),
    ["1", "38", "0".repeat(8)].join(""),
    ["sample", "host.local"].join("@"),
    ["example", "gmail.com"].join("@"),
    ["Source", "commit:", "a".repeat(40)].join(" "),
    ["http://127.0.0.1", "9050"].join(":"),
  ]) {
    for (const path of ["server/src/content.md", "web/dist/assets/example.js"]) {
      assert.throws(
        () => checkReleaseFile(path, Buffer.from(value), { portable: path.startsWith("web/") }),
        (error) => error.message.includes(path) && !error.message.includes(value),
      )
    }
  }
})

test("only the reviewed public contacts in the root README pass the email check", () => {
  const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8").replaceAll("\r\n", "\n")
  const inspect = (text) => checkReleaseFile("README.md", Buffer.from(text))
  inspect(readme)
  inspect(readme.replaceAll("\n", "\r\n"))
  assert.throws(() => checkReleaseFile("docs/README.md", Buffer.from(readme)), /个人邮箱/u)
  assert.throws(() => checkReleaseFile("README.md", Buffer.from(readme), { portable: true }), /个人邮箱/u)
  assert.throws(() => inspect(readme.replace("mailto:", "mailto:other.")), /个人邮箱/u)
  assert.throws(() => inspect(readme + "\n" + readme), /个人邮箱/u)
  assert.throws(() => inspect(readme + ["example", "gmail.com"].join("@")), /个人邮箱/u)
  assert.throws(() => inspect(readme + ["QQ", ":", "123456"].join("")), /个人联系方式/u)
  const extra = ["- **个人", "QQ**", "\x60123456789\x60"].join(" ")
  assert.throws(() => inspect(readme + extra), /个人联系方式/u)
  assert.throws(() => inspect(readme + extra.replace("个人 QQ", "QQ 交流群")), /个人联系方式/u)
  assert.throws(() => inspect(readme + "sk-" + "x".repeat(29)), /服务密钥/u)
})

test("release checks protect both source and packaged instructions without echoing private text", () => {
  const skill = "server/src/modules/agents/skill-packages/sample/SKILL.md"
  const resource = "server/src/modules/structured-generation/narrative-runtime-skill-packages/sample/references/variants.json"
  for (const [file, value] of [
    [skill, ["5-10", "credits per image"].join(" ")],
    [skill, ["每次生成需要", "30", "积分"].join(" ")],
    [resource, ["漫剧", "指令", "/templates/sample.md"].join("")],
    ["server/src/modules/narrative/sample.js", ["docs", "audits", "sample.md"].join("/")],
    ["web/src/lib/sample.ts", ["/api", "uploads", "video_thumbs", "demo.mov.jpg"].join("/")],
    ["web/dist/assets/page.js", ["/api", "inspiration", "storage", "entries", ""].join("/")],
    ["README.md", "?sealed_token=" + "x".repeat(40)],
  ]) {
    for (const portable of [false, true]) {
      if (!portable && file.startsWith("web/dist/")) continue
      assert.throws(
        () => checkReleaseFile(file, Buffer.from(value), { portable }),
        (error) => error.message.includes(file) && !error.message.includes(value),
      )
    }
  }
  checkReleaseFile(skill, Buffer.from("在海报中展示活动签到墙。生成费用以所选服务商为准。"))
  checkReleaseFile(resource, Buffer.from("references/user-template.md"))
  checkReleaseFile("web/src/lib/sample.ts", Buffer.from("/api/posters/local-video"))
})

test("model code and test fixtures use the built-in origin or neutral examples", () => {
  const source = "server/src/local/methods/catalog.js"
  const fixture = "web/src/features/model-scenes/sample.test.ts"
  const other = ["https://api", "unlisted", "com"].join(".")
  for (const [path, value] of [
    [source, other],
    [fixture, other],
    [fixture, ["providerId", JSON.stringify("internal")].join(": ")],
    [fixture, ["defaultVideoProviderLabel", JSON.stringify("internal")].join(": ")],
    [fixture, ["video", "internal", "default", "demo"].join("::")],
  ]) {
    assert.throws(
      () => checkReleaseFile(path, Buffer.from(value)),
      (error) => error.message.includes(path) && !error.message.includes(value),
    )
  }
  checkReleaseFile(source, Buffer.from("https://api.ahabird.com/v1"))
  checkReleaseFile(fixture, Buffer.from("https://relay.example.com/v1 video::example-alpha::default::demo"))
})

test("a minified call binding is not a contact, but contacts in the same bundle are still blocked", () => {
  const file = "web/dist/assets/example.js"
  const inspect = (text) => checkReleaseFile(file, Buffer.from(text), { portable: true })
  const alias = "v" + "x"
  const binding = alias + "=b.lazy(()=>import('./page.js'))"
  const chunk = "const a=1," + binding + ";"
  inspect(chunk)
  assert.throws(() => checkReleaseFile("web/src/component.ts", Buffer.from(chunk)), /个人联系方式/u)
  const contact = alias + "=example123"
  for (const value of [
    "export const note=" + JSON.stringify(binding),
    "console.log(" + JSON.stringify(contact) + ")",
    "// " + contact,
    "const display = " + JSON.stringify(["微", "\u200b", "信：", "example123"].join("")),
    "const " + alias.toUpperCase() + "=b.lazy(" + JSON.stringify(contact) + ")",
  ])
    assert.throws(() => inspect(chunk + value), /个人联系方式/u)
  assert.throws(() => inspect(chunk + "const token=" + JSON.stringify("sk-" + "x".repeat(29))), /服务密钥/u)
})

test("credentials, custom workspaces and backups stay out of releases", () => {
  for (const path of [
    "project/.studio-process",
    "nested/.studio-agent.json",
    "project/studio.sqlite-wal",
    "nested/media/photo.webp",
    "nested/backups/v1/manifest.json",
    "output/export.json",
    "keys/.env.local",
    "fixtures/ahabird-settings-old.json",
    "web/public/official-inspiration/manifest.json",
    "work/key.pem",
  ]) {
    assert.throws(() => checkReleaseFile(path, Buffer.alloc(0)))
  }
  checkReleaseFile("web/src/features/media/download.ts", Buffer.from("export {}"))
  checkReleaseFile("server/node_modules/pkg/dist/main.js", Buffer.from("export {}"), { portable: true })
  assert.throws(() => checkReleaseFile("server/src/skill.md", Buffer.from(["系统", "报价", "确认"].join(""))))
  assert.throws(() =>
    checkReleaseFile("web/dist/assets/style.css", Buffer.from([".credits", "-panel{}"].join("")), {
      portable: true,
    }),
  )
})

test("dependency credits keep public attribution without exempting other checks", () => {
  const path = "web/dist/THIRD-PARTY.md"
  const contact = Buffer.from(["example", "gmail.com"].join("@"))
  checkReleaseFile(path, contact, { portable: true })
  assert.throws(() => checkReleaseFile(path, Buffer.from("sk-" + "x".repeat(30)), { portable: true }))
  assert.throws(() => checkReleaseFile("web/dist/index.html", contact, { portable: true }))
})

test("an extracted source tree is checked without reading the developer workspace", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "studio-release-"))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  mkdirSync(join(folder, "server/scripts"), { recursive: true })
  writeFileSync(join(folder, "server/scripts/start.mjs"), "export {}")
  writeFileSync(join(folder, "package.json"), "{}")
  mkdirSync(join(folder, "output"))
  writeFileSync(join(folder, "output/.env"), "")
  assert.deepEqual(verifyRelease(folder), ["package.json", "server/scripts/start.mjs"])
  writeFileSync(join(folder, ".studio-process"), "")
  assert.throws(() => verifyRelease(folder), /studio-process/)
})
