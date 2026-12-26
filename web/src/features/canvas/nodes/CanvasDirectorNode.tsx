import { Box, Camera, Image as ImageIcon, Maximize2 } from "lucide-react";
import { Position, type NodeProps } from "@xyflow/react";
import { CanvasNodeHandle } from "../components/CanvasNodeHandle";
import type { CanvasNode } from "../types";
import { CanvasNodeTitle } from "../components/CanvasNodeTitle";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";

type DirectorDeskRuntime = {
  onOpen: (nodeId: string) => void;
};

export function CanvasDirectorNode({ id, data, selected }: NodeProps<CanvasNode>) {
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const copy = catalog.directorDesk.node;
  const runtime = data.__directorDesk as DirectorDeskRuntime | undefined;
  const hasProject = Boolean(data.directorProject);
  const hasPanorama = Boolean(String(data.referenceImageUrl || "").trim());
  const captureCount = Math.max(0, Number(data.directorCaptureCount || 0));

  return (
    <div className="canvas-node-stack">
      <CanvasNodeHandle
        className="canvas-node__handle canvas-node__handle--target"
        type="target"
        position={Position.Left}
        id="target"
      />
      <article className={`canvas-node canvas-node--director${selected ? " canvas-node--selected" : ""}`}>
        <div className="canvas-director-node__eyebrow">
          <Camera size={14} aria-hidden="true" />
          <span>{copy.eyebrow}</span>
        </div>
        <div className="canvas-director-node__hero" aria-hidden="true">
          <span className="canvas-director-node__stage-grid" />
          <Box size={32} />
          <Camera className="canvas-director-node__camera" size={24} />
        </div>
        <div className="canvas-director-node__content">
          <strong><CanvasNodeTitle nodeId={id} data={data} displayTitle={String(data.title || copy.defaultTitle)} /></strong>
          <div className="canvas-director-node__status">
            <span>{hasProject ? copy.sceneSaved : copy.newScene}</span>
            {hasPanorama ? <span><ImageIcon size={11} /> {copy.backgroundConnected}</span> : null}
            {captureCount > 0 ? <span>{copy.captures(captureCount)}</span> : null}
          </div>
          <button
            type="button"
            className="nodrag nopan"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => runtime?.onOpen(id)}
          >
            <Maximize2 size={14} aria-hidden="true" />
            {copy.open}
          </button>
        </div>
      </article>
      <CanvasNodeHandle
        className="canvas-node__handle canvas-node__handle--source"
        type="source"
        position={Position.Right}
        id="source"
      />
    </div>
  );
}
