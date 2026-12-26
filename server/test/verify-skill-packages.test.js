import test from "node:test"
import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { cp, mkdir, mkdtemp, rename, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const run = promisify(execFile)
const serverRoot = fileURLToPath(new URL("..", import.meta.url))
const script = path.join(serverRoot, "scripts/verify-skill-packages.mjs")

test("package verification loads all 492 file-backed Skills independently of the process cwd", async () => {
  const { stdout } = await run(process.execPath, [script], { cwd: tmpdir() })
  const report = JSON.parse(stdout)
  assert.equal(report.revision, "studio-library-v1")
  assert.equal(report.packageCount, 492)
  assert.equal(report.skillCount, 492)
  assert.ok(report.fileCount >= 492)
  assert.ok(report.totalBytes > 0)
  assert.equal(report.packages.length, 492)
  assert.ok(report.packages.every(item => /^[a-f0-9]{64}$/u.test(item.packageDigest)))
})

test("the copied library rejects missing resources, unknown package directories and symlinked registry", async context => {
  const directory = await mkdtemp(path.join(tmpdir(), "skill-package-artifact-test-"))
  context.after(() => rm(directory, { recursive: true, force: true }))
  await cp(path.join(serverRoot, "src"), path.join(directory, "src"), { recursive: true })
  await mkdir(path.join(directory, "scripts"))
  await cp(script, path.join(directory, "scripts/verify-skill-packages.mjs"))
  await writeFile(path.join(directory, "package.json"), '{"type":"module"}\n')
  await symlink(path.join(serverRoot, "node_modules"), path.join(directory, "node_modules"), "dir")
  const invoke = () => run(process.execPath, [path.join(directory, "scripts/verify-skill-packages.mjs")], { cwd: tmpdir() })
  assert.equal(JSON.parse((await invoke()).stdout).packageCount, 492)
  const root = path.join(directory, "src/modules/agents/skill-packages")
  await rename(path.join(root, "image-hero/SKILL.md"), path.join(directory, "entrypoint.md"))
  await assert.rejects(invoke(), error => error.code === 1)
  await rename(path.join(directory, "entrypoint.md"), path.join(root, "image-hero/SKILL.md"))
  await mkdir(path.join(root, "unregistered-package"))
  await assert.rejects(invoke(), error => error.code === 1 && /unregistered|registry/iu.test(error.stderr))
  await rm(path.join(root, "unregistered-package"), { recursive: true })
  await rename(path.join(root, "registry.json"), path.join(directory, "registry.json"))
  await symlink(path.join(directory, "registry.json"), path.join(root, "registry.json"))
  await assert.rejects(invoke(), error => error.code === 1 && /symbolic link/iu.test(error.stderr))
})
