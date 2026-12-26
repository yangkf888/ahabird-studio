import type { XYPosition } from "@xyflow/react";
import { Graph, layout } from "@dagrejs/dagre";
import type { CanvasNode, CanvasSnapshot } from "./types";
import { CANVAS_MEDIA_FRAME_WIDTHS, getCanvasMediaNodeLayoutSize, getCanvasVisualMediaFrameSize, resolveStoredCanvasMediaDimensions } from "./canvasMediaGeometry";

export type CanvasAlignmentGuide = {
  orientation: "vertical" | "horizontal";
  position: number;
  start: number;
  end: number;
};

const alignmentSnapThreshold = 8;
const alignmentGuidePadding = 24;
const arrangeStart = { x: 160, y: 140 };
const arrangeGap = { x: 96, y: 92 };
const arrangeColumns = 3;
const graphArrangeGap = { x: 180, y: 84 };
const graphRankWrapGap = 96;
const graphRankMaxRows = 3;
const componentArrangeGap = { x: 120, y: 120 };
const componentTargetAspectRatio = 1.6;
const componentTargetWidthScale = 1.35;
const mediaAlignmentTopOffset = 21;

const defaultNodeSizeByKind = {
  text: { width: 266, height: 190 },
  image: { width: 380, height: 214 },
  video: { width: 380, height: 214 },
  audio: { width: 300, height: 150 },
  director: { width: 320, height: 250 },
  generation: { width: 188, height: 112 },
  task: { width: 188, height: 112 },
  output: { width: 188, height: 112 }
};

type CanvasNodeBounds = {
  left: number;
  top: number;
  width: number;
  height: number;
  originOffsetX: number;
  originOffsetY: number;
  centerX: number;
  centerY: number;
  right: number;
  bottom: number;
};

type CanvasAxisMatch = {
  distance: number;
  position: number;
  snappedCoordinate: number;
  peerBounds: CanvasNodeBounds;
};

function readPositiveNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function getMeasuredCanvasNodeSize(node: CanvasNode) {
  return {
    width:
      readPositiveNumber(node.width) ||
      readPositiveNumber(node.initialWidth) ||
      readPositiveNumber(node.measured?.width),
    height:
      readPositiveNumber(node.height) ||
      readPositiveNumber(node.initialHeight) ||
      readPositiveNumber(node.measured?.height)
  };
}

function getCanvasNodeSize(node: CanvasNode) {
  if (node.data.kind === "image" || node.data.kind === "video") return getCanvasMediaNodeLayoutSize(node);
  const fallback = defaultNodeSizeByKind[node.data.kind] || defaultNodeSizeByKind.task;
  const measured = getMeasuredCanvasNodeSize(node);

  return {
    width: measured.width || fallback.width,
    height: measured.height || fallback.height
  };
}

function getStoredMediaDimensions(node: CanvasNode): { width: number; height: number } {
  return resolveStoredCanvasMediaDimensions(node.data);
}

function getCanvasMediaFrameSize(node: CanvasNode) {
  const measuredSize = getMeasuredCanvasNodeSize(node);
  const fallback = defaultNodeSizeByKind[node.data.kind] || defaultNodeSizeByKind.image;
  if (node.data.kind === "audio") {
    return {
      width: CANVAS_MEDIA_FRAME_WIDTHS.audio,
      height: measuredSize.height ? Math.max(1, measuredSize.height - mediaAlignmentTopOffset) : 166
    };
  }

  const dimensions = getStoredMediaDimensions(node);
  const hasDimensions = dimensions.width > 0 && dimensions.height > 0;
  if (!hasDimensions) {
    return {
      width: measuredSize.width || fallback.width,
      height: measuredSize.height ? Math.max(1, measuredSize.height - mediaAlignmentTopOffset) : fallback.height
    };
  }

  return getCanvasVisualMediaFrameSize(dimensions);
}

function getCanvasNodeBounds(node: CanvasNode, position: XYPosition = node.position): CanvasNodeBounds {
  const isMediaNode = node.data.kind === "image" || node.data.kind === "video" || node.data.kind === "audio";
  const size = isMediaNode ? getCanvasMediaFrameSize(node) : getCanvasNodeSize(node);
  const left = position.x;
  const top = position.y + (isMediaNode ? mediaAlignmentTopOffset : 0);
  const right = left + size.width;
  const bottom = top + size.height;

  return {
    left,
    top,
    width: size.width,
    height: size.height,
    originOffsetX: left - position.x,
    originOffsetY: top - position.y,
    centerX: left + size.width / 2,
    centerY: top + size.height / 2,
    right,
    bottom
  };
}

function findClosestAxisMatch(
  movingBounds: CanvasNodeBounds,
  peers: Array<{ id: string; bounds: CanvasNodeBounds }>,
  draggedNodeId: string,
  axis: "x" | "y"
): CanvasAxisMatch | null {
  let closest: CanvasAxisMatch | null = null;
  const movingAnchors =
    axis === "x"
      ? [
          { value: movingBounds.left, offset: movingBounds.originOffsetX },
          { value: movingBounds.centerX, offset: movingBounds.originOffsetX + movingBounds.width / 2 },
          { value: movingBounds.right, offset: movingBounds.originOffsetX + movingBounds.width }
        ]
      : [
          { value: movingBounds.top, offset: movingBounds.originOffsetY },
          { value: movingBounds.centerY, offset: movingBounds.originOffsetY + movingBounds.height / 2 },
          { value: movingBounds.bottom, offset: movingBounds.originOffsetY + movingBounds.height }
        ];

  for (const peer of peers) {
    if (peer.id === draggedNodeId) continue;
    const peerBounds = peer.bounds;
    const peerAnchors =
      axis === "x"
        ? [peerBounds.left, peerBounds.centerX, peerBounds.right]
        : [peerBounds.top, peerBounds.centerY, peerBounds.bottom];

    for (const movingAnchor of movingAnchors) {
      for (const peerAnchor of peerAnchors) {
        const distance = Math.abs(peerAnchor - movingAnchor.value);
        if (distance > alignmentSnapThreshold || (closest && distance >= closest.distance)) {
          continue;
        }

        closest = {
          distance,
          position: peerAnchor,
          snappedCoordinate: peerAnchor - movingAnchor.offset,
          peerBounds
        };
      }
    }
  }

  return closest;
}

function buildVerticalGuide(position: number, movingBounds: CanvasNodeBounds, peerBounds: CanvasNodeBounds) {
  return {
    orientation: "vertical" as const,
    position,
    start: Math.min(movingBounds.top, peerBounds.top) - alignmentGuidePadding,
    end: Math.max(movingBounds.bottom, peerBounds.bottom) + alignmentGuidePadding
  };
}

function buildHorizontalGuide(position: number, movingBounds: CanvasNodeBounds, peerBounds: CanvasNodeBounds) {
  return {
    orientation: "horizontal" as const,
    position,
    start: Math.min(movingBounds.left, peerBounds.left) - alignmentGuidePadding,
    end: Math.max(movingBounds.right, peerBounds.right) + alignmentGuidePadding
  };
}

export function resolveCanvasAlignmentSnap(
  nodes: CanvasNode[],
  draggedNodeId: string,
  requestedPosition: XYPosition
): { position: XYPosition; guides: CanvasAlignmentGuide[] } {
  return createCanvasAlignmentResolver(nodes)(draggedNodeId, requestedPosition);
}

/** Reuse peer geometry throughout a gesture; a new immutable node array gets a new resolver. */
export function createCanvasAlignmentResolver(nodes: CanvasNode[]) {
  let index: { byId: Map<string, CanvasNode>; peers: Array<{ id: string; bounds: CanvasNodeBounds }> } | undefined;
  return (draggedNodeId: string, requestedPosition: XYPosition): { position: XYPosition; guides: CanvasAlignmentGuide[] } => {
    index ??= { byId: new Map(nodes.map(node => [node.id, node])),
      peers: nodes.filter(node => !node.hidden).map(node => ({ id: node.id, bounds: getCanvasNodeBounds(node) })) };
    const draggedNode = index.byId.get(draggedNodeId);
    if (!draggedNode) {
      return { position: requestedPosition, guides: [] };
    }

    const requestedBounds = getCanvasNodeBounds(draggedNode, requestedPosition);
    const xMatch = findClosestAxisMatch(requestedBounds, index.peers, draggedNodeId, "x");
    const yMatch = findClosestAxisMatch(requestedBounds, index.peers, draggedNodeId, "y");
    const position = {
      x: xMatch ? xMatch.snappedCoordinate : requestedPosition.x,
      y: yMatch ? yMatch.snappedCoordinate : requestedPosition.y
    };
    const snappedBounds = getCanvasNodeBounds(draggedNode, position);
    const guides: CanvasAlignmentGuide[] = [];

    if (xMatch) {
      guides.push(buildVerticalGuide(xMatch.position, snappedBounds, xMatch.peerBounds));
    }
    if (yMatch) {
      guides.push(buildHorizontalGuide(yMatch.position, snappedBounds, yMatch.peerBounds));
    }

    return { position, guides };
  };
}

function reflowNarrativeImportGroups(snapshot: CanvasSnapshot): CanvasSnapshot {
  if (!snapshot.groups?.some(group => group.id.startsWith("narrative-chapter:"))) return snapshot;
  const nodeById = new Map(snapshot.nodes.map(node => [node.id, node]));
  const positions = new Map<string, XYPosition>();
  for (const group of snapshot.groups) {
    if (!group.id.startsWith("narrative-chapter:")) continue;
    const members = group.nodeIds.map(id => nodeById.get(id));
    if (members.some(node => !node) || members.some(node => node?.type === "image"
      ? !(node.id.startsWith("narrative-subject:") || node.id.startsWith("storyboard-material-"))
      : node?.type !== "video" || !node.id.startsWith("storyboard-shot-"))) continue;
    const images = members.filter((node): node is CanvasNode => node?.type === "image");
    const shots = members.filter((node): node is CanvasNode => node?.type === "video");
    if (!shots.length) continue;
    const left = Math.min(...members.map(node => node!.position.x));
    const top = Math.min(...members.map(node => node!.position.y));
    const columns = 3;
    const columnWidth = Math.max(...members.map(node => getCanvasNodeSize(node!).width)) + 80;
    const placeRows = (rowNodes: CanvasNode[], start: number, gap: number) => {
      let y = start;
      for (let row = 0; row < rowNodes.length; row += columns) {
        const entries = rowNodes.slice(row, row + columns);
        entries.forEach((node, column) => positions.set(node.id, { x: left + column * columnWidth, y }));
        y += Math.max(...entries.map(node => getCanvasNodeSize(node).height)) + (row + columns < rowNodes.length ? gap : 0);
      }
      return y;
    };
    const imageBottom = placeRows(images, top, 90);
    placeRows(shots, images.length ? imageBottom + 100 : top, 110);
  }
  if (!positions.size) return snapshot;
  return { ...snapshot, nodes: snapshot.nodes.map(node => positions.has(node.id)
    ? { ...node, position: positions.get(node.id)! } : node) };
}

export function arrangeCanvasSnapshot(original: CanvasSnapshot): CanvasSnapshot {
  const snapshot = reflowNarrativeImportGroups(original);
  if (snapshot.nodes.length === 0) {
    return snapshot;
  }

  const arrangedNodes = arrangeCanvasLayoutUnits(snapshot);
  if (arrangedNodes) {
    return {
      ...snapshot,
      nodes: arrangedNodes,
      updatedAt: new Date().toISOString()
    };
  }

  let cursorX = arrangeStart.x;
  let cursorY = arrangeStart.y;
  let rowHeight = 0;
  let columnIndex = 0;

  const nodes = snapshot.nodes.map((node) => {
    const size = getCanvasNodeSize(node);
    if (columnIndex >= arrangeColumns) {
      cursorX = arrangeStart.x;
      cursorY += rowHeight + arrangeGap.y;
      rowHeight = 0;
      columnIndex = 0;
    }

    const arrangedNode = {
      ...node,
      position: {
        x: cursorX,
        y: cursorY
      }
    };

    cursorX += size.width + arrangeGap.x;
    rowHeight = Math.max(rowHeight, size.height);
    columnIndex += 1;

    return arrangedNode;
  });

  return {
    ...snapshot,
    nodes,
    updatedAt: new Date().toISOString()
  };
}

type CanvasLayoutUnit = {
  id: string;
  nodeIds: string[];
  order: number;
  left: number;
  top: number;
  width: number;
  height: number;
};

type CanvasLayoutEdge = {
  id: string;
  source: string;
  target: string;
};

type CanvasLayoutComponent = {
  units: CanvasLayoutUnit[];
  edges: CanvasLayoutEdge[];
};

type ArrangedCanvasLayoutComponent = {
  positions: Map<string, XYPosition>;
  width: number;
  height: number;
};

function getCanvasLayoutUnitBounds(nodes: CanvasNode[]) {
  const bounds = nodes.map((node) => getCanvasNodeBounds(node));
  const left = Math.min(...bounds.map((item) => item.left));
  const top = Math.min(...bounds.map((item) => item.top));
  const right = Math.max(...bounds.map((item) => item.right));
  const bottom = Math.max(...bounds.map((item) => item.bottom));

  return {
    left,
    top,
    width: right - left,
    height: bottom - top
  };
}

function buildCanvasLayoutUnits(snapshot: CanvasSnapshot) {
  const nodeById = new Map(snapshot.nodes.map((node) => [node.id, node]));
  const nodeOrderById = new Map(snapshot.nodes.map((node, index) => [node.id, index]));
  const assignedNodeIds = new Set<string>();
  const units: CanvasLayoutUnit[] = [];

  (snapshot.groups || []).forEach((group) => {
    const groupNodes = group.nodeIds
      .filter((nodeId) => !assignedNodeIds.has(nodeId))
      .map((nodeId) => nodeById.get(nodeId))
      .filter((node): node is CanvasNode => Boolean(node));
    if (groupNodes.length === 0) {
      return;
    }

    groupNodes.forEach((node) => assignedNodeIds.add(node.id));
    const bounds = getCanvasLayoutUnitBounds(groupNodes);
    units.push({
      id: `group:${group.id}`,
      nodeIds: groupNodes.map((node) => node.id),
      order: Math.min(...groupNodes.map((node) => nodeOrderById.get(node.id) ?? 0)),
      ...bounds
    });
  });

  snapshot.nodes.forEach((node, index) => {
    if (assignedNodeIds.has(node.id)) {
      return;
    }
    const bounds = getCanvasLayoutUnitBounds([node]);
    units.push({
      id: `node:${node.id}`,
      nodeIds: [node.id],
      order: index,
      ...bounds
    });
  });

  units.sort((left, right) => left.order - right.order);
  const unitIdByNodeId = new Map<string, string>();
  units.forEach((unit) => {
    unit.nodeIds.forEach((nodeId) => unitIdByNodeId.set(nodeId, unit.id));
  });

  const edges = snapshot.edges.flatMap((edge) => {
    const source = unitIdByNodeId.get(edge.source);
    const target = unitIdByNodeId.get(edge.target);
    if (!source || !target || source === target) {
      return [];
    }
    return [{ id: edge.id, source, target }];
  });

  return { units, edges };
}

function buildCanvasLayoutComponents(units: CanvasLayoutUnit[], edges: CanvasLayoutEdge[]) {
  const adjacency = new Map(units.map((unit) => [unit.id, new Set<string>()]));
  const edgeOrderById = new Map(edges.map((edge, index) => [edge.id, index]));
  edges.forEach((edge) => {
    adjacency.get(edge.source)?.add(edge.target);
    adjacency.get(edge.target)?.add(edge.source);
  });

  const visited = new Set<string>();
  const components = units.flatMap((unit): CanvasLayoutComponent[] => {
    if (visited.has(unit.id)) {
      return [];
    }

    const pending = [unit.id];
    const componentUnitIds = new Set<string>();
    while (pending.length > 0) {
      const unitId = pending.shift();
      if (!unitId || visited.has(unitId)) {
        continue;
      }
      visited.add(unitId);
      componentUnitIds.add(unitId);
      adjacency.get(unitId)?.forEach((peerId) => {
        if (!visited.has(peerId)) {
          pending.push(peerId);
        }
      });
    }

    return [{
      units: units.filter((item) => componentUnitIds.has(item.id)),
      edges: edges.filter(
        (edge) => componentUnitIds.has(edge.source) && componentUnitIds.has(edge.target)
      )
    }];
  });

  return components.sort((left, right) => {
    const leftEdgeOrder = Math.min(
      ...left.edges.map((edge) => edgeOrderById.get(edge.id) ?? Number.MAX_SAFE_INTEGER),
      Number.MAX_SAFE_INTEGER
    );
    const rightEdgeOrder = Math.min(
      ...right.edges.map((edge) => edgeOrderById.get(edge.id) ?? Number.MAX_SAFE_INTEGER),
      Number.MAX_SAFE_INTEGER
    );
    if (leftEdgeOrder !== rightEdgeOrder) {
      return leftEdgeOrder - rightEdgeOrder;
    }
    return Math.min(...left.units.map((unit) => unit.order))
      - Math.min(...right.units.map((unit) => unit.order));
  });
}

function arrangeCanvasLayoutComponent(component: CanvasLayoutComponent): ArrangedCanvasLayoutComponent {
  if (component.units.length === 1 && component.edges.length === 0) {
    const unit = component.units[0];
    return {
      positions: new Map([[unit.id, { x: 0, y: 0 }]]),
      width: unit.width,
      height: unit.height
    };
  }

  const graph = new Graph({ multigraph: true });
  graph.setGraph({
    rankdir: "LR",
    ranksep: graphArrangeGap.x,
    nodesep: graphArrangeGap.y,
    marginx: 0,
    marginy: 0,
    ranker: "network-simplex"
  });
  graph.setDefaultEdgeLabel(() => ({}));
  component.units.forEach((unit) => {
    graph.setNode(unit.id, { width: unit.width, height: unit.height });
  });
  component.edges.forEach((edge) => {
    graph.setEdge(edge.source, edge.target, {}, edge.id);
  });
  layout(graph);

  const rankItems = new Map<number, CanvasLayoutUnit[]>();
  component.units.forEach((unit) => {
    const graphNode = graph.node(unit.id) as { rank?: number } | undefined;
    const rank = Number(graphNode?.rank) || 0;
    const items = rankItems.get(rank) || [];
    items.push(unit);
    rankItems.set(rank, items);
  });

  const rankLayouts = Array.from(rankItems.entries())
    .sort(([leftRank], [rightRank]) => leftRank - rightRank)
    .map(([, items]) => {
      const orderedItems = [...items].sort(
        (left, right) => left.top - right.top || left.left - right.left || left.order - right.order
      );
      const columns: Array<typeof orderedItems> = [];
      orderedItems.forEach((item, index) => {
        const columnIndex = Math.floor(index / graphRankMaxRows);
        const column = columns[columnIndex] || [];
        column.push(item);
        columns[columnIndex] = column;
      });

      let cursorX = 0;
      let rankHeight = 0;
      const localPositions = new Map<string, XYPosition>();
      columns.forEach((column) => {
        const columnWidth = Math.max(...column.map((unit) => unit.width));
        let cursorY = 0;
        column.forEach((unit) => {
          localPositions.set(unit.id, { x: cursorX, y: cursorY });
          cursorY += unit.height + graphArrangeGap.y;
        });
        rankHeight = Math.max(rankHeight, cursorY - graphArrangeGap.y);
        cursorX += columnWidth + graphRankWrapGap;
      });

      return {
        positions: localPositions,
        width: cursorX - graphRankWrapGap,
        height: rankHeight
      };
    });

  const componentHeight = Math.max(...rankLayouts.map((rank) => rank.height));
  const positions = new Map<string, XYPosition>();
  let rankX = 0;
  rankLayouts.forEach((rank) => {
    const rankY = (componentHeight - rank.height) / 2;
    rank.positions.forEach((position, unitId) => {
      positions.set(unitId, {
        x: Math.round(rankX + position.x),
        y: Math.round(rankY + position.y)
      });
    });
    rankX += rank.width + graphArrangeGap.x;
  });

  return {
    positions,
    width: rankX - graphArrangeGap.x,
    height: componentHeight
  };
}

function packCanvasLayoutComponents(components: ArrangedCanvasLayoutComponent[]) {
  const totalArea = components.reduce((sum, component) => sum + component.width * component.height, 0);
  const widestComponent = Math.max(...components.map((component) => component.width));
  const targetRowWidth = Math.max(
    widestComponent,
    Math.round(Math.sqrt(totalArea * componentTargetAspectRatio) * componentTargetWidthScale)
  );
  const offsets: XYPosition[] = [];
  let cursorX = 0;
  let cursorY = 0;
  let rowHeight = 0;

  components.forEach((component) => {
    if (cursorX > 0 && cursorX + component.width > targetRowWidth) {
      cursorX = 0;
      cursorY += rowHeight + componentArrangeGap.y;
      rowHeight = 0;
    }
    offsets.push({ x: cursorX, y: cursorY });
    cursorX += component.width + componentArrangeGap.x;
    rowHeight = Math.max(rowHeight, component.height);
  });

  return offsets;
}

function arrangeCanvasLayoutUnits(snapshot: CanvasSnapshot): CanvasNode[] | null {
  const { units, edges } = buildCanvasLayoutUnits(snapshot);
  const containsSavedGroup = units.some((unit) => unit.id.startsWith("group:"));
  if (edges.length === 0 && !containsSavedGroup) {
    return null;
  }

  const components = buildCanvasLayoutComponents(units, edges);
  const arrangedComponents = components.map(arrangeCanvasLayoutComponent);
  const componentOffsets = packCanvasLayoutComponents(arrangedComponents);
  const arrangedPositionByUnitId = new Map<string, XYPosition>();

  arrangedComponents.forEach((component, index) => {
    const offset = componentOffsets[index] || { x: 0, y: 0 };
    component.positions.forEach((position, unitId) => {
      arrangedPositionByUnitId.set(unitId, {
        x: position.x + offset.x + arrangeStart.x,
        y: position.y + offset.y + arrangeStart.y
      });
    });
  });

  const nodeById = new Map(snapshot.nodes.map((node) => [node.id, node]));
  const arrangedPositionByNodeId = new Map<string, XYPosition>();
  units.forEach((unit) => {
    const arrangedUnitPosition = arrangedPositionByUnitId.get(unit.id);
    if (!arrangedUnitPosition) {
      return;
    }
    const delta = {
      x: arrangedUnitPosition.x - unit.left,
      y: arrangedUnitPosition.y - unit.top
    };
    unit.nodeIds.forEach((nodeId) => {
      const node = nodeById.get(nodeId);
      if (node) {
        arrangedPositionByNodeId.set(nodeId, {
          x: Math.round(node.position.x + delta.x),
          y: Math.round(node.position.y + delta.y)
        });
      }
    });
  });

  return snapshot.nodes.map((node) => ({
    ...node,
    position: arrangedPositionByNodeId.get(node.id) || node.position
  }));
}
