import { useId } from "react";
import { CanvasBirdSprite } from "./CanvasBirdSprite";
import { useCanvasAgentHint } from "./useCanvasAgentHint";
import "../styles/canvas-agent-launcher.css";

export type CanvasAgentControl = { open: boolean; onOpen: () => void };

export function CanvasAgentLauncher({ open, onOpen }: CanvasAgentControl) {
  const hintId = useId();
  const { automaticHint, interactionPaused, pageVisible } = useCanvasAgentHint(open);

  return <div className="canvas-agent-launcher-wrap" data-open={open} data-greeting={automaticHint && !open}
    data-hint-paused={interactionPaused || !pageVisible} data-motion-paused={!pageVisible}>
    <span id={hintId} className="canvas-agent-launcher__hint" aria-hidden="true">我在这里，随时帮你创作</span>
    <button type="button" className="project-agent-panel__toggle canvas-agent-launcher"
      aria-label="灵光鸟" aria-expanded={open} aria-controls="canvas-project-agent"
      onClick={() => { if (!open) onOpen(); }}>
      <span className="canvas-agent-launcher__bird" aria-hidden="true">
        <CanvasBirdSprite />
      </span>
    </button>
  </div>;
}
