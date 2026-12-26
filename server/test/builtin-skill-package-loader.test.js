import test from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, writeFile, mkdir, symlink, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { createHash } from "node:crypto"
import { readBuiltinSkillPackageDirectory } from "../src/modules/agents/builtin-skill-packages.js"

test("directory loading preserves BOM/CRLF and binary bytes without following symbolic links", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "ahabird-skill-package-"))
  try {
    const text = '\ufeff---\r\nname: test-package\r\ndescription: "测试"\r\n---\r\n正文\r\n'
    await writeFile(path.join(directory, "SKILL.md"), text)
    await mkdir(path.join(directory, "assets"))
    await writeFile(path.join(directory, "assets/data.bin"), Buffer.from([0, 255, 128]))
    const result = readBuiltinSkillPackageDirectory(directory, "test-package")
    assert.equal(result.source.files.find(file => file.path === "SKILL.md").content, text)
    assert.equal(result.manifest.find(file => file.path === "SKILL.md").sha256, createHash("sha256").update(text).digest("hex"))
    assert.equal(result.source.files.find(file => file.path.endsWith(".bin")).content, "AP+A")
    await symlink(path.join(directory, "SKILL.md"), path.join(directory, "escape.md"))
    assert.throws(() => readBuiltinSkillPackageDirectory(directory, "test-package"), /symbolic/u)
  } finally { await rm(directory, { recursive: true, force: true }) }
})
