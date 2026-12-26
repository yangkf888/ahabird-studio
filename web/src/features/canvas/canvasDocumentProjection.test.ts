import { describe, expect, it, vi } from "vitest";
import { addCanvasNode, createEmptyCanvasSnapshot } from "./canvasState";
import { buildV2CanvasSafeSnapshot, canvasDocumentContentEqual, canvasDocumentPayload, getCanvasDocumentProjection, projectV2CanvasContentSnapshot } from "./canvasDocumentProjection";
import { createCanvasDocumentTransition } from "./canvasDocumentOperations";

describe("immutable canvas document projections", () => {
  it("reuses unchanged node data across content edits and layout commits without retaining mutable output", () => {
    const initial = addCanvasNode(createEmptyCanvasSnapshot(), { id: "unchanged", kind: "text", title: "Unchanged", position: { x: 0, y: 0 },
      data: { outputText: "A long unchanged manuscript", referenceNodeIds: ["reference"] } });
    const readText = vi.fn(() => "A long unchanged manuscript");
    Object.defineProperty(initial.nodes[0].data, "outputText", { enumerable: true, get: readText });
    const first = getCanvasDocumentProjection(initial);
    const edited = addCanvasNode(initial, { id: "new", kind: "text", title: "New", position: { x: 100, y: 0 } });
    const next = getCanvasDocumentProjection(edited);
    const moved = { ...edited, nodes: edited.nodes.map(node => ({ ...node, position: { x: node.position.x + 10, y: 50 } })) };
    const layout = getCanvasDocumentProjection(moved);
    expect(readText).toHaveBeenCalledTimes(1);
    expect(getCanvasDocumentProjection(initial)).toBe(first);
    expect(layout.contentSnapshot.nodes).toMatchObject([{ position: { x: 10, y: 50 } }, { position: { x: 110, y: 50 } }]);
    expect(layout.contentPayload).not.toBe(next.contentPayload);
    const nodes = first.safeSnapshot.nodes as Array<{ data: { referenceNodeIds: string[] } }>;
    expect(() => nodes[0].data.referenceNodeIds.push("corrupt-cache")).toThrow();
    expect(Object.isFrozen(initial.nodes[0].data)).toBe(false);
    expect(initial.nodes[0].data.referenceNodeIds).toEqual(["reference"]);
  });

  it("keeps title escaping and interaction exclusions identical to the original content payload", () => {
    const snapshot = addCanvasNode(createEmptyCanvasSnapshot(), { id: "note", kind: "text", title: "Note", position: { x: 0, y: 0 } });
    const changedView = { ...snapshot, viewport: { x: 80, y: 90, zoom: 0.5 }, nodes: snapshot.nodes.map(node =>
      ({ ...node, selected: true, measured: { width: 400, height: 200 } })) };
    const title = '引号 "、换行\n、反斜杠\\';
    const expected = JSON.stringify({ title, snapshot: projectV2CanvasContentSnapshot(buildV2CanvasSafeSnapshot(snapshot)) });
    expect(canvasDocumentPayload(title, snapshot)).toBe(expected);
    expect(canvasDocumentPayload(title, changedView)).toBe(expected);
  });

  it("keeps mutable-input boundary sanitization uncached after using the immutable projection API", () => {
    const snapshot = addCanvasNode(createEmptyCanvasSnapshot(), { id: "note", kind: "text", title: "Before", position: { x: 0, y: 0 } });
    getCanvasDocumentProjection(snapshot);
    snapshot.nodes[0].data.title = "After";
    expect(buildV2CanvasSafeSnapshot(snapshot).nodes).toMatchObject([{ data: { title: "After" } }]);
  });

  it("projects only changed records and defers the complete content string until explicitly requested", () => {
    const template = addCanvasNode(createEmptyCanvasSnapshot(), { id: "n0", kind: "text", title: "Note", position: { x: 0, y: 0 } });
    const before = { ...template, nodes: Array.from({ length: 100 }, (_, index) => ({ ...template.nodes[0], id: `n${index}`,
      data: { ...template.nodes[0].data, outputText: "long manuscript ".repeat(200) } })),
      edges: [{ id: "edge", source: "n0", target: "n1" }], groups: [{ id: "group", title: "Group", nodeIds: ["n0", "n1"], edgeIds: ["edge"] }] };
    const after = { ...before, nodes: before.nodes.map(node => node.id === "n1" ? { ...node, data: { ...node.data, outputText: "Changed" } } : node) };
    const stringify = vi.spyOn(JSON, "stringify");
    try {
      const first = getCanvasDocumentProjection(before), next = getCanvasDocumentProjection(after);
      const edit = createCanvasDocumentTransition(before, after, { kind: "content", affectedNodeIds: ["n1"] });
      const equal = canvasDocumentContentEqual(before, after);
      const callsBeforePayload = stringify.mock.calls.length;
      expect(callsBeforePayload).toBe(0);
      expect(equal).toBe(false);
      expect(edit.operations.commands).toMatchObject([{ type: "updateNode", node: { id: "n1" } }]);
      const beforeNodes = first.safeSnapshot.nodes as unknown[], afterNodes = next.safeSnapshot.nodes as unknown[];
      expect(afterNodes.filter((node, index) => node === beforeNodes[index])).toHaveLength(99);
      expect((next.safeSnapshot.edges as unknown[])[0]).toBe((first.safeSnapshot.edges as unknown[])[0]);
      expect((next.safeSnapshot.groups as unknown[])[0]).toBe((first.safeSnapshot.groups as unknown[])[0]);
      expect((next.contentSnapshot.nodes as unknown[])[0]).toBe((first.contentSnapshot.nodes as unknown[])[0]);
      const payload = next.contentPayload;
      expect(next.contentPayload).toBe(payload);
      expect(stringify).toHaveBeenCalledTimes(1);
      expect(JSON.parse(payload)).toEqual(projectV2CanvasContentSnapshot(buildV2CanvasSafeSnapshot(after)));
    } finally { stringify.mockRestore(); }
  });

  it("compares canonical content exactly across runtime changes, equal-length text, removals, ordering and undo", () => {
    const original = addCanvasNode(addCanvasNode(createEmptyCanvasSnapshot(), { id: "a", kind: "text", title: "A", position: { x: 0, y: 0 }, data: { outputText: "first" } }),
      { id: "b", kind: "text", title: "B", position: { x: 300, y: 0 }, data: { prompt: "same" } });
    const runtimeOnly = { ...original, viewport: { x: 20, y: 30, zoom: 0.5 }, nodes: original.nodes.map(node =>
      ({ ...node, selected: true, measured: { width: 20, height: 10 }, data: { ...node.data, mediaUrl: "temporary-url" } })) };
    const changed = { ...original, nodes: original.nodes.map(node => node.id === "a" ? { ...node, data: { ...node.data, outputText: "other" } } : node) };
    const removed = { ...original, nodes: original.nodes.map(node => node.id === "b" ? { ...node, data: { ...node.data, prompt: undefined } } : node) };
    expect(canvasDocumentContentEqual(original, runtimeOnly)).toBe(true);
    expect(canvasDocumentContentEqual(original, changed)).toBe(false);
    expect(canvasDocumentContentEqual(original, removed)).toBe(false);
    expect(canvasDocumentContentEqual(original, { ...original, nodes: [...original.nodes].reverse() })).toBe(false);
    expect(canvasDocumentContentEqual(original, { ...changed, nodes: original.nodes })).toBe(true);
    expect(canvasDocumentContentEqual(original, structuredClone(original))).toBe(true);
  });

  it("rechecks shared group/edge membership after node removal and restoration without changing mutable validation", () => {
    const a = addCanvasNode(createEmptyCanvasSnapshot(), { id: "a", kind: "text", title: "A", position: { x: 0, y: 0 } });
    const original = { ...addCanvasNode(a, { id: "b", kind: "text", title: "B", position: { x: 200, y: 0 } }),
      edges: [{ id: "edge", source: "a", target: "b" }], groups: [{ id: "group", title: "Group", nodeIds: ["a", "b"], edgeIds: ["edge"] }] };
    const before = getCanvasDocumentProjection(original);
    const withoutB = { ...original, nodes: original.nodes.filter(node => node.id !== "b") };
    const removed = getCanvasDocumentProjection(withoutB);
    expect(removed.safeSnapshot.edges).toEqual([]);
    expect(removed.safeSnapshot.groups).toMatchObject([{ nodeIds: ["a"], edgeIds: [] }]);
    expect(removed.safeSnapshot.groups).not.toBe(before.safeSnapshot.groups);
    const restored = getCanvasDocumentProjection({ ...withoutB, nodes: original.nodes });
    expect(restored.safeSnapshot).toEqual(before.safeSnapshot);
    expect(canvasDocumentContentEqual(original, withoutB)).toBe(false);
    original.groups[0].title = "Mutable boundary must see this";
    original.edges[0].target = "missing";
    const mutable = buildV2CanvasSafeSnapshot(original);
    expect(mutable.edges).toEqual([]);
    expect(mutable.groups).toMatchObject([{ title: "Mutable boundary must see this", edgeIds: [] }]);
  });
});
