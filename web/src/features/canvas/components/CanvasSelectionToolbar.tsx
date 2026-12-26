import { NodeToolbar, Position } from "@xyflow/react";
import { Download, Group } from "lucide-react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";

export interface CanvasSelectionToolbarProps {
  selectedNodeIds: string[];
  onCreateGroup?: () => void;
  onBatchDownload?: (nodeIds: string[]) => void;
  batchDownloading?: boolean;
}

function stopSelectionToolbarEvent(event: ReactMouseEvent<HTMLElement> | ReactPointerEvent<HTMLElement>) {
  event.stopPropagation();
}

export function CanvasSelectionToolbar({
  selectedNodeIds,
  onCreateGroup,
  onBatchDownload,
  batchDownloading = false
}: CanvasSelectionToolbarProps) {
  const copy = (useCatalog("canvas") || defaultCanvasCatalog).selection;
  if ((!onCreateGroup && !onBatchDownload) || selectedNodeIds.length < 2) {
    return null;
  }

  const handleCreateGroup = (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (batchDownloading) {
      return;
    }
    onCreateGroup?.();
  };

  const handleBatchDownload = (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (batchDownloading) {
      return;
    }
    onBatchDownload?.(selectedNodeIds);
  };

  const batchDownloadLabel = batchDownloading ? copy.batchDownloading : copy.batchDownload;

  return (
    <NodeToolbar
      nodeId={selectedNodeIds}
      isVisible
      position={Position.Top}
      align="start"
      offset={10}
      role="toolbar"
      aria-label={copy.ariaLabel}
      className="canvas-selection-toolbar canvas-floating-toolbar nodrag nopan"
      onPointerDown={stopSelectionToolbarEvent}
      onMouseDown={stopSelectionToolbarEvent}
      onClick={stopSelectionToolbarEvent}
    >
      {onCreateGroup ? (
        <button
          type="button"
          className="canvas-selection-toolbar__button canvas-floating-toolbar__button"
          aria-label={copy.createGroup}
          data-canvas-tooltip={copy.createGroup}
          disabled={batchDownloading}
          onClick={handleCreateGroup}
        >
          <Group size={14} aria-hidden="true" />
          <span>{copy.createGroup}</span>
        </button>
      ) : null}
      {onBatchDownload ? (
        <button
          type="button"
          className="canvas-selection-toolbar__button canvas-floating-toolbar__button"
          aria-label={batchDownloadLabel}
          aria-busy={batchDownloading}
          data-canvas-tooltip={batchDownloadLabel}
          disabled={batchDownloading}
          onClick={handleBatchDownload}
        >
          <Download size={14} aria-hidden="true" />
          <span>{batchDownloadLabel}</span>
        </button>
      ) : null}
    </NodeToolbar>
  );
}
