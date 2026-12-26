import { describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { applyCanvasDocumentOperations, buildCanvasDocumentOperations, type CanvasDocumentOperations } from "./canvasDocumentOperations";
import type { V2CanvasSafeSnapshot } from "./v2-canvas-document-client";

const node = (id: string, text = "old") => ({ id, type: "text", position: { x: 0, y: 0 }, data: { kind: "text", title: id, outputText: text } });
const graph = (nodes: unknown[] = [node("a"), node("b")]): V2CanvasSafeSnapshot => ({ version: 1, nodes, edges: [], groups: [], viewport: { x: 0, y: 0, zoom: 1 } });
const canonical = (snapshot: V2CanvasSafeSnapshot) => ({ ...snapshot, nodes: (snapshot.nodes as Record<string, unknown>[]).map(item =>
  Object.fromEntries(Object.entries(item).filter(([key]) => !["measured", "selected", "dragging"].includes(key)))) });
const { applyCanvasDocumentOperations: applyServerOperations } = createRequire(import.meta.url)(
  resolve(process.cwd(), "../server/src/modules/canvas/canvas-document.js")) as {
    applyCanvasDocumentOperations: (snapshot: V2CanvasSafeSnapshot, operations: CanvasDocumentOperations) => { snapshot: V2CanvasSafeSnapshot };
  };

describe("canvas document operation transactions", () => {
  it("emits a compact batch move and no content command for renderer-only changes", () => {
    const base = graph();
    const next = { ...base, nodes: (base.nodes as ReturnType<typeof node>[]).map((item, index) => ({ ...item,
      selected: true, dragging: false, measured: { width: 100, height: 120 }, position: { x: index + 10, y: 20 } })) };
    expect(buildCanvasDocumentOperations(base, next)).toEqual({ version: 1, commands: [{ type: "moveNodes",
      positions: [{ nodeId: "a", x: 10, y: 20 }, { nodeId: "b", x: 11, y: 20 }] }] });
    expect(buildCanvasDocumentOperations(base, { ...base, nodes: (base.nodes as ReturnType<typeof node>[]).map(item =>
      ({ ...item, selected: true, measured: { width: 200, height: 300 } })) })).toEqual({ version: 1, commands: [] });
    expect(canonical(applyCanvasDocumentOperations(base, buildCanvasDocumentOperations(base, next)))).toEqual(canonical(next));
  });

  it("detects same-length text edits, deleted data fields, resize, and restored undo state", () => {
    const oldNode = { ...node("a", "old"), width: 300, height: 200, measured: { width: 301, height: 201 },
      data: { ...node("a").data, prompt: "remove me", referenceNodeIds: ["b"], referenceMediaNodeIdsBySlot: { images: ["b"] } } };
    const base = graph([oldNode, node("b")]);
    const next = graph([{ ...node("a", "new"), width: 480, height: 360 }, node("b")]);
    const operations = buildCanvasDocumentOperations(base, next);
    expect(operations.commands).toEqual([{ type: "updateNode", node: (next.nodes as unknown[])[0] }]);
    const applied = applyCanvasDocumentOperations(base, operations);
    expect(applied).toEqual(next);
    expect(canonical(applyCanvasDocumentOperations(applied, buildCanvasDocumentOperations(applied, base)))).toEqual(canonical(base));
    expect((base.nodes as typeof oldNode[])[0].data.prompt).toBe("remove me");
  });

  it("repairs edges/groups before deletion, creates replacement nodes, and restores all list orders", () => {
    const base = { ...graph([node("a"), node("b"), node("c")]),
      edges: [{ id: "ab", source: "a", target: "b" }, { id: "bc", source: "b", target: "c" }],
      groups: [{ id: "old", title: "Old", nodeIds: ["a", "b"], edgeIds: ["ab"] },
        { id: "keep", title: "Keep", nodeIds: ["b", "c"], edgeIds: ["bc"] }] };
    const next = { ...graph([node("c"), node("d"), node("b")]), viewport: { x: 100, y: -20, zoom: 0.75 },
      edges: [{ id: "new", source: "d", target: "c" }, { id: "bc", source: "b", target: "c", targetHandle: null }],
      groups: [{ id: "new-group", title: "New", nodeIds: ["d", "c"], edgeIds: ["new"] },
        { id: "keep", title: "Changed", nodeIds: ["b", "c"], edgeIds: ["bc"], background: "teal" }] };
    const operations = buildCanvasDocumentOperations(base, next);
    expect(operations.commands.slice(0, 3)).toEqual([{ type: "deleteEdge", edgeId: "ab" },
      { type: "deleteGroup", groupId: "old" }, { type: "deleteNode", nodeId: "a" }]);
    expect(operations.commands.at(-1)).toEqual({ type: "setOrder", nodes: ["c", "d", "b"], edges: ["new", "bc"], groups: ["new-group", "keep"] });
    expect(applyCanvasDocumentOperations(base, operations)).toEqual(next);
    expect(applyCanvasDocumentOperations(next, buildCanvasDocumentOperations(next, base))).toEqual(base);
  });

  it("round-trips each transition and its inverse without losing reference fields or equal-length content", () => {
    const a = node("a"), b = node("b");
    const snapshots: V2CanvasSafeSnapshot[] = [graph([]), graph([a]), graph([a, b]),
      graph([{ ...a, data: { ...a.data, outputText: "new", referenceNodeIds: ["b"], referenceMediaNodeIdsBySlot: { images: ["b"] } } }, b]),
      { ...graph([b, { ...a, position: { x: 30, y: 50 }, width: 400 }]), groups: [{ id: "g", title: "Group", nodeIds: ["a", "b"], edgeIds: [] }] },
      { ...graph([a]), viewport: { x: 20, y: 30, zoom: 2 } }, graph([])];
    for (const base of snapshots) for (const next of snapshots) {
      const operations = buildCanvasDocumentOperations(base, next);
      expect(applyCanvasDocumentOperations(base, operations)).toEqual(next);
      if (operations.commands.length) expect(applyServerOperations(base, operations).snapshot).toEqual(next);
    }
  });

  it("matches server replay when an untouched legacy node retains renderer measurements", () => {
    const base = graph([{ ...node("a"), measured: { width: 200, height: 100 } },
      { ...node("b"), measured: { width: 201, height: 101 } }]);
    const next = graph([{ ...node("a", "new"), measured: { width: 202, height: 102 } },
      { ...node("b"), measured: { width: 203, height: 103 } }]);
    const operations = buildCanvasDocumentOperations(base, next), local = applyCanvasDocumentOperations(base, operations);
    expect(local).toEqual(applyServerOperations(base, operations).snapshot);
    expect((local.nodes as Record<string, unknown>[])[0]).not.toHaveProperty("measured");
    expect((local.nodes as Record<string, unknown>[])[1].measured).toEqual({ width: 201, height: 101 });
    expect(canonical(local)).toEqual(canonical(next));
  });

  it("replaces a maximum-sized graph in one valid atomic transaction", () => {
    const maximum = (prefix: string) => ({ ...graph(Array.from({ length: 500 }, (_, index) => node(`${prefix}-n-${index}`))),
      edges: Array.from({ length: 1000 }, (_, index) => ({ id: `${prefix}-e-${index}`, source: `${prefix}-n-${index % 500}`, target: `${prefix}-n-${(index + 1) % 500}` })),
      groups: Array.from({ length: 100 }, (_, index) => ({ id: `${prefix}-g-${index}`, title: `Group ${index}`,
        nodeIds: Array.from({ length: 5 }, (_, member) => `${prefix}-n-${index * 5 + member}`), edgeIds: [] })) });
    const base = maximum("old"), next = maximum("new"), operations = buildCanvasDocumentOperations(base, next);
    expect(operations.commands).toHaveLength(3200);
    expect(applyCanvasDocumentOperations(base, operations)).toEqual(next);
    expect(applyServerOperations(base, operations).snapshot).toEqual(next);
  });

  it("round-trips legacy Unicode and internally spaced node, edge and group IDs across both reducers", () => {
    const first = "文本 节点一", second = "素材🙂二", edgeId = "连线 一 → 二", groupId = "分组 A";
    const base = { ...graph([node(first), node(second)]), edges: [{ id: edgeId, source: first, target: second }],
      groups: [{ id: groupId, title: "第一组", nodeIds: [first, second], edgeIds: [edgeId] }] };
    const next = { ...graph([{ ...node(second, "new"), data: { ...node(second, "new").data, referenceNodeIds: [first] } },
      { ...node(first), position: { x: 20, y: 30 } }]), edges: [{ id: edgeId, source: second, target: first }],
      groups: [{ id: groupId, title: "已更新", nodeIds: [second, first], edgeIds: [edgeId] }] };
    for (const [from, to] of [[graph([]), base], [base, next], [next, base], [base, graph([])]]) {
      const operations = buildCanvasDocumentOperations(from, to);
      expect(applyCanvasDocumentOperations(from, operations)).toEqual(to);
      expect(applyServerOperations(from, operations).snapshot).toEqual(to);
    }
  });

  it.each(["内部\u0000字符", "内部\t字符", "内部\n字符", "内部\r字符", "内部\u001f字符", "内部\u007f字符", " 前置空格", "末尾空格 ", "", "界".repeat(129)])(
    "rejects invalid snapshot and operation IDs consistently: %j", id => {
      const base = graph([]), operations: CanvasDocumentOperations = { version: 1, commands: [{ type: "createNode", node: node(id) }] };
      expect(() => buildCanvasDocumentOperations(base, graph([node(id)]))).toThrow();
      expect(() => applyCanvasDocumentOperations(base, operations)).toThrow();
      expect(() => applyServerOperations(base, operations)).toThrow();
    });

  it("uses the same UTF-16 ID length boundary as existing server snapshots", () => {
    const base = graph([]), valid = graph([node("🙂".repeat(64))]);
    const operations = buildCanvasDocumentOperations(base, valid);
    expect(applyCanvasDocumentOperations(base, operations)).toEqual(valid);
    expect(applyServerOperations(base, operations).snapshot).toEqual(valid);
    expect(() => buildCanvasDocumentOperations(base, graph([node("🙂".repeat(65))]))).toThrow();
  });

  it("does not inspect unchanged manuscript data when only another node changes", () => {
    const readText = vi.fn(() => "unchanged ".repeat(1000));
    const shared = { ...node("a"), data: { ...node("a").data, get outputText() { return readText(); } } };
    const base = graph([shared, node("b")]);
    expect(buildCanvasDocumentOperations(base, graph([shared, node("b", "new")])).commands).toHaveLength(1);
    expect(readText).not.toHaveBeenCalled();
  });

  it("ships only the changed node for a 100-card manuscript instead of the full graph", () => {
    const nodes = Array.from({ length: 100 }, (_, index) => node(`note-${index}`, "A".repeat(2000)));
    const base = graph(nodes), next = graph(nodes.map((item, index) => index === 99 ? { ...item,
      data: { ...item.data, outputText: "B".repeat(2000) } } : item));
    const operations = buildCanvasDocumentOperations(base, next);
    expect(operations.commands).toHaveLength(1);
    expect(JSON.stringify({ expectedStateVersion: 4, operations }).length)
      .toBeLessThan(JSON.stringify({ expectedStateVersion: 4, snapshot: next }).length * 0.02);
  });

  it.each<CanvasDocumentOperations>([
    { version: 1, commands: [{ type: "updateNode", node: node("missing") }] },
    { version: 1, commands: [{ type: "createNode", node: node("a") }] },
    { version: 1, commands: [{ type: "deleteNode", nodeId: "missing" }] },
    { version: 1, commands: [{ type: "moveNodes", positions: [{ nodeId: "missing", x: 1, y: 2 }] }] },
    { version: 1, commands: [{ type: "setOrder", nodes: ["a", "a"], edges: [], groups: [] }] },
    { version: 1, commands: [{ type: "setOrder", nodes: ["a"], edges: [], groups: [] }] },
    { version: 1, commands: [{ type: "upsertEdge", edge: { id: "bad", source: "a", target: "missing" } }] },
    { version: 1, commands: [{ type: "upsertGroup", group: { id: "bad", title: "Bad", nodeIds: ["missing"], edgeIds: [] } }] }
  ])("rejects an invalid transaction without mutating its input: %j", operations => {
    const base = graph(), original = structuredClone(base);
    expect(() => applyCanvasDocumentOperations(base, operations)).toThrow();
    expect(base).toEqual(original);
  });

  it("requires explicit repair of deleted live references while retaining historical lineage", () => {
    const base = graph([{ ...node("a"), data: { ...node("a").data, referenceNodeIds: ["b"], createdFromNodeIds: ["b"] } }, node("b")]);
    expect(() => applyCanvasDocumentOperations(base, { version: 1, commands: [{ type: "deleteNode", nodeId: "b" }] })).toThrow();
    const next = graph([{ ...node("a"), data: { ...node("a").data, createdFromNodeIds: ["b"] } }]);
    expect(applyCanvasDocumentOperations(base, buildCanvasDocumentOperations(base, next))).toEqual(next);
  });
});
