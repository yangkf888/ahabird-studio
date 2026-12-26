import { describe, expect, it, vi } from "vitest";
import type { CanvasEdge, CanvasNode, CanvasSnapshot } from "./types";
import { arrangeCanvasSnapshot, createCanvasAlignmentResolver, resolveCanvasAlignmentSnap } from "./canvasAlignment";
import { getCanvasGroupFrame } from "./canvasGroups";

function createCanvasNode(
  id: string,
  position: { x: number; y: number },
  dimensions: { width: number; height: number }
): CanvasNode {
  return {
    id,
    type: "task",
    position,
    width: dimensions.width,
    height: dimensions.height,
    data: {
      kind: "task",
      title: id
    }
  };
}

function createCanvasMediaNode(
  id: string,
  position: { x: number; y: number },
  dimensions: { width: number; height: number }
): CanvasNode {
  return {
    ...createCanvasNode(id, position, dimensions),
    type: "image",
    measured: dimensions,
    data: {
      kind: "image",
      title: id,
      mediaType: "image",
      mediaWidth: 2,
      mediaHeight: 1
    }
  };
}

function createCanvasEdge(id: string, source: string, target: string): CanvasEdge {
  return {
    id,
    source,
    target
  };
}

function createCanvasSnapshot(nodes: CanvasNode[], edges: CanvasEdge[] = []): CanvasSnapshot {
  return {
    version: 1,
    nodes,
    edges,
    viewport: { x: 0, y: 0, zoom: 1 },
    updatedAt: "2026-05-20T10:00:00.000Z"
  };
}

function getSnapshotLayoutSize(snapshot: CanvasSnapshot) {
  const left = Math.min(...snapshot.nodes.map((node) => node.position.x));
  const top = Math.min(...snapshot.nodes.map((node) => node.position.y));
  const right = Math.max(...snapshot.nodes.map((node) => node.position.x + Number(node.width || 0)));
  const bottom = Math.max(...snapshot.nodes.map((node) => node.position.y + Number(node.height || 0)));

  return { width: right - left, height: bottom - top };
}

describe("canvasAlignment", () => {
  it("reuses peer geometry across pointer frames and refreshes it for a new document node array", () => {
    const readWidth = vi.fn(() => 200);
    const peer = createCanvasNode("peer", { x: 100, y: 80 }, { width: 200, height: 120 });
    Object.defineProperty(peer, "width", { get: readWidth });
    const dragged = createCanvasNode("dragged", { x: 390, y: 215 }, { width: 160, height: 90 });
    const resolve = createCanvasAlignmentResolver([peer, dragged]);
    expect(readWidth).not.toHaveBeenCalled();
    expect(resolve("dragged", { x: 302, y: 78 }).position).toEqual({ x: 300, y: 80 });
    const reads = readWidth.mock.calls.length;
    for (let x = 301; x <= 307; x++) resolve("dragged", { x, y: 78 });
    expect(readWidth).toHaveBeenCalledTimes(reads);
    const after = createCanvasAlignmentResolver([{ ...peer, position: { x: 120, y: 90 } }, dragged]);
    expect(after("dragged", { x: 322, y: 88 }).position).toEqual({ x: 320, y: 90 });
  });
  it("snaps a dragged node to nearby peer edges and returns ruler guides", () => {
    const targetNode = createCanvasNode("target", { x: 100, y: 80 }, { width: 200, height: 120 });
    const draggedNode = createCanvasNode("dragged", { x: 390, y: 215 }, { width: 160, height: 90 });

    const result = resolveCanvasAlignmentSnap([targetNode, draggedNode], "dragged", { x: 302, y: 78 });

    expect(result.position).toEqual({ x: 300, y: 80 });
    expect(result.guides).toEqual([
      { orientation: "vertical", position: 300, start: 56, end: 224 },
      { orientation: "horizontal", position: 80, start: 76, end: 484 }
    ]);
  });

  it("keeps the requested position when no peer anchor is close enough", () => {
    const targetNode = createCanvasNode("target", { x: 100, y: 80 }, { width: 200, height: 120 });
    const draggedNode = createCanvasNode("dragged", { x: 390, y: 215 }, { width: 160, height: 90 });

    const result = resolveCanvasAlignmentSnap([targetNode, draggedNode], "dragged", { x: 330, y: 122 });

    expect(result.position).toEqual({ x: 330, y: 122 });
    expect(result.guides).toEqual([]);
  });

  it("uses media frame edges instead of media titles for horizontal snap guides", () => {
    const targetNode = createCanvasMediaNode("target", { x: 100, y: 80 }, { width: 380, height: 211 });
    const draggedNode = createCanvasMediaNode("dragged", { x: 520, y: 220 }, { width: 380, height: 211 });

    const result = resolveCanvasAlignmentSnap([targetNode, draggedNode], "dragged", { x: 520, y: 82 });

    expect(result.position).toEqual({ x: 520, y: 80 });
    expect(result.guides).toEqual([
      { orientation: "horizontal", position: 101, start: 76, end: 924 }
    ]);
  });

  it("arranges nodes into stable rows for a tidy reusable canvas", () => {
    const snapshot = createCanvasSnapshot([
      createCanvasNode("first", { x: 920, y: 400 }, { width: 200, height: 100 }),
      createCanvasNode("second", { x: 80, y: 30 }, { width: 300, height: 80 }),
      createCanvasNode("third", { x: 0, y: 0 }, { width: 100, height: 160 }),
      createCanvasNode("fourth", { x: 460, y: 810 }, { width: 240, height: 90 })
    ]);

    const arranged = arrangeCanvasSnapshot(snapshot);

    expect(arranged.nodes.map((node) => [node.id, node.position])).toEqual([
      ["first", { x: 160, y: 140 }],
      ["second", { x: 456, y: 140 }],
      ["third", { x: 852, y: 140 }],
      ["fourth", { x: 160, y: 392 }]
    ]);
    expect(arranged.updatedAt).not.toBe(snapshot.updatedAt);
  });

  it("arranges connected lanes left to right without reversing their vertical order", () => {
    const snapshot = createCanvasSnapshot(
      [
        createCanvasNode("target-bottom", { x: 0, y: 0 }, { width: 220, height: 120 }),
        createCanvasNode("source-top", { x: 0, y: 0 }, { width: 240, height: 120 }),
        createCanvasNode("target-top", { x: 0, y: 0 }, { width: 220, height: 120 }),
        createCanvasNode("source-bottom", { x: 0, y: 0 }, { width: 240, height: 120 })
      ],
      [
        createCanvasEdge("edge-top", "source-top", "target-top"),
        createCanvasEdge("edge-bottom", "source-bottom", "target-bottom")
      ]
    );

    const arranged = arrangeCanvasSnapshot(snapshot);
    const positions = new Map(arranged.nodes.map((node) => [node.id, node.position]));

    expect(positions.get("source-top")!.x).toBeLessThan(positions.get("target-top")!.x);
    expect(positions.get("source-bottom")!.x).toBeLessThan(positions.get("target-bottom")!.x);
    expect(positions.get("source-top")!.y).toBeLessThan(positions.get("source-bottom")!.y);
    expect(positions.get("target-top")!.y).toBeLessThan(positions.get("target-bottom")!.y);
  });

  it("packs isolated nodes beside connected flows instead of stacking everything vertically", () => {
    const nodes = ["a", "b", "c", "d", "e", "f", "g", "h"].map((id) =>
      createCanvasNode(id, { x: 0, y: 0 }, { width: 320, height: 214 })
    );
    const arranged = arrangeCanvasSnapshot(
      createCanvasSnapshot(nodes, [createCanvasEdge("edge-a-b", "a", "b")])
    );
    const size = getSnapshotLayoutSize(arranged);

    expect(size.height).toBeLessThanOrEqual(1_000);
    expect(size.width).toBeGreaterThan(size.height);
  });

  it("wraps large fan-in ranks across columns while preserving left-to-right flow", () => {
    const sourceIds = ["a", "b", "c", "d", "e", "f"];
    const nodes = [
      ...sourceIds.map((id) => createCanvasNode(id, { x: 0, y: 0 }, { width: 320, height: 214 })),
      createCanvasNode("result", { x: 0, y: 0 }, { width: 320, height: 214 })
    ];
    const edges = sourceIds.map((id) => createCanvasEdge(`edge-${id}`, id, "result"));
    const arranged = arrangeCanvasSnapshot(createCanvasSnapshot(nodes, edges));
    const positions = new Map(arranged.nodes.map((node) => [node.id, node.position]));
    const size = getSnapshotLayoutSize(arranged);

    expect(size.height).toBeLessThanOrEqual(900);
    sourceIds.forEach((id) => {
      expect(positions.get(id)!.x).toBeLessThan(positions.get("result")!.x);
    });
  });

  it("moves saved groups as atomic blocks without destroying their internal composition", () => {
    const first = createCanvasNode("group-first", { x: 80, y: 120 }, { width: 180, height: 100 });
    const second = createCanvasNode("group-second", { x: 320, y: 180 }, { width: 180, height: 100 });
    const target = createCanvasNode("target", { x: 940, y: 100 }, { width: 220, height: 120 });
    const snapshot: CanvasSnapshot = {
      ...createCanvasSnapshot(
        [first, second, target],
        [createCanvasEdge("edge-group-target", "group-first", "target")]
      ),
      groups: [
        {
          id: "group-1",
          title: "Opening shot",
          nodeIds: ["group-first", "group-second"],
          edgeIds: []
        }
      ]
    };
    const arranged = arrangeCanvasSnapshot(snapshot);
    const positions = new Map(arranged.nodes.map((node) => [node.id, node.position]));
    const firstDelta = {
      x: positions.get("group-first")!.x - first.position.x,
      y: positions.get("group-first")!.y - first.position.y
    };
    const secondDelta = {
      x: positions.get("group-second")!.x - second.position.x,
      y: positions.get("group-second")!.y - second.position.y
    };

    expect(secondDelta).toEqual(firstDelta);
    expect(positions.get("group-second")!.x + 180).toBeLessThan(positions.get("target")!.x);
  });

  it("reflows overlapping nodes inside an imported Comic group when arranging an existing canvas", () => {
    const subjects = [0, 1].map(index => ({ ...createCanvasMediaNode(`narrative-subject:${index}`, { x: 80 + index * 300, y: 80 },
      { width: 380, height: 240 }), data: { kind: "image" as const, title: `主体${index}`,
      source: "narrative-subject", canvasRole: "reference" as const, prompt: `主体${index}提示词` } }));
    const shot: CanvasNode = { id: "storyboard-shot-one", type: "video", position: { x: 80, y: 760 },
      width: 380, height: 240, data: { kind: "video", title: "分镜1", prompt: "分镜提示词" } };
    const edge = createCanvasEdge("storyboard-edge:one", subjects[0].id, shot.id);
    const arranged = arrangeCanvasSnapshot({ ...createCanvasSnapshot([...subjects, shot], [edge]), groups: [{
      id: "narrative-chapter:one", title: "最终主体与分镜提示词", nodeIds: [...subjects.map(node => node.id), shot.id], edgeIds: [edge.id]
    }] });
    const first = arranged.nodes[0].position, second = arranged.nodes[1].position;
    expect(Math.abs(first.x - second.x) >= 380 || Math.abs(first.y - second.y) >= 240).toBe(true);
    expect(arranged.nodes[2].position.y).toBeGreaterThan(Math.max(first.y, second.y) + 240);
    expect(arrangeCanvasSnapshot(arranged).nodes.map(node => node.position)).toEqual(arranged.nodes.map(node => node.position));
  });

  it.each([false, true])("arranges mixed portrait and landscape imported rows with measured=%s and keeps the group around all outputs", measured => {
    const ratios = ["9:16", "16:9", "1:1", "3:4", "4:3", "9:16"];
    const sizes: Record<string, { width: number; height: number }> = { "16:9": { width: 380, height: 236 },
      "9:16": { width: 272, height: 503 }, "1:1": { width: 320, height: 341 }, "3:4": { width: 272, height: 383 }, "4:3": { width: 360, height: 292 } };
    const subjects: CanvasNode[] = [{ id: "narrative-subject:one", type: "image", position: { x: 80, y: 80 },
      data: { kind: "image", title: "主体", source: "narrative-subject", aspectRatio: "16:9", prompt: "保持主体提示词" } }];
    const shots: CanvasNode[] = ratios.map((ratio, index) => ({ id: `storyboard-shot-${index}`, type: "video",
      position: { x: 80 + index % 3 * 460, y: 510 + Math.floor(index / 3) * 360 },
      ...(measured ? { measured: { ...sizes[ratio], ...(index === 0 ? { height: 610 } : {}) } } : {}),
      data: { kind: "video", title: `分镜${index}`, aspectRatio: ratio, prompt: `保持分镜${index}提示词`, referenceNodeIds: [subjects[0].id] } }));
    const nodes = [...subjects, ...shots], edges = shots.map((node, index) => createCanvasEdge(`reference-${index}`, subjects[0].id, node.id));
    const group = { id: "narrative-chapter:one", title: "分组", nodeIds: nodes.map(node => node.id), edgeIds: edges.map(edge => edge.id) };
    const snapshot = { ...createCanvasSnapshot(nodes, edges), groups: [group] };
    const arranged = arrangeCanvasSnapshot(snapshot);
    const bounds = arranged.nodes.map(node => ({ ...node.position, ...sizes[node.data.aspectRatio!], ...node.measured }));
    for (let i = 0; i < bounds.length; i++) for (let j = i + 1; j < bounds.length; j++) {
      const a = bounds[i], b = bounds[j];
      expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
    }
    const frame = getCanvasGroupFrame(arranged, group)!;
    expect(frame.y + frame.height).toBeGreaterThanOrEqual(Math.max(...bounds.map(box => box.y + box.height)));
    expect(arranged.edges).toEqual(snapshot.edges);
    expect(arranged.nodes.map(node => ({ id: node.id, data: node.data }))).toEqual(snapshot.nodes.map(node => ({ id: node.id, data: node.data })));
    expect(arrangeCanvasSnapshot(arranged).nodes.map(node => node.position)).toEqual(arranged.nodes.map(node => node.position));
  });
});
