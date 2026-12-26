import { useRef, useState } from "react";
import type { CanvasNodeData } from "../types";
import type { CanvasPromptEditorRuntime } from "./CanvasPromptComposerAnchor";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";
import "../styles/canvas-node-title.css";

/** A node's display name is editable without changing its content or provenance. */
export function CanvasNodeTitle({ nodeId, data, displayTitle = data.title }: {
  nodeId: string; data: CanvasNodeData; displayTitle?: string;
}) {
  const copy = (useCatalog("canvas") || defaultCanvasCatalog).textNode;
  const runtime = data.__promptEditor as CanvasPromptEditorRuntime | undefined;
  const onChange = runtime?.onNodeTitleChange ?? (data.kind === "text" ? runtime?.onTextTitleChange : undefined);
  const canRename = Boolean(onChange && data.artifactReference === undefined);
  const [draft, setDraft] = useState<string | null>(null);
  const committed = useRef(false);
  const composing = useRef(false);
  const label = copy.renameAria(displayTitle);
  const start = () => {
    if (!canRename) return;
    committed.current = false;
    setDraft(displayTitle);
  };
  const finish = (save: boolean) => {
    if (committed.current) return;
    committed.current = true;
    const title = Array.from((draft ?? "").trim()).slice(0, 200).join("");
    if (save && title && title !== displayTitle) onChange?.(nodeId, title);
    setDraft(null);
  };

  return draft === null ? (
    <button type="button" className="canvas-node-title" aria-label={label} title={displayTitle}
      onDoubleClick={event => { event.stopPropagation(); start(); }}
      onKeyDown={event => {
        if (event.key === "Enter" && canRename) { event.preventDefault(); event.stopPropagation(); start(); }
      }}>{displayTitle}</button>
  ) : (
    <input className="canvas-node-title canvas-node-title--input nodrag nopan" aria-label={label} value={draft} autoFocus
      onFocus={event => event.currentTarget.select()}
      onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}
      onDoubleClick={event => event.stopPropagation()}
      onChange={event => setDraft(event.target.value)} onBlur={() => finish(true)}
      onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
      onKeyDown={event => {
        event.stopPropagation();
        if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key === "Enter") { event.preventDefault(); finish(true); }
        if (event.key === "Escape") { event.preventDefault(); finish(false); }
      }} />
  );
}
