import { Eye, EyeOff, LayoutGrid, LocateFixed, Magnet, Map } from "lucide-react";
import { useEffect } from "react";
import { useReactFlow, useStore, type ReactFlowState } from "@xyflow/react";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";
import { isCanvasShortcutTextTarget } from "../canvasWorkspaceHelpers";

const canvasKeyboardPanStep = 80;
const selectZoomPercentage = (state: ReactFlowState) => Math.round(state.transform[2] * 100);

export interface CanvasViewportControlsProps {
  showMiniMap: boolean;
  snapEnabled: boolean;
  connectionsHidden: boolean;
  onToggleMiniMap: () => void;
  onToggleSnap: () => void;
  onToggleConnections: () => void;
  onArrange: () => void;
}

export function CanvasViewportControls({
  showMiniMap,
  snapEnabled,
  connectionsHidden,
  onToggleMiniMap,
  onToggleSnap,
  onToggleConnections,
  onArrange
}: CanvasViewportControlsProps) {
  const copy = (useCatalog("canvas") || defaultCanvasCatalog).viewport;
  const { fitView, getViewport, setViewport, zoomIn, zoomOut } = useReactFlow();
  const zoomPercentage = useStore(selectZoomPercentage);
  const zoomLabel = `${zoomPercentage}%`;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        isCanvasShortcutTextTarget(event.target)
      ) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === "q") {
        event.preventDefault();
        void zoomOut();
        return;
      }
      if (key === "e") {
        event.preventDefault();
        void zoomIn();
        return;
      }

      const offset = {
        w: { x: 0, y: -canvasKeyboardPanStep },
        s: { x: 0, y: canvasKeyboardPanStep },
        a: { x: -canvasKeyboardPanStep, y: 0 },
        d: { x: canvasKeyboardPanStep, y: 0 }
      }[key];
      if (!offset) {
        return;
      }

      const viewport = getViewport();
      event.preventDefault();
      void setViewport({
        x: viewport.x + offset.x,
        y: viewport.y + offset.y,
        zoom: viewport.zoom
      });
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [getViewport, setViewport, zoomIn, zoomOut]);


  return (
    <div className="canvas-viewport-controls" aria-label={copy.ariaLabel}>
      <button
        type="button"
        className="canvas-viewport-controls__button"
        onClick={() => {
          void fitView({ padding: 0.24 });
        }}
        aria-label={copy.fit}
        data-canvas-tooltip={copy.fit}
      >
        <LocateFixed size={15} />
      </button>
      <button
        type="button"
        className={`canvas-viewport-controls__button${showMiniMap ? " canvas-viewport-controls__button--active" : ""}`}
        onClick={onToggleMiniMap}
        aria-label={showMiniMap ? copy.hideMiniMap : copy.showMiniMap}
        aria-pressed={showMiniMap}
        data-canvas-tooltip={showMiniMap ? copy.hideMiniMap : copy.showMiniMap}
      >
        <Map size={15} />
      </button>
      <button
        type="button"
        className={`canvas-viewport-controls__button${connectionsHidden ? " canvas-viewport-controls__button--active" : ""}`}
        onClick={onToggleConnections}
        aria-label={connectionsHidden ? copy.showConnections : copy.hideConnections}
        aria-pressed={connectionsHidden}
        data-canvas-tooltip={connectionsHidden ? copy.showConnections : copy.hideConnections}
      >
        {connectionsHidden ? <Eye size={15} aria-hidden="true" /> : <EyeOff size={15} aria-hidden="true" />}
      </button>
      <button
        type="button"
        className="canvas-viewport-controls__button"
        onClick={onToggleSnap}
        aria-label={snapEnabled ? copy.disableSnap : copy.enableSnap}
        aria-pressed={snapEnabled}
        data-canvas-tooltip={snapEnabled ? copy.disableSnap : copy.enableSnap}
      >
        <Magnet size={16} strokeWidth={1.8} aria-hidden="true">
          {!snapEnabled && <path d="m3 3 18 18" />}
        </Magnet>
      </button>
      <button
        type="button"
        className="canvas-viewport-controls__button"
        onClick={onArrange}
        aria-label={copy.arrange}
        data-canvas-tooltip={copy.arrange}
      >
        <LayoutGrid size={15} />
      </button>
      <span className="canvas-viewport-controls__zoom">{zoomLabel}</span>
    </div>
  );
}
