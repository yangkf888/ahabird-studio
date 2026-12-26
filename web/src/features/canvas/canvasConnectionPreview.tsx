import {
  Position,
  getBezierPath,
  type ConnectionLineComponentProps,
  type XYPosition
} from "@xyflow/react";
import { getCanvasConnectionSourceNodeIds } from "./canvasConnections";
import type { CanvasNode, CanvasNodeKind } from "./types";

const connectionPreviewLinePadding = 96;
const defaultConnectionPreviewNodeSizeByKind = {
  text: { width: 266, height: 190 },
  image: { width: 380, height: 214 },
  video: { width: 380, height: 214 },
  audio: { width: 300, height: 150 },
  director: { width: 320, height: 250 },
  generation: { width: 188, height: 112 },
  task: { width: 188, height: 112 },
  output: { width: 188, height: 112 }
} satisfies Record<CanvasNodeKind, { width: number; height: number }>;

export type CanvasConnectionPreview = {
  sourceNodeId: string;
  sourcePosition: XYPosition;
  targetPosition: XYPosition;
};

export type CanvasConnectionPreviewSource = {
  nodeId: string;
  position: XYPosition;
};

function readPositiveCanvasNodeDimension(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function getCanvasNodeSourceHandlePosition(node: CanvasNode): XYPosition {
  const fallback = defaultConnectionPreviewNodeSizeByKind[node.data.kind];
  const width =
    readPositiveCanvasNodeDimension(node.width) ||
    readPositiveCanvasNodeDimension(node.initialWidth) ||
    readPositiveCanvasNodeDimension(node.measured?.width) ||
    fallback.width;
  const height =
    readPositiveCanvasNodeDimension(node.height) ||
    readPositiveCanvasNodeDimension(node.initialHeight) ||
    readPositiveCanvasNodeDimension(node.measured?.height) ||
    fallback.height;

  return {
    x: node.position.x + width,
    y: node.position.y + height / 2
  };
}

export function getCanvasConnectionPreviewSources(
  nodes: CanvasNode[],
  sourceNodeId: string,
  selectedNodeIds: string[],
  sourcePosition: XYPosition
): CanvasConnectionPreviewSource[] {
  const sourceNodeIds = getCanvasConnectionSourceNodeIds(
    { source: sourceNodeId },
    selectedNodeIds
  );

  return sourceNodeIds.flatMap((nodeId) => {
    if (nodeId === sourceNodeId) {
      return [{ nodeId, position: sourcePosition }];
    }
    const node = nodes.find((item) => item.id === nodeId);
    return node
      ? [{ nodeId, position: getCanvasNodeSourceHandlePosition(node) }]
      : [];
  });
}

export function getConnectionPreviewLineGeometry(preview: CanvasConnectionPreview) {
  const left = Math.min(preview.sourcePosition.x, preview.targetPosition.x) - connectionPreviewLinePadding;
  const top = Math.min(preview.sourcePosition.y, preview.targetPosition.y) - connectionPreviewLinePadding;
  const width = Math.abs(preview.targetPosition.x - preview.sourcePosition.x) + connectionPreviewLinePadding * 2;
  const height = Math.abs(preview.targetPosition.y - preview.sourcePosition.y) + connectionPreviewLinePadding * 2;
  const source = {
    x: preview.sourcePosition.x - left,
    y: preview.sourcePosition.y - top
  };
  const target = {
    x: preview.targetPosition.x - left,
    y: preview.targetPosition.y - top
  };
  const direction = target.x >= source.x ? 1 : -1;
  const controlOffset = Math.max(80, Math.abs(target.x - source.x) * 0.45);
  const sourceControlX = source.x + controlOffset * direction;
  const targetControlX = target.x - controlOffset * direction;

  return {
    style: { left, top, width, height },
    path: `M ${source.x} ${source.y} C ${sourceControlX} ${source.y}, ${targetControlX} ${target.y}, ${target.x} ${target.y}`
  };
}

export function CanvasConnectionPreviewLine({ preview }: { preview: CanvasConnectionPreview }) {
  const geometry = getConnectionPreviewLineGeometry(preview);

  return (
    <svg className="canvas-connection-preview-line" style={geometry.style} aria-hidden="true">
      <path d={geometry.path} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

type CanvasMultiConnectionLineProps = ConnectionLineComponentProps<CanvasNode> & {
  nodes: CanvasNode[];
  selectedNodeIds: string[];
};

export function CanvasMultiConnectionLine({
  connectionLineStyle,
  fromNode,
  fromPosition,
  fromX,
  fromY,
  nodes,
  selectedNodeIds,
  toPosition,
  toX,
  toY
}: CanvasMultiConnectionLineProps) {
  const sources = getCanvasConnectionPreviewSources(
    nodes,
    fromNode.id,
    selectedNodeIds,
    { x: fromX, y: fromY }
  );

  return (
    <>
      {sources.map((source) => {
        const [path] = getBezierPath({
          sourceX: source.position.x,
          sourceY: source.position.y,
          sourcePosition: source.nodeId === fromNode.id ? fromPosition : Position.Right,
          targetX: toX,
          targetY: toY,
          targetPosition: toPosition
        });

        return (
          <path
            key={source.nodeId}
            d={path}
            fill="none"
            className="react-flow__connection-path"
            style={connectionLineStyle}
          />
        );
      })}
    </>
  );
}
