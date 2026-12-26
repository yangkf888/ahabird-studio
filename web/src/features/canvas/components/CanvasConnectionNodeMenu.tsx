import {
  AudioLines,
  FileText,
  ImagePlus,
  Video,
  type LucideIcon
} from "lucide-react";
import type { XYPosition } from "@xyflow/react";
import type { CanvasNodeKind } from "../types";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";

type CanvasConnectionNodeMenuItem = {
  kind: CanvasNodeKind;
  icon: LucideIcon;
};

const connectionNodeMenuItems: CanvasConnectionNodeMenuItem[] = [
  { kind: "text", icon: FileText },
  { kind: "image", icon: ImagePlus },
  { kind: "video", icon: Video },
  { kind: "audio", icon: AudioLines }
];

function isQuickTargetEnabled(sourceKind: CanvasNodeKind | null | undefined, targetKind: CanvasNodeKind) {
  if (sourceKind === "text") {
    return targetKind === "text" || targetKind === "image" || targetKind === "video" || targetKind === "audio";
  }
  if (sourceKind === "image") {
    return targetKind === "text" || targetKind === "image" || targetKind === "video";
  }
  if (sourceKind === "video") {
    return targetKind === "text" || targetKind === "video";
  }
  if (sourceKind === "audio") {
    return targetKind === "video";
  }
  return false;
}

export interface CanvasConnectionNodeMenuProps {
  position: XYPosition;
  sourceKind?: CanvasNodeKind | null;
  onAddNode: (kind: CanvasNodeKind) => void;
}

export function CanvasConnectionNodeMenu({
  position,
  sourceKind,
  onAddNode
}: CanvasConnectionNodeMenuProps) {
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const copy = catalog.connectionMenu;
  return (
    <div
      role="menu"
      aria-label={copy.ariaLabel}
      className="canvas-connection-node-menu"
      style={{ left: position.x, top: position.y }}
      onContextMenu={(event) => event.preventDefault()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="canvas-connection-node-menu__title">{copy.title}</div>
      <div className="canvas-connection-node-menu__list">
        {connectionNodeMenuItems.map((item) => {
          const Icon = item.icon;
          const disabled = !isQuickTargetEnabled(sourceKind, item.kind);

          return (
            <button
              key={item.kind}
              type="button"
              role="menuitem"
              className="canvas-connection-node-menu__item"
              disabled={disabled}
              onClick={() => onAddNode(item.kind)}
            >
              <span className="canvas-connection-node-menu__icon" aria-hidden="true">
                <Icon size={18} />
              </span>
              <span>{catalog.nodeKinds[item.kind].label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
