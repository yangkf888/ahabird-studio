import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync, symlinkSync, writeFileSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { openStudioProjects } from "../src/local/projects.js"
import { readCanvasActor } from "../src/modules/canvas/canvas-document.js"

function sandbox(t) {
  const directory = mkdtempSync(join(tmpdir(), "studio-local-"))
  const active = new Set()
  t.after(() => {
    for (const project of active) project.close()
    rmSync(directory, { recursive: true, force: true })
  })
  return {
    directory,
    open() {
      const projects = openStudioProjects(directory)
      active.add(projects)
      return projects
    },
    close(projects) {
      projects.close()
      active.delete(projects)
    },
  }
}

const conflict = { code: "CANVAS_DOCUMENT_CONFLICT" }
const invalid = { code: "CANVAS_DOCUMENT_VALIDATION_ERROR" }
const missing = { code: "CANVAS_DOCUMENT_NOT_FOUND" }
const input = { title: "春山", idempotencyKey: "create-1" }
const node = {
  id: "opening",
  type: "text",
  position: { x: 32, y: -4 },
  data: { kind: "text", title: "第一幕", outputText: "第一场雪落下了。" },
}
const addNode = { version: 1, commands: [{ type: "createNode", node }] }

for (const projectType of ["canvas", "comic", "novel", "commerce"]) {
  test(`${projectType} saves an editable node and opens after process storage is closed`, async (t) => {
    const local = sandbox(t)
    const projects = local.open()
    const { item } = await projects.create({ ...input, projectType })
    const command = { documentId: item.id, expectedStateVersion: 0, idempotencyKey: "save", operations: addNode }
    const saved = await projects.update(command)
    assert.equal(saved.item.stateVersion, 1)
    assert.equal(saved.item.snapshot.nodes[0].data.outputText, node.data.outputText)
    local.close(projects)
    const reopened = local.open()
    assert.deepEqual((await reopened.get({ documentId: item.id })).item, saved.item)
    assert.equal((await reopened.list()).items[0].projectType, projectType)
    assert.equal((await reopened.update(command)).replayed, true)
    assert.equal((await reopened.create({ ...input, projectType })).item.id, item.id)
    assert.equal((await reopened.list()).items.length, 1)
    const metadata = (await reopened.get({ documentId: item.id }, { metadataOnly: true })).item
    assert.equal(Object.hasOwn(metadata, "snapshot"), false)
  })
}

test("two local windows cannot overwrite a newer revision or reuse a command for a different edit", async (t) => {
  const local = sandbox(t)
  const first = local.open(),
    second = local.open()
  const { item } = await first.create(input)
  const command = { documentId: item.id, expectedStateVersion: 0, idempotencyKey: "save", title: "已改名" }
  await first.update(command)
  await assert.rejects(second.update({ ...command, idempotencyKey: "second", title: "冲突" }), conflict)
  await assert.rejects(second.update({ ...command, title: "其他标题" }), conflict)
  await assert.rejects(second.create({ ...input, projectType: "comic" }), conflict)
  const read = await second.get({ documentId: item.id })
  assert.equal(read.item.title, command.title)
  const latest = await second.update({
    ...command,
    expectedStateVersion: 1,
    idempotencyKey: "second",
    title: "新标题",
  })
  assert.equal(latest.item.stateVersion, 2)
  assert.deepEqual(await first.update(command), { item: latest.item, replayed: true })
})

test("failed operations roll back, including their command receipt", async (t) => {
  const projects = sandbox(t).open()
  const { item } = await projects.create(input)
  const command = { documentId: item.id, expectedStateVersion: 0, idempotencyKey: "edit" }
  await assert.rejects(
    projects.update({
      ...command,
      operations: { version: 1, commands: [...addNode.commands, ...addNode.commands] },
    }),
    conflict,
  )
  await assert.rejects(projects.update({ ...command, coverAssetId: item.id }), {
    code: "CANVAS_DOCUMENT_COVER_UNAVAILABLE",
  })
  assert.deepEqual((await projects.get({ documentId: item.id })).item, item)
  assert.equal((await projects.update({ ...command, operations: addNode })).replayed, false)
})

test("list pages and deletion never expose another directory or resurrect a removed project", async (t) => {
  const projects = sandbox(t).open(),
    other = sandbox(t).open()
  const one = await projects.create(input)
  const two = await projects.create({ title: "海岸", idempotencyKey: "create-2" })
  const page = await projects.list({ limit: 1 })
  assert.equal(page.items[0].id, two.item.id)
  assert.equal(page.hasMore, true)
  const last = await projects.list({ cursor: page.nextCursor, limit: 1 })
  assert.equal(last.items[0].id, one.item.id)
  assert.equal(last.nextCursor, null)
  await assert.rejects(projects.list({ cursor: "not-a-cursor" }), invalid)
  await assert.rejects(other.get({ documentId: one.item.id }), missing)
  const command = { documentId: one.item.id, expectedStateVersion: 0, idempotencyKey: "remove" }
  await assert.rejects(projects.delete({ ...command, expectedStateVersion: 1 }), conflict)
  assert.deepEqual(await projects.delete(command), { replayed: false, id: one.item.id })
  assert.equal((await projects.delete(command)).replayed, true)
  await assert.rejects(projects.create(input), missing)
  await assert.rejects(projects.get({ documentId: one.item.id }), missing)
  assert.equal((await projects.list()).items.length, 1)
})

test("local host supplies the only identity and rejects injected workspace scopes", async (t) => {
  const projects = sandbox(t).open()
  for (const field of ["user", "actor", "workspace", "workspaceId", "teamId", "userId"]) {
    await assert.rejects(projects.create({ ...input, [field]: "ignore" }), invalid)
  }
  const id = "11111111-1111-4111-8111-111111111111"
  assert.throws(() => readCanvasActor({ user: { id }, workspace: { type: "team", id } }), invalid)
  assert.equal((await projects.list()).items.length, 0)
})

test("an unrelated file and links cannot silently become a Studio database", (t) => {
  const { directory } = sandbox(t)
  const original = join(directory, "unrelated")
  writeFileSync(original, "example")
  symlinkSync(original, join(directory, "studio.sqlite"))
  assert.throws(() => openStudioProjects(directory), /普通文件/)
  assert.equal(readFileSync(original, "utf8"), "example")
})
