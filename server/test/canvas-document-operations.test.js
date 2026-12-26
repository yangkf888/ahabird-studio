import assert from "node:assert/strict"
import test from "node:test"
import { applyCanvasDocumentOperations, createCanvasDocuments, readCanvasDocumentOperations } from "../src/modules/canvas/canvas-document.js"

const empty = () => ({ version: 1, nodes: [], edges: [], groups: [], viewport: { x: 0, y: 0, zoom: 1 } })
const node = (id, data = {}) => ({ id, type: "image", position: { x: 0, y: 0 }, data: { kind: "image", title: id, ...data } })
const ops = (...commands) => ({ version: 1, commands })
const apply = (snapshot, ...commands) => applyCanvasDocumentOperations(snapshot, ops(...commands))
const invalid = { code: "CANVAS_DOCUMENT_VALIDATION_ERROR" }
const conflict = { code: "CANVAS_DOCUMENT_CONFLICT" }

test("Canvas operations apply every graph category in order without mutating the locked base", () => {
  const base = { ...empty(), nodes: [node("first"), node("old")],
    edges: [{ id: "old-edge", source: "first", target: "old" }],
    groups: [{ id: "old-group", title: "old", nodeIds: ["old"], edgeIds: ["old-edge"] }] }
  const original = structuredClone(base)
  const result = apply(base,
    { type: "deleteNode", nodeId: "old" }, { type: "deleteEdge", edgeId: "old-edge" }, { type: "deleteGroup", groupId: "old-group" },
    { type: "createNode", node: node("new") }, { type: "updateNode", node: node("first", { prompt: "Updated" }) },
    { type: "moveNodes", positions: [{ nodeId: "first", x: 22, y: -5 }, { nodeId: "new", x: 600, y: 20 }] },
    { type: "upsertEdge", edge: { id: "new-edge", source: "first", target: "new" } },
    { type: "upsertGroup", group: { id: "new-group", title: "scene", nodeIds: ["new", "first"], edgeIds: ["new-edge"] } },
    { type: "setViewport", viewport: { x: 8, y: 12, zoom: 0.75 } },
    { type: "setOrder", nodes: ["new", "first"], edges: ["new-edge"], groups: ["new-group"] })
  assert.deepEqual(base, original)
  assert.deepEqual(result.snapshot.nodes.map(item => item.id), ["new", "first"])
  assert.deepEqual(result.snapshot.nodes[1].position, { x: 22, y: -5 })
  assert.equal(result.snapshot.nodes[1].data.prompt, "Updated")
  assert.deepEqual(result.snapshot.viewport, { x: 8, y: 12, zoom: 0.75 })
  assert.deepEqual(result.snapshot.groups[0].nodeIds, ["new", "first"])
})

test("Canvas node replacement removes omitted data fields while movement preserves every content field", () => {
  const base = { ...empty(), nodes: [{ ...node("one", { prompt: "Keep" }), measured: { width: 350 }, width: 400 }] }
  const moved = apply(base, { type: "moveNodes", positions: [{ nodeId: "one", x: 50, y: 20 }] }).snapshot
  assert.deepEqual(moved.nodes[0].data, base.nodes[0].data)
  assert.deepEqual(moved.nodes[0].measured, { width: 350 })
  assert.equal(moved.nodes[0].width, 400)
  const replaced = apply(moved, { type: "updateNode", node: node("one") }).snapshot
  assert.equal(Object.hasOwn(replaced.nodes[0].data, "prompt"), false)
  assert.equal(Object.hasOwn(replaced.nodes[0], "measured"), false)
})

test("Canvas edge/group upserts replace existing values and preserve their index", () => {
  const base = { ...empty(), nodes: [node("a"), node("b")], edges: [{ id: "e", source: "a", target: "b" }],
    groups: [{ id: "g", title: "old", nodeIds: ["a"], edgeIds: [] }] }
  const result = apply(base, { type: "upsertEdge", edge: { id: "e", source: "b", target: "a", data: { active: false } } },
    { type: "upsertGroup", group: { id: "g", title: "new", nodeIds: ["b"], edgeIds: ["e"], background: "teal" } }).snapshot
  assert.equal(result.edges.length, 1)
  assert.equal(result.edges[0].source, "b")
  assert.equal(result.groups.length, 1)
  assert.equal(result.groups[0].title, "new")
})

for (const command of [
  { type: "createNode", node: node("one") }, { type: "updateNode", node: node("missing") },
  { type: "deleteNode", nodeId: "missing" }, { type: "deleteEdge", edgeId: "missing" },
  { type: "deleteGroup", groupId: "missing" }, { type: "moveNodes", positions: [{ nodeId: "missing", x: 1, y: 2 }] }
]) test(`Canvas rejects stale ${command.type} identities`, () => {
  assert.throws(() => apply({ ...empty(), nodes: [node("one")] }, command), conflict)
})

test("Canvas delete never silently removes incident edges, group memberships or active node references", () => {
  const base = { ...empty(), nodes: [node("a"), node("b", { referenceNodeIds: ["a"], createdFromNodeIds: ["a"] })] }
  assert.throws(() => apply(base, { type: "deleteNode", nodeId: "a" }), invalid)
  const withoutActiveRef = { ...base, nodes: [node("a"), node("b", { createdFromNodeIds: ["a"] })] }
  assert.equal(apply(withoutActiveRef, { type: "deleteNode", nodeId: "a" }).snapshot.nodes[0].data.createdFromNodeIds[0], "a")
  for (const extra of [{ edges: [{ id: "e", source: "a", target: "b" }] },
    { groups: [{ id: "g", title: "group", nodeIds: ["a"], edgeIds: [] }] }]) {
    assert.throws(() => apply({ ...withoutActiveRef, ...extra }, { type: "deleteNode", nodeId: "a" }), invalid)
  }
})

test("Canvas validates final graph references while allowing a command to reference a later created node", () => {
  assert.throws(() => apply({ ...empty(), nodes: [node("a")] }, { type: "upsertEdge", edge: { id: "e", source: "a", target: "missing" } }), invalid)
  const result = apply({ ...empty(), nodes: [node("a")] },
    { type: "upsertEdge", edge: { id: "e", source: "a", target: "b" } }, { type: "createNode", node: node("b") })
  assert.equal(result.snapshot.edges.length, 1)
})

test("Canvas operations require a complete unique final order", () => {
  const base = { ...empty(), nodes: [node("a"), node("b")] }
  for (const nodes of [["a"], ["a", "a"], ["a", "missing"]]) {
    assert.throws(() => apply(base, { type: "setOrder", nodes, edges: [], groups: [] }), invalid)
  }
})

test("Canvas operation schema rejects private data, prototypes, sparse arrays and out-of-range payloads", () => {
  const sparse = []; sparse.length = 1
  const prototype = JSON.parse('{"version":1,"commands":[{"type":"createNode","node":{"id":"one","type":"image","position":{"x":0,"y":0},"data":{"kind":"image","title":"one","referenceMediaAssetIdsBySlot":{"__proto__":[]}}}}]}')
  for (const value of [prototype, { version: 1, commands: sparse }, ops(), { version: 2, commands: [{ type: "deleteNode", nodeId: "one" }] },
    ops({ type: "createNode", node: node("one", { provider: "private" }) }),
    ops({ type: "moveNodes", positions: [{ nodeId: "one", x: Infinity, y: 0 }] }),
    ops({ type: "moveNodes", positions: [{ nodeId: "one", x: 0, y: 0 }, { nodeId: "one", x: 1, y: 1 }] }),
    ops({ type: "setViewport", viewport: { x: 0, y: 0, zoom: 9 } }),
    ops({ type: "deleteNode", nodeId: "one", layoutOnly: true }),
    ops({ type: "moveNodes", positions: Array.from({ length: 501 }, (_, index) => ({ nodeId: `n${index}`, x: 0, y: 0 })) }),
    { version: 1, commands: Array.from({ length: 4001 }, () => ({ type: "deleteNode", nodeId: "one" })) }]) {
    assert.throws(() => readCanvasDocumentOperations(value), invalid)
  }
  const getter = { version: 1, get commands() { throw new Error("getter must not execute") } }
  assert.throws(() => readCanvasDocumentOperations(getter), invalid)
})

test("Canvas operations preserve the document graph size limits", () => {
  const base = { ...empty(), nodes: Array.from({ length: 500 }, (_, index) => node(`n${index}`)) }
  assert.throws(() => apply(base, { type: "createNode", node: node("extra") }), invalid)
})

test("Canvas service forwards the original operation request without a pre-save document read", async () => {
  let saved
  const service = createCanvasDocuments({ store: { get: async () => assert.fail("no read before lock"), update: async input => { saved = input; return {} } } })
  const userId = "11111111-1111-4111-8111-111111111111", documentId = "22222222-2222-4222-8222-222222222222"
  const input = { user: { id: userId }, workspace: { type: "personal", id: userId }, documentId,
    expectedStateVersion: 4, idempotencyKey: "operations-service", operations: ops({ type: "moveNodes", positions: [{ nodeId: "a", x: 1, y: 2 }] }) }
  await service.update(input)
  assert.deepEqual(saved.operations, input.operations)
  assert.equal(saved.snapshotProvided, false)
  assert.equal(Object.hasOwn(saved, "snapshot"), false)
  await assert.rejects(service.update({ ...input, snapshot: empty() }), invalid)
})
