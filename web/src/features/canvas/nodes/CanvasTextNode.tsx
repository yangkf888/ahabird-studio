import { memo, useCallback, useContext, useLayoutEffect, useRef, useState, type CSSProperties, type UIEvent } from "react";
import { localizeTaskFailureMessage, taskFailureMessage } from "../../tasks/task-failure";
import { NodeResizeControl, Position, useStore, type NodeProps, type ReactFlowState } from "@xyflow/react";
import { CanvasNodeHandle } from "../components/CanvasNodeHandle";
import { Download, Maximize2, MoveDiagonal2, Type } from "lucide-react";
import type { CanvasPromptEditorRuntime } from "../components/CanvasPromptComposerAnchor";
import { CANVAS_TEXT_BACKGROUNDS, type CanvasNode, type CanvasArtifactReference } from "../types";
import { readCanvasArtifactReference } from "../canvasArtifactReference";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";
import { CanvasArtifactTextExpandedPreview, CanvasManualTextExpandedEditor } from "./CanvasManualTextControls";
import { CanvasBackgroundPicker } from "../components/CanvasBackgroundPicker";
import { CanvasNodeTitle } from "../components/CanvasNodeTitle";
import { CanvasTextOverviewContext } from "../canvasRenderDetailContext";
import { isCanvasTextDetailActive } from "../canvasRenderDetailPolicy";
import "../styles/canvas-text-expanded.css";
import "../styles/canvas-text-note.css";

function stripMarkdownFence(value: string) {
  const trimmed = value.trim();
  const match = trimmed.match(/^```(?:[\w-]+)?\s*\n([\s\S]*?)\n?```$/);
  return match ? match[1].trim() : trimmed;
}

function downloadTextFile(text: string, title: string, fallback: string) {
  const filename = title.trim().replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ") || fallback;
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${filename}.txt`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function CanvasTextNodeContent({ id, data, selected, width, height }: NodeProps<CanvasNode>) {
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const stack = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const savedScroll = useRef({ top: 0, left: 0 });
  const previousOverview = useRef(false);
  const overviewRequested = useContext(CanvasTextOverviewContext);
  const [focused, setFocused] = useState(false);
  const [hasTextSelection, setHasTextSelection] = useState(false);
  // Moving an unselected group member does not make its tiny body readable.
  // Native node dragging selects that node; selected/focused bodies stay full.
  const geometryInteraction = useStore(useCallback((state: ReactFlowState) => Boolean(
    state.nodeLookup.get(id)?.resizing || state.connection.inProgress &&
    (state.connection.fromNode?.id === id || state.connection.toNode?.id === id)
  ), [id]));
  useLayoutEffect(() => {
    const element = stack.current;
    if (!element) return;
    // Keyboard navigation first focuses React Flow's outer wrapper, before any
    // body control. Listen there as well so detail returns before editing.
    const focusRoot = element.closest(".react-flow__node") ?? element;
    const focus = () => setFocused(true);
    const blur = (event: Event) => {
      const next = (event as FocusEvent).relatedTarget;
      if (!(next instanceof Node) || !focusRoot.contains(next)) setFocused(false);
    };
    const selection = () => {
      const value = element.ownerDocument.getSelection();
      let containsSelection = false;
      if (value && !value.isCollapsed) {
        for (let index = 0; index < value.rangeCount; index += 1) {
          if (value.getRangeAt(index).intersectsNode(element)) { containsSelection = true; break; }
        }
      }
      setHasTextSelection(containsSelection);
    };
    focusRoot.addEventListener("focusin", focus);
    focusRoot.addEventListener("focusout", blur);
    element.ownerDocument.addEventListener("selectionchange", selection);
    return () => {
      focusRoot.removeEventListener("focusin", focus);
      focusRoot.removeEventListener("focusout", blur);
      element.ownerDocument.removeEventListener("selectionchange", selection);
    };
  }, [id]);
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const copy = catalog.textNode;
  const runtime = data.__promptEditor as CanvasPromptEditorRuntime | undefined;
  const isManual = data.source === "manual";
  const hasReference = data.artifactReference !== undefined;
  let reference: CanvasArtifactReference | null = null;
  if (hasReference) {
    try { reference = readCanvasArtifactReference(data); } catch { /* A summary never becomes editable body text. */ }
  }
  const rawText = typeof data.outputText === "string" ? data.outputText : String(data.prompt || "");
  const isBusy = data.status === "running" || data.status === "queued";
  const error = data.status === "failed"
    ? localizeTaskFailureMessage(String(data.errorMessage || "")) ||
      (data.errorMessage ? String(data.errorMessage)
        : taskFailureMessage(undefined))
    : "";
  const overview = overviewRequested && (!hasReference || Boolean(reference)) && !isBusy && !error && !isCanvasTextDetailActive({
    selected, editing, expanded, focused, hasTextSelection, connecting: geometryInteraction
  });
  useLayoutEffect(() => {
    const wasOverview = previousOverview.current;
    previousOverview.current = overview;
    // content-visibility may clamp the scroll offset while descendants are
    // skipped. Keep the real body mounted, and restore its last user position.
    const { top, left } = savedScroll.current;
    if (wasOverview && !overview && (top !== 0 || left !== 0) && body.current) {
      // Most overview cards were never scrolled. Even reading their zero offsets
      // here would synchronously lay out every just-restored long manuscript.
      body.current.scrollTop = top;
      body.current.scrollLeft = left;
    }
  }, [overview]);
  const rememberScroll = (event: UIEvent<HTMLDivElement>) => {
    if (!overview) savedScroll.current = { top: event.currentTarget.scrollTop, left: event.currentTarget.scrollLeft };
  };
  const onChange = runtime?.onTextContentChange ?? (isManual ? runtime?.onManualTextChange : undefined);
  const canEdit = Boolean(onChange && !hasReference && !isBusy && !error);
  const canDownload = Boolean(rawText.trim() && !hasReference && !isBusy && !error);
  const preview = isBusy ? copy.running : error || stripMarkdownFence(rawText);
  const background = CANVAS_TEXT_BACKGROUNDS.find(value => value === data.textBackground) ?? "default";
  const showToolbar = Boolean(selected && (typeof data.__quickMenuSelected === "boolean" ? data.__quickMenuSelected : true));
  const parsedZoom = Number(data.__viewportZoom);
  const zoom = Number.isFinite(parsedZoom) && parsedZoom > 0 ? parsedZoom : 1;
  const stackStyle = {
    width: width && width > 0 ? width : 480,
    height: height && height > 0 ? height : 320,
    "--canvas-node-floating-ui-scale": `${1 / zoom}`,
    "--canvas-node-floating-toolbar-top": `${-78 / zoom}px`
  } as CSSProperties;
  const expandLabel = isManual ? copy.expandManualText : copy.expandResult;
  const downloadLabel = isManual ? copy.downloadManualText : copy.downloadResult;

  const startEditing = () => { if (canEdit) setEditing(true); };


  return (
    <div ref={stack} className="canvas-node-stack canvas-node-stack--text" style={stackStyle}
      data-text-background={background} data-canvas-active-editor={editing || expanded || hasTextSelection ? "true" : undefined} tabIndex={-1}>
      <div className="canvas-text-card__title">
        <Type size={14} aria-hidden="true" />
        <h3>
          <CanvasNodeTitle nodeId={id} data={data} />
        </h3>
      </div>
      {showToolbar ? (
        <div role="toolbar" aria-label={copy.actions} className="canvas-text-toolbar nodrag nopan"
          onPointerDown={event => event.stopPropagation()}
          onKeyDown={event => event.stopPropagation()}>
          <CanvasBackgroundPicker value={background} ariaLabel={copy.backgroundAria}
            onChange={runtime?.onTextBackgroundChange ? value => runtime.onTextBackgroundChange?.(id, value) : undefined} />
          <span role="separator" aria-orientation="vertical" />
          <button type="button" aria-label={expandLabel} data-canvas-tooltip={expandLabel}
            disabled={hasReference && (!reference || !runtime?.onReadArtifact)}
            onClick={() => setExpanded(true)}>
            <Maximize2 size={17} aria-hidden="true" />
          </button>
          <button type="button" aria-label={downloadLabel} data-canvas-tooltip={downloadLabel} disabled={!canDownload}
            onClick={() => downloadTextFile(rawText, data.title, catalog.nodeKinds.text.baseTitle)}>
            <Download size={17} aria-hidden="true" />
          </button>
        </div>
      ) : null}
      {/* Artifact previews anchor saved edges without accepting new connections. */}
      <CanvasNodeHandle type="target" position={Position.Left} id="target"
        className={`canvas-node__handle canvas-node__handle--target${hasReference ? " canvas-node__handle--lineage" : ""}`}
        aria-label={hasReference ? undefined : "Connect into text node"} aria-hidden={hasReference ? true : undefined}
        tabIndex={hasReference ? -1 : undefined} isConnectable={hasReference ? false : undefined}
        isConnectableStart={hasReference ? false : undefined} isConnectableEnd={hasReference ? false : undefined} />
      <article role="group" aria-label={copy.nodeAria(data.title)}
        data-text-detail={overview ? "overview" : "full"}
        className={`canvas-node canvas-node--text canvas-node--text-document canvas-text-card${isManual ? " canvas-node--manual-text" : ""}${selected ? " canvas-node--selected" : ""}`}
        onDoubleClick={event => { event.stopPropagation(); startEditing(); }}>
        {hasReference ? (
          <>
            {reference ? <div className="canvas-text-card__summary-header"><span>{copy.summary}</span><span>{copy.fullTextCharacters(reference.characterCount)}</span></div> : null}
            <div ref={body} onScroll={rememberScroll} style={overview ? { contentVisibility: "hidden" } : undefined}
              className="canvas-node__document nopan nowheel" aria-label={copy.resultAria}
              role={reference ? undefined : "alert"} tabIndex={0}>
              {reference ? data.outputText : copy.referenceUnavailable}
            </div>
          </>
        ) : editing && canEdit ? (
          <textarea className="canvas-text-card__editor nodrag nopan nowheel" aria-label={copy.editTextAria}
            value={rawText} placeholder={copy.manualPlaceholder} autoFocus spellCheck
            onPointerDown={event => event.stopPropagation()}
            onChange={event => onChange?.(id, event.target.value)} onBlur={() => setEditing(false)}
            onKeyDown={event => {
              event.stopPropagation();
              if (event.key === "Escape") { event.preventDefault(); setEditing(false); stack.current?.focus(); }
            }} />
        ) : (
          <div ref={body} onScroll={rememberScroll} style={overview ? { contentVisibility: "hidden" } : undefined}
            className={`canvas-node__document nopan nowheel${!preview ? " canvas-text-card__content--empty" : ""}${isBusy ? " canvas-text-card__content--running" : ""}`}
            aria-label={copy.resultAria} tabIndex={0}
            onKeyDown={event => {
              if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); startEditing(); }
            }}>
            {preview || copy.doubleClickToEdit}
          </div>
        )}
        {overview ? <div className={`canvas-text-card__overview${hasReference ? " canvas-text-card__overview--summary" : ""}`} aria-hidden="true"><span /><span /><span /><span /></div> : null}
      </article>
      <CanvasNodeHandle type="source" position={Position.Right} id="source"
        className={`canvas-node__handle canvas-node__handle--source${hasReference ? " canvas-node__handle--lineage" : ""}`}
        aria-label={hasReference ? undefined : "Connect from text node"} aria-hidden={hasReference ? true : undefined}
        tabIndex={hasReference ? -1 : undefined} isConnectable={hasReference ? false : undefined}
        isConnectableStart={hasReference ? false : undefined} isConnectableEnd={hasReference ? false : undefined} />
      {showToolbar ? <NodeResizeControl nodeId={id} position="bottom-right" className="canvas-text-card__resize nodrag nopan"
        minWidth={280} minHeight={200} maxWidth={1200} maxHeight={1400}>
        <MoveDiagonal2 size={13} aria-hidden="true" />
      </NodeResizeControl> : null}
      {expanded && reference && runtime?.onReadArtifact ? <CanvasArtifactTextExpandedPreview
        key={`${reference.artifactId}:${reference.revisionId}`} nodeId={id} copy={copy} title={data.title}
        readContent={runtime.onReadArtifact} onClose={() => setExpanded(false)} /> : null}
      {expanded && !hasReference ? <CanvasManualTextExpandedEditor copy={copy} title={data.title || catalog.nodeKinds.text.baseTitle}
        value={canEdit ? rawText : stripMarkdownFence(rawText)} readOnly={!canEdit}
        onChange={value => onChange?.(id, value)} onClose={() => setExpanded(false)} /> : null}
    </div>
  );
}

// React Flow moves the outer node wrapper; the document body does not use
// position/dragging props and should not repaint its manuscript on every pixel.
export const CanvasTextNode = memo(CanvasTextNodeContent, (previous, next) =>
  previous.id === next.id && previous.data === next.data && previous.selected === next.selected &&
  previous.width === next.width && previous.height === next.height);
