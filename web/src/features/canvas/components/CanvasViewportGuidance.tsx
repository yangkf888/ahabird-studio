import { AudioLines, Clapperboard, Image, MousePointer2, Type, Video, X } from "lucide-react";
import { useReactFlow, useStore, type XYPosition } from "@xyflow/react";
import { useState } from "react";
import type { CanvasNodeKind } from "../types";

const quickNodes = [
  { kind: "text", label: "文本", icon: Type },
  { kind: "image", label: "图片", icon: Image },
  { kind: "video", label: "视频", icon: Video },
  { kind: "audio", label: "音频", icon: AudioLines },
  { kind: "director", label: "3D导演台", icon: Clapperboard }
] as const;

/** Subscribe only to visibility, so moving the camera doesn't rerender the graph. */
export function CanvasViewportGuidance({ onAddNode }: { onAddNode?: (kind: CanvasNodeKind, position?: XYPosition) => void }) {
  const { fitView, screenToFlowPosition } = useReactFlow();
  const [dismissed, setDismissed] = useState(false);
  const empty = useStore(state => state.nodes.length === 0);
  const outside = useStore(state => {
    if (!state.nodes.length || state.width <= 0 || state.height <= 0) return false;
    const [x, y, zoom] = state.transform;
    for (const node of state.nodeLookup.values()) {
      if (node.hidden) continue;
      const left = node.internals.positionAbsolute.x * zoom + x;
      const top = node.internals.positionAbsolute.y * zoom + y;
      const width = (node.measured.width ?? node.width ?? 320) * zoom;
      const height = (node.measured.height ?? node.height ?? 240) * zoom;
      if (left < state.width && top < state.height && left + width > 0 && top + height > 0) return false;
    }
    return true;
  });
  // A new excursion gets a fresh hint after nodes have been visible again.
  if (!outside && dismissed) setDismissed(false);
  return <>
    {empty && onAddNode ? <div className="canvas-quick-start nodrag nopan" aria-label="画布快速添加">
      <p><MousePointer2 size={20} aria-hidden="true" />双击画布添加节点</p>
      <div className="canvas-quick-start__nodes">{quickNodes.map(({ kind, label, icon: Icon }) =>
        <button type="button" key={kind} aria-label={`添加${label}节点`} onClick={event => {
          // Place the new node in the current view, including after panning an empty canvas.
          const bounds = event.currentTarget.closest(".canvas-stage")?.getBoundingClientRect();
          const position = bounds ? screenToFlowPosition({ x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 }) : undefined;
          onAddNode(kind, position ? { x: position.x - 160, y: position.y - 100 } : undefined);
        }}><span><Icon size={22} strokeWidth={1.6} aria-hidden="true" /></span>{label}</button>
      )}</div>
    </div> : null}
    {outside && !dismissed ? <div className="canvas-viewport-hint nodrag nopan" role="status">
      <span>当前视窗没有节点</span>
      <button type="button" onClick={() => { void fitView({ duration: 250, padding: .25, maxZoom: 1 }); }}>返回节点</button>
      <button type="button" className="canvas-viewport-hint__close" aria-label="关闭视窗提示" onClick={() => setDismissed(true)}><X size={20} /></button>
    </div> : null}
  </>;
}
