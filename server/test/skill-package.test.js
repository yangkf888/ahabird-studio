import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import test from "node:test"

import { readSkillPackage, readSkillPackageResource, createLegacySkillPackage } from "../src/modules/agents/skill-package.js"
import { resolveSkillPackagePath, validateSkillPackagePath } from "../src/modules/agents/skill-package-path.js"
const main = (body = "# Method\n\nDo the work.", yaml = "name: test-method\ndescription: A useful method") =>
  ({ path: "SKILL.md", encoding: "utf8", contentType: "text/markdown", content: `---\n${yaml}\n---\n${body}` })
const resource = (path, content = "reference", contentType = "text/plain", encoding = "utf8") => ({ path, encoding, contentType, content })
const source = (...files) => ({ schemaVersion: 1, entrypoint: "SKILL.md", files: files.length ? files : [main()] })
const invalid = error => error.code === "VALIDATION_ERROR"

test("package API exposes compiler, resource reader, legacy adapter and resolver", () => {
  for (const value of [readSkillPackage, readSkillPackageResource, createLegacySkillPackage, resolveSkillPackagePath]) {
    assert.equal(typeof value, "function")
  }
})

test("multiline YAML metadata is retained without changing original BOM/CRLF bytes", () => {
  const file = main("\r\n  # 正文 😀\r\n\r\n最后一句  \r\n", "name: test-method\r\ndescription: >-\r\n  Useful method\r\n  for work\r\nlicense: MIT\r\nmetadata:\r\n  revision: 3\r\n  allowed: false\r\nallowed-tools: shell\r\nexecutionStrategy: arbitrary")
  file.content = `\ufeff${file.content.replaceAll(/(?<!\r)\n/g, "\r\n")}`
  const input = source(file)
  const compiled = readSkillPackage(input)
  assert.deepEqual(compiled.source, input)
  assert.equal(compiled.instruction, "# 正文 😀\r\n\r\n最后一句")
  assert.equal(compiled.metadata.description, "Useful method for work")
  assert.deepEqual(compiled.metadata.metadata, { revision: 3, allowed: false })
  assert.equal(compiled.metadata["allowed-tools"], "shell")
  assert.equal(compiled.metadata.executionStrategy, "arbitrary")
  assert.deepEqual(Object.keys(compiled).sort(), ["digest", "instruction", "manifest", "metadata", "source"])
  assert.equal(compiled.manifest[0].bytes, Buffer.byteLength(file.content))
  assert.equal(compiled.manifest[0].sha256, createHash("sha256").update(file.content).digest("hex"))
  assert.ok(Object.isFrozen(compiled.source.files[0]))
  assert.ok(Object.isFrozen(compiled.metadata.metadata))
  assert.throws(() => { compiled.source.files[0].content = "changed" }, TypeError)
  input.files[0].content = "changed externally"
  assert.notEqual(compiled.source.files[0].content, input.files[0].content)
})

test("required YAML keys, mapping shape, duplicate keys and custom tags are validated", () => {
  for (const yaml of ["name: test-method", "description: method", "name: test-method\nname: second\ndescription: method",
    "name: test-method\ndescription: method\nx: {a: 1, a: 2}", "- test-method\n- method",
    "name: test-method\ndescription: !execute hello", "name: test-method\ndescription: method\n...\n---\nx: 1",
    "name: test-method\ndescription: method\nx: .inf", "name: test-method\ndescription: method\nx: .nan"]) {
    assert.throws(() => readSkillPackage(source(main("body", yaml))), invalid, yaml)
  }
  assert.throws(() => readSkillPackage(source(resource("SKILL.md", "No frontmatter", "text/markdown"))), invalid)
  assert.throws(() => readSkillPackage(source(main("  \n\t "))), invalid)
})

test("standard name and description limits use the specified format and Unicode lengths", () => {
  for (const name of ["Upper", "has_under", "-leading", "trailing-", "double--hyphen", "a".repeat(65)]) {
    assert.throws(() => readSkillPackage(source(main("body", `name: ${name}\ndescription: method`))), invalid)
  }
  assert.equal(readSkillPackage(source(main("body", `name: ${"a".repeat(64)}\ndescription: ${"😀".repeat(1024)}`))).metadata.description.length, 2048)
  for (const description of ["''", "32", "'   '", "😀".repeat(1025)]) {
    assert.throws(() => readSkillPackage(source(main("body", `name: test-method\ndescription: ${description}`))), invalid)
  }
})

test("frontmatter budgets reject oversized, cyclic, deep and expansive alias graphs", () => {
  for (const yaml of [
    `name: test-method\ndescription: method\nextension: ${"x".repeat(16384)}`,
    "name: test-method\ndescription: method\nx: &cycle [*cycle]",
    `name: test-method\ndescription: method\nx: ${"[".repeat(21)}value${"]".repeat(21)}`,
    `name: test-method\ndescription: method\nx: [${Array(2001).fill("1").join(",")}]`,
    "name: test-method\ndescription: method\na: &a [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]\nb: &b [*a, *a, *a, *a, *a, *a, *a, *a, *a, *a]\nc: &c [*b, *b, *b, *b, *b, *b, *b, *b, *b, *b]\nd: [*c, *c, *c]"
  ]) assert.throws(() => readSkillPackage(source(main("body", yaml))), invalid)
  const shared = readSkillPackage(source(main("body", "name: test-method\ndescription: method\na: &a {value: 1}\nb: *a")))
  assert.deepEqual(shared.metadata.b, { value: 1 })
})

test("source shape, entrypoint, root Markdown encoding and valid Unicode are enforced", () => {
  for (const input of [null, {}, { ...source(), schemaVersion: 2 }, { ...source(), entrypoint: "other.md" },
    source(resource("other.md")), source({ ...main(), encoding: "base64", content: Buffer.from(main().content).toString("base64") }),
    source({ ...main(), contentType: "text/plain" }), source({ ...main(), content: `${main().content}\ud800` }),
    source(main(), resource("bad.txt", "\udc00")), source({ ...main(), symlink: "other.md" }),
    source({ ...main(), encoding: "UTF-8" }), source({ ...main(), contentType: "text/markdown\nInjected: header" })]) {
    assert.throws(() => readSkillPackage(input), invalid)
  }
})

test("YAML escapes cannot introduce lone surrogates into parsed metadata", () => {
  for (const yaml of ['name: test-method\ndescription: "\\uD800"', 'name: test-method\ndescription: method\nextension: "\\uDC00"']) {
    assert.throws(() => readSkillPackage(source(main("body", yaml))), invalid)
  }
})

test("YAML nesting permits twenty collection levels including the root mapping", () => {
  const yaml = nesting => `name: test-method\ndescription: method\nx: ${"[".repeat(nesting)}0${"]".repeat(nesting)}`
  assert.equal(readSkillPackage(source(main("body", yaml(19)))).metadata.name, "test-method")
  assert.throws(() => readSkillPackage(source(main("body", yaml(20)))), invalid)
})

test("decoded binary bytes round-trip without base64 in resource responses", () => {
  const binary = resource("assets/sample.bin", "AP+AQUI=", "application/octet-stream", "base64")
  const compiled = readSkillPackage(source(main(), binary))
  const entry = compiled.manifest.find(item => item.path === binary.path)
  assert.deepEqual(compiled.source.files[1], binary)
  assert.equal(entry.bytes, 5)
  assert.equal(entry.sha256, createHash("sha256").update(Buffer.from([0, 255, 128, 65, 66])).digest("hex"))
  assert.deepEqual(readSkillPackageResource(compiled, { path: binary.path }), {
    path: binary.path, fileHash: entry.sha256, contentType: "application/octet-stream", bytes: 5, textReadable: false
  })
})

test("base64 must be canonical and declared text must decode as valid UTF-8", () => {
  for (const content of ["QQ", "QQ=", "QQ===", "QQ==\n", "QR==", "@@@@", "_-=="]) {
    assert.throws(() => readSkillPackage(source(main(), resource("data.bin", content, "application/octet-stream", "base64"))), invalid)
  }
  const unreadable = readSkillPackage(source(main(), resource("broken.txt", "/w==", "text/plain", "base64")))
  assert.equal(readSkillPackageResource(unreadable, { path: "broken.txt" }).textReadable, false)
  const compiled = readSkillPackage(source(main(), resource("data.json", "eyJhIjoxfQ==", "application/json", "base64"),
    resource("image.svg", "<svg/>", "image/svg+xml"), resource("opaque.bin", "plain text", "application/octet-stream")))
  assert.equal(readSkillPackageResource(compiled, { path: "data.json" }).content.text, '{"a":1}')
  assert.equal(readSkillPackageResource(compiled, { path: "image.svg" }).content.text, "<svg/>")
  assert.equal(readSkillPackageResource(compiled, { path: "opaque.bin" }).textReadable, false)
})

test("UTF-8 resources containing NUL reject with guidance to preserve bytes as base64", () => {
  for (const contentType of ["text/plain", "application/octet-stream"]) {
    assert.throws(() => readSkillPackage(source(main(), resource("with-nul.dat", "A\0B", contentType))),
      error => invalid(error) && /base64/iu.test(error.message))
  }
})

test("base64 resources preserve NUL bytes while remaining unavailable as model text", () => {
  const file = resource("with-nul.txt", "QQBC", "text/plain", "base64")
  const compiled = readSkillPackage(source(main(), file))
  const entry = compiled.manifest.find(item => item.path === file.path)
  assert.equal(entry.textReadable, false)
  assert.equal(entry.bytes, 3)
  assert.equal(entry.sha256, createHash("sha256").update(Buffer.from([65, 0, 66])).digest("hex"))
  assert.deepEqual(compiled.source.files[1], file)
  assert.deepEqual(readSkillPackageResource(compiled, { path: file.path }), {
    path: file.path, fileHash: entry.sha256, contentType: "text/plain", bytes: 3, textReadable: false
  })
})

test("YAML escapes cannot introduce NUL into description, extension values or keys", () => {
  for (const yaml of ['name: test-method\ndescription: "useful\\0method"',
    'name: test-method\ndescription: method\nextension: "\\u0000"',
    'name: test-method\ndescription: method\nextension: {"\\x00": value}']) {
    const input = source(main("body", yaml))
    const before = JSON.stringify(input)
    assert.throws(() => readSkillPackage(input), invalid)
    assert.equal(JSON.stringify(input), before)
  }
})

test("file counts, decoded package bytes and Unicode body length enforce limits", () => {
  assert.equal(readSkillPackage(source(main(), ...Array.from({ length: 49 }, (_, index) => resource(`file-${index}.txt`)))).manifest.length, 50)
  assert.throws(() => readSkillPackage(source(main(), ...Array.from({ length: 50 }, (_, index) => resource(`file-${index}.txt`)))), invalid)
  const remaining = 1048576 - Buffer.byteLength(main().content)
  assert.equal(readSkillPackage(source(main(), resource("large.bin", Buffer.alloc(remaining).toString("base64"), "application/octet-stream", "base64"))).manifest[1].bytes, remaining)
  assert.throws(() => readSkillPackage(source(main(), resource("large.bin", Buffer.alloc(remaining + 1).toString("base64"), "application/octet-stream", "base64"))), invalid)
  assert.equal(Array.from(readSkillPackage(source(main("😀".repeat(32000)))).instruction).length, 32000)
  assert.throws(() => readSkillPackage(source(main("😀".repeat(32001)))), invalid)
})

test("package file paths reject absolute, traversal, dot, duplicate, case and prefix conflicts", () => {
  for (const path of ["/tmp/a", "C:/a", "C:a", "https://example.test/a", "a\\b", "a\0b", "a/../b", "./a", "a/./b", "a//b", "a/", "../a", ".secret", "a/.hidden/b"]) {
    assert.throws(() => readSkillPackage(source(main(), resource(path))), invalid, path)
  }
  for (const paths of [["same", "same"], ["a.txt", "A.txt"], ["a", "a/b"], ["a/b", "a"], ["A", "a/b"], ["A/x", "a/y"], ["skill.md"]]) {
    assert.throws(() => readSkillPackage(source(main(), ...paths.map(path => resource(path)))), invalid, paths.join(","))
  }
  assert.equal(readSkillPackage(source(main(), resource("任意目录/my notes.json"))).manifest.length, 2)
})

test("resource references resolve from a nested file while remaining package-relative", () => {
  assert.equal(resolveSkillPackagePath({ fromPath: "references/deep/guide.md", path: "../../assets/data.json" }), "assets/data.json")
  assert.equal(resolveSkillPackagePath({ fromPath: "SKILL.md", path: "./references/guide.md" }), "references/guide.md")
  assert.equal(resolveSkillPackagePath({ fromPath: "references/guide.md", path: "sibling.md" }), "references/sibling.md")
  for (const path of ["../../escape", "/etc/passwd", "https://example.test/file", "file:///tmp/a", "//host/path", "C:\\a", "a\\b", "a\0b", "", ".", ".."])
    assert.throws(() => resolveSkillPackagePath({ fromPath: "SKILL.md", path }), invalid, path)
  assert.throws(() => resolveSkillPackagePath({ fromPath: "../bad", path: "a" }), invalid)
})

test("package paths have bounded UTF-16 length and at most sixteen file segments", async t => {
  const deepest = [...Array(15).fill("dir"), "file.txt"].join("/")
  for (const path of ["a".repeat(512), "😀".repeat(256), deepest]) {
    assert.equal(validateSkillPackagePath(path), path)
    assert.equal(readSkillPackage(source(main(), resource(path))).manifest.length, 2)
  }
  for (const [label, path] of [["513 UTF-16 units", "a".repeat(513)], ["one-megabyte path", "a".repeat(1024 * 1024)],
    ["257 surrogate pairs", "😀".repeat(257)], ["seventeen segments", `extra/${deepest}`]]) {
    await t.test(label, () => {
      assert.throws(() => validateSkillPackagePath(path), invalid)
      assert.throws(() => readSkillPackage(source(main(), resource(path))), invalid)
    })
  }
})

test("resource references bound both raw input paths and the resolved result", () => {
  const deepestFrom = [...Array(15).fill("dir"), "source.md"].join("/")
  const longestDirectory = "a".repeat(507)
  assert.equal(resolveSkillPackagePath({ fromPath: `${longestDirectory}/x`, path: "long" }), `${longestDirectory}/long`)
  assert.equal(resolveSkillPackagePath({ fromPath: deepestFrom, path: "target.md" }), [...Array(15).fill("dir"), "target.md"].join("/"))
  for (const input of [
    { fromPath: "SKILL.md", path: "a".repeat(513) },
    { fromPath: "SKILL.md", path: `${"./".repeat(16)}file.txt` },
    { fromPath: "a".repeat(513), path: "short.txt" },
    { fromPath: `extra/${deepestFrom}`, path: "../../short.txt" },
    { fromPath: `${longestDirectory}/x`, path: "longer" },
    { fromPath: deepestFrom, path: "extra/target.md" }
  ]) assert.throws(() => resolveSkillPackagePath(input), invalid)
})

test("digest ignores file order and object key order, hashes every resource and content type", () => {
  const file = resource("reference.txt", "abc")
  const first = readSkillPackage(source(main(), file))
  const second = readSkillPackage({ files: [{ content: "abc", contentType: "text/plain", encoding: "utf8", path: "reference.txt" }, main()], entrypoint: "SKILL.md", schemaVersion: 1 })
  assert.equal(first.digest, second.digest)
  assert.equal(first.digest, readSkillPackage(source(main(), { ...file, encoding: "base64", content: "YWJj" })).digest)
  assert.notEqual(first.digest, readSkillPackage(source(main(), { ...file, content: "abd" })).digest)
  assert.notEqual(first.digest, readSkillPackage(source(main(), { ...file, contentType: "text/markdown" })).digest)
  assert.match(first.digest, /^[a-f0-9]{64}$/)
})

test("resource ranges count Unicode code points, distinguish partial reads and validate bounds", () => {
  const compiled = readSkillPackage(source(main(), resource("unicode.txt", "A😀中B")))
  const first = readSkillPackageResource(compiled, { path: "unicode.txt", offset: 1, limit: 2 })
  assert.deepEqual(first.content, { text: "😀中", start: 1, end: 3, totalCharacters: 4, complete: false, hasMore: true })
  assert.deepEqual(readSkillPackageResource(compiled, { path: "unicode.txt", offset: 3 }).content,
    { text: "B", start: 3, end: 4, totalCharacters: 4, complete: false, hasMore: false })
  assert.equal(readSkillPackageResource(compiled, { path: "unicode.txt" }).content.complete, true)
  assert.equal(readSkillPackageResource(compiled, { path: "unicode.txt", offset: 4 }).content.text, "")
  for (const args of [{ offset: -1 }, { offset: 5 }, { offset: 0.1 }, { offset: "0" }, { limit: 0 }, { limit: 20001 }, { limit: Infinity }]) {
    assert.throws(() => readSkillPackageResource(compiled, { path: "unicode.txt", ...args }), invalid)
  }
  assert.throws(() => readSkillPackageResource(compiled, { path: "missing.txt" }), invalid)
  assert.throws(() => readSkillPackageResource(compiled, { path: "./unicode.txt" }), invalid)
  const large = readSkillPackage(source(main(), resource("long.txt", "😀".repeat(24000))))
  assert.equal(readSkillPackageResource(large, { path: "long.txt" }).content.end, 12000)
  assert.equal(readSkillPackageResource(large, { path: "long.txt", limit: 20000 }).content.end, 20000)
})

test("legacy adapter freezes a single file without mutating old spec or instruction", () => {
  const spec = { id: "my_old_skill", description: "文案: # useful\nsecond line", instruction: "# 方法\r\n\n保持 😀" }
  const before = JSON.stringify(spec)
  const compiled = createLegacySkillPackage(spec)
  assert.equal(JSON.stringify(spec), before)
  assert.equal(compiled.metadata.name, "my-old-skill")
  assert.equal(compiled.metadata.description, spec.description)
  assert.equal(compiled.instruction, spec.instruction)
  assert.equal(compiled.manifest.length, 1)
  assert.equal(readSkillPackage(compiled.source).digest, compiled.digest)
  assert.ok(Object.isFrozen(compiled))
})

test("legacy IDs with repeated or trailing underscores adapt without changing their identity", () => {
  for (const id of ["my__old___skill_", "my__old___skill___"]) {
    const spec = { id, description: "Legacy method", instruction: "Original method" }
    const compiled = createLegacySkillPackage(spec)
    assert.equal(compiled.metadata.name, "my-old-skill")
    assert.equal(spec.id, id)
    assert.equal(compiled.instruction, "Original method")
  }
})

test("main instructions reject forbidden control characters even when trim could remove them", () => {
  for (const character of ["\0", "\b", "\u000b", "\u000c", "\u001f", "\u007f"]) {
    assert.throws(() => readSkillPackage(source(main(`before${character}after`))), invalid)
    assert.throws(() => readSkillPackage(source(main(`${character}body${character}`))), invalid)
  }
  assert.equal(readSkillPackage(source(main("line one\n\tline two\r\nend"))).instruction, "line one\n\tline two\r\nend")
})
