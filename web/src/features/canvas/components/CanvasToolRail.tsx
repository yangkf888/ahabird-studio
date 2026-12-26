import { AudioLines, Clapperboard, Image, Type, Upload, Video } from "lucide-react";
import type { CanvasNodeKind } from "../types";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";
import { CanvasShortcutGuideButton } from "./CanvasShortcutGuideButton";
import { CanvasAgentLauncher, type CanvasAgentControl } from "./CanvasAgentLauncher";

export interface CanvasToolRailProps {
  onAddNode: (kind: CanvasNodeKind) => void;
  onUpload?: () => void;
  agentControl?: CanvasAgentControl;
}

const nodeTools = [
  { kind: "text", icon: Type },
  { kind: "image", icon: Image },
  { kind: "video", icon: Video },
  { kind: "audio", icon: AudioLines },
  { kind: "director", icon: Clapperboard }
] as const;

export function CanvasToolRail({
  onAddNode,
  onUpload,
  agentControl
}: CanvasToolRailProps) {
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const copy = catalog.toolRail;

  const tools = (
    <aside className="canvas-tool-rail" aria-label={copy.ariaLabel}>
      <div className="canvas-tool-rail__tools" role="toolbar">
        {onUpload ? <button type="button" className="canvas-tool-rail__button" onClick={onUpload}
          aria-label={catalog.contextMenu.upload} data-canvas-tooltip={catalog.contextMenu.upload}
          data-canvas-tooltip-placement="top">
          <Upload size={18} strokeWidth={1.7} aria-hidden="true" />
        </button> : null}
        {nodeTools.map(({ kind, icon: Icon }) => (
          <button key={kind} type="button" className="canvas-tool-rail__button"
            onClick={() => onAddNode(kind)} aria-label={catalog.nodeKinds[kind].label}
            data-canvas-tooltip={catalog.nodeKinds[kind].label} data-canvas-tooltip-placement="top">
            <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
          </button>
        ))}
        <CanvasShortcutGuideButton />
      </div>
    </aside>
  );
  return agentControl ? <div className="canvas-bottom-dock">{tools}<CanvasAgentLauncher {...agentControl} /></div> : tools;
}
