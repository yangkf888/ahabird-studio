import { describe, expect, it, vi } from "vitest";
import { CANVAS_TEXT_BACKGROUNDS, type CanvasSnapshot } from "./types";
import {
  copyCanvasGroup,
  createCanvasGroupFromSelection,
  createCanvasGroupFrameResolver,
  getCanvasGroupFrame,
  moveCanvasGroup,
  reconcileCanvasGroups,
  renameCanvasGroup,
  setCanvasGroupBackground,
  ungroupCanvasGroup
} from "./canvasGroups";

function createSnapshot(): CanvasSnapshot {
  return {
    version: 1,
    nodes: [
      {
        id: "text-1",
        type: "text",
        position: { x: 40, y: 60 },
        data: { kind: "text", title: "Story note" }
      },
      {
        id: "image-1",
        type: "image",
        position: { x: 360, y: 60 },
        data: { kind: "image", title: "Hero image" }
      },
      {
        id: "audio-1",
        type: "audio",
        position: { x: 720, y: 60 },
        data: { kind: "audio", title: "Voice" }
      }
    ],
    edges: [
      { id: "edge-text-image", source: "text-1", target: "image-1" },
      { id: "edge-image-audio", source: "image-1", target: "audio-1" }
    ],
    viewport: { x: 0, y: 0, zoom: 1 },
    updatedAt: "2026-05-22T00:00:00.000Z"
  };
}

describe("canvasGroups", () => {
  it("recomputes only groups whose member geometry or membership changed", () => {
    const makeNode = (id: string, x: number) => ({ id, type: "text" as const, position: { x, y: 0 }, width: 100, height: 80,
      data: { kind: "text" as const, title: id, outputText: "Original" } });
    const a = makeNode("a", 0), b = makeNode("b", 200), c = makeNode("c", 1000);
    const groups = [{ id: "first", title: "First", nodeIds: ["a", "b"], edgeIds: [] },
      { id: "second", title: "Second", nodeIds: ["c"], edgeIds: [] }];
    const resolver = createCanvasGroupFrameResolver([a, b, c]);
    resolver.update([a, b, c], groups);
    const first = resolver(groups[0]), second = resolver(groups[1]);
    resolver.update([{ ...a, data: { ...a.data, outputText: "New manuscript" } }, b, c], groups);
    expect(resolver(groups[0])).toBe(first);
    expect(resolver(groups[1])).toBe(second);
    const moved = { ...a, position: { x: 30, y: 20 } };
    resolver.update([moved, b, c], groups);
    expect(resolver(groups[0])).not.toBe(first);
    expect(resolver(groups[1])).toBe(second);
    const movedFrame = resolver(groups[0]);
    const reordered = [{ ...groups[0], title: "Renamed", nodeIds: ["b", "a"] }, groups[1]];
    resolver.update([c, b, moved], reordered);
    expect(resolver(reordered[0])).toBe(movedFrame);
    const withoutB = [{ ...groups[0], nodeIds: ["a"] }, groups[1]];
    resolver.update([moved, c], withoutB);
    expect(resolver(withoutB[0])).toEqual({ x: -2, y: -12, width: 164, height: 144 });
    expect(resolver(groups[1])).toBe(second);
    resolver.update([c], [groups[1]]);
    expect(resolver(groups[1])).toBe(second);
  });
  it("retains 19 of 20 group frames when one member moves on a 200-node canvas", () => {
    const nodes = Array.from({ length: 200 }, (_, index) => ({ id: `n${index}`, type: "text" as const,
      position: { x: index * 200, y: 0 }, width: 100, height: 80, data: { kind: "text" as const, title: `N${index}` } }));
    const groups = Array.from({ length: 20 }, (_, index) => ({ id: `g${index}`, title: `G${index}`,
      nodeIds: Array.from({ length: 10 }, (_, member) => `n${index * 10 + member}`), edgeIds: [] }));
    const resolver = createCanvasGroupFrameResolver(nodes);
    resolver.update(nodes, groups);
    const before = groups.map(resolver);
    resolver.update(nodes.map(node => node.id === "n99" ? { ...node, position: { x: node.position.x, y: 50 } } : node), groups);
    expect(groups.map(resolver).filter((frame, index) => frame !== before[index])).toHaveLength(1);
  });
  it("does not scan nodes when the layer has no groups", () => {
    const snapshot = createSnapshot();
    const readId = vi.fn(() => "text-1");
    Object.defineProperty(snapshot.nodes[0], "id", { get: readId });
    const resolve = createCanvasGroupFrameResolver(snapshot.nodes);
    expect(resolve(null)).toBeNull();
    expect(readId).not.toHaveBeenCalled();
  });
  it("resolves all groups through one index, including missing members and moved nodes", () => {
    const snapshot = createSnapshot();
    const groups = [
      { id: "a", title: "A", nodeIds: ["text-1", "image-1", "missing"], edgeIds: [] },
      { id: "b", title: "B", nodeIds: ["audio-1", "audio-1"], edgeIds: [] },
      { id: "c", title: "Empty", nodeIds: ["missing"], edgeIds: [] }
    ];
    const resolve = createCanvasGroupFrameResolver(snapshot.nodes);
    expect(groups.map(resolve)).toEqual(groups.map(group => getCanvasGroupFrame(snapshot, group)));
    const moved = { ...snapshot, nodes: snapshot.nodes.map(node => ({ ...node, position: { x: node.position.x + 75, y: node.position.y - 20 } })) };
    const next = createCanvasGroupFrameResolver(moved.nodes)(groups[0])!;
    expect(next).toEqual({ ...resolve(groups[0])!, x: resolve(groups[0])!.x + 75, y: resolve(groups[0])!.y - 20 });
    expect(resolve(groups[2])).toBeNull();
  });
  it.each(CANVAS_TEXT_BACKGROUNDS)("updates only the group's %s background without moving or recoloring nodes", background => {
    const snapshot = createCanvasGroupFromSelection(createSnapshot(), { title: "组", nodeIds: ["text-1", "image-1"], createId: () => "group-1" });
    const next = setCanvasGroupBackground(snapshot, "group-1", background);
    expect(next.groups?.[0].background ?? "default").toBe(background);
    expect(next.nodes).toBe(snapshot.nodes);
    expect(next.edges).toBe(snapshot.edges);
    expect(next.groups?.[0].nodeIds).toBe(snapshot.groups?.[0].nodeIds);
    expect(snapshot.groups?.[0].background).toBeUndefined();
  });

  it("ignores unknown groups, invalid colors and an unchanged background", () => {
    const snapshot = createCanvasGroupFromSelection(createSnapshot(), { title: "组", nodeIds: ["text-1", "image-1"], createId: () => "group-1" });
    expect(setCanvasGroupBackground(snapshot, "missing", "teal")).toBe(snapshot);
    expect(setCanvasGroupBackground(snapshot, "group-1", "url(unsafe)" as never)).toBe(snapshot);
    expect(setCanvasGroupBackground(snapshot, "group-1", "default")).toBe(snapshot);
    const colored = setCanvasGroupBackground(snapshot, "group-1", "teal");
    expect(setCanvasGroupBackground(colored, "group-1", "teal")).toBe(colored);
  });

  it("preserves group background through a group copy and member reconciliation", () => {
    const snapshot = setCanvasGroupBackground(createCanvasGroupFromSelection(createSnapshot(), {
      title: "组", nodeIds: ["text-1", "image-1"], createId: () => "group-1"
    }), "group-1", "purple");
    const copied = copyCanvasGroup(snapshot, "group-1", { createId: (kind, id) => `${kind}-${id}-copy` });
    expect(copied.groups?.[1].background).toBe("purple");
    const reconciled = reconcileCanvasGroups({ ...copied, nodes: copied.nodes.filter(node => node.id !== "node-text-1-copy") });
    expect(reconciled.groups?.[1]).toMatchObject({ background: "purple", nodeIds: ["node-image-1-copy"] });
  });

  it("creates a named organization group from selected nodes and internal edges", () => {
    const snapshot = createSnapshot();

    const next = createCanvasGroupFromSelection(snapshot, {
      title: "Opening shot",
      nodeIds: ["image-1", "text-1"],
      createId: () => "group-1"
    });

    expect(next.nodes.map((node) => node.id)).toEqual(["text-1", "image-1", "audio-1"]);
    expect(next.groups).toEqual([
      {
        id: "group-1",
        title: "Opening shot",
        nodeIds: ["text-1", "image-1"],
        edgeIds: ["edge-text-image"]
      }
    ]);
    expect(snapshot.groups).toBeUndefined();
  });

  it("renames an existing group without changing its member nodes", () => {
    const snapshot = createCanvasGroupFromSelection(createSnapshot(), {
      title: "Opening shot",
      nodeIds: ["text-1", "image-1"],
      createId: () => "group-1"
    });

    const next = renameCanvasGroup(snapshot, "group-1", "Renamed shot");

    expect(next.groups?.[0]?.title).toBe("Renamed shot");
    expect(next.groups?.[0]?.nodeIds).toEqual(["text-1", "image-1"]);
    expect(snapshot.groups?.[0]?.title).toBe("Opening shot");
  });

  it("moves a group by offsetting every member node together", () => {
    const snapshot = createCanvasGroupFromSelection(createSnapshot(), {
      title: "Opening shot",
      nodeIds: ["text-1", "image-1"],
      createId: () => "group-1"
    });

    const next = moveCanvasGroup(snapshot, "group-1", { x: 24, y: -10 });

    expect(next.nodes.find((node) => node.id === "text-1")?.position).toEqual({ x: 64, y: 50 });
    expect(next.nodes.find((node) => node.id === "image-1")?.position).toEqual({ x: 384, y: 50 });
    expect(next.nodes.find((node) => node.id === "audio-1")?.position).toEqual({ x: 720, y: 60 });
  });

  it("ungroups without deleting member nodes or their edges", () => {
    const snapshot = createCanvasGroupFromSelection(createSnapshot(), {
      title: "Opening shot",
      nodeIds: ["text-1", "image-1"],
      createId: () => "group-1"
    });

    const next = ungroupCanvasGroup(snapshot, "group-1");

    expect(next.groups).toEqual([]);
    expect(next.nodes.map((node) => node.id)).toEqual(["text-1", "image-1", "audio-1"]);
    expect(next.edges.map((edge) => edge.id)).toEqual(["edge-text-image", "edge-image-audio"]);
  });

  it("copies a group as a new subgraph with fresh node and edge ids", () => {
    const snapshot = createCanvasGroupFromSelection(createSnapshot(), {
      title: "Opening shot",
      nodeIds: ["text-1", "image-1"],
      createId: () => "group-1"
    });

    const next = copyCanvasGroup(snapshot, "group-1", {
      offset: { x: 48, y: 32 },
      createId: (kind, sourceId) => `${kind}-${sourceId}-copy`
    });

    expect(next.nodes.map((node) => node.id)).toEqual([
      "text-1",
      "image-1",
      "audio-1",
      "node-text-1-copy",
      "node-image-1-copy"
    ]);
    expect(next.nodes.find((node) => node.id === "node-text-1-copy")?.position).toEqual({ x: 88, y: 92 });
    expect(next.edges.find((edge) => edge.id === "edge-edge-text-image-copy")).toMatchObject({
      source: "node-text-1-copy",
      target: "node-image-1-copy"
    });
    expect(next.edges.find((edge) => edge.id === "edge-edge-image-audio-copy")).toBeUndefined();
    expect(next.groups?.[1]).toEqual({
      id: "group-group-1-copy",
      title: "Opening shot copy",
      nodeIds: ["node-text-1-copy", "node-image-1-copy"],
      edgeIds: ["edge-edge-text-image-copy"]
    });
  });

  it("copies internal edges that were added after the group was created", () => {
    const snapshot = {
      ...createCanvasGroupFromSelection(createSnapshot(), {
        title: "Opening shot",
        nodeIds: ["text-1", "image-1", "audio-1"],
        createId: () => "group-1"
      }),
      groups: [
        {
          id: "group-1",
          title: "Opening shot",
          nodeIds: ["text-1", "image-1", "audio-1"],
          edgeIds: ["edge-text-image"]
        }
      ]
    };

    const next = copyCanvasGroup(snapshot, "group-1", {
      offset: { x: 48, y: 32 },
      createId: (kind, sourceId) => `${kind}-${sourceId}-copy`
    });

    expect(next.edges.find((edge) => edge.id === "edge-edge-image-audio-copy")).toMatchObject({
      source: "node-image-1-copy",
      target: "node-audio-1-copy"
    });
    expect(next.groups?.[1]?.edgeIds).toEqual([
      "edge-edge-text-image-copy",
      "edge-edge-image-audio-copy"
    ]);
  });

  it("reconciles groups when member nodes or internal edges are removed elsewhere", () => {
    const snapshot = createCanvasGroupFromSelection(createSnapshot(), {
      title: "Opening shot",
      nodeIds: ["text-1", "image-1"],
      createId: () => "group-1"
    });

    const next = reconcileCanvasGroups({
      ...snapshot,
      nodes: snapshot.nodes.filter((node) => node.id !== "text-1"),
      edges: snapshot.edges.filter((edge) => edge.id !== "edge-text-image")
    });

    expect(next.groups).toEqual([
      {
        id: "group-1",
        title: "Opening shot",
        nodeIds: ["image-1"],
        edgeIds: []
      }
    ]);
  });

  it("reconciles groups by adding current internal edges created after grouping", () => {
    const snapshot = createCanvasGroupFromSelection(createSnapshot(), {
      title: "Opening shot",
      nodeIds: ["text-1", "image-1", "audio-1"],
      createId: () => "group-1"
    });

    const next = reconcileCanvasGroups({
      ...snapshot,
      groups: [
        {
          id: "group-1",
          title: "Opening shot",
          nodeIds: ["text-1", "image-1", "audio-1"],
          edgeIds: ["edge-text-image"]
        }
      ]
    });

    expect(next.groups?.[0]?.edgeIds).toEqual(["edge-text-image", "edge-image-audio"]);
  });

  it("resolves a padded frame around current group members", () => {
    const snapshot = createCanvasGroupFromSelection(
      {
        ...createSnapshot(),
        nodes: createSnapshot().nodes.map((node) =>
          node.id === "text-1"
            ? ({ ...node, measured: { width: 120, height: 80 } } as typeof node)
            : node.id === "image-1"
              ? ({ ...node, measured: { width: 160, height: 120 } } as typeof node)
              : node
        )
      },
      {
        title: "Opening shot",
        nodeIds: ["text-1", "image-1"],
        createId: () => "group-1"
      }
    );

    expect(getCanvasGroupFrame(snapshot, snapshot.groups?.[0] || null)).toEqual({
      x: 8,
      y: 28,
      width: 544,
      height: 184
    });
  });

});
