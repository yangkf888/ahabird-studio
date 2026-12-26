import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Copy, Download, Pencil, Play, Ungroup } from "lucide-react";
import { applyNodeChanges, type NodePositionChange, type Viewport, type XYPosition } from "@xyflow/react";
import type { CanvasViewPreviewStore } from "../canvasViewPreviewStore";
import { createCanvasGroupFrameResolver } from "../canvasGroups";
import { CANVAS_TEXT_BACKGROUNDS, type CanvasGroup, type CanvasSnapshot, type CanvasTextBackground } from "../types";
import { CanvasGroupNameDialog } from "./CanvasGroupNameDialog";
import { CanvasBackgroundPicker } from "./CanvasBackgroundPicker";
import { CanvasGroupToolbar } from "./CanvasGroupToolbar";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";

const noGroups: CanvasGroup[] = [];
const groupViewportOverscan = 240;
const noPositionChanges: NodePositionChange[] = [];
const readNoPositionChanges = () => noPositionChanges;
const noPreviewSubscription = () => () => {};

export interface CanvasGroupLayerProps {
  snapshot: CanvasSnapshot;
  previewStore?: CanvasViewPreviewStore<NodePositionChange[]>;
  viewport: Viewport;
  getViewport?: () => Viewport;
  viewportMoving?: boolean;
  selectedGroupId: string | null;
  onGroupSelect: (groupId: string) => void;
  onGroupDragStart?: () => void;
  onGroupMove: (groupId: string, delta: XYPosition) => void;
  onGroupRename: (groupId: string, title: string) => void;
  onGroupBackgroundChange?: (groupId: string, background: CanvasTextBackground) => void;
  onGroupUngroup: (groupId: string) => void;
  onGroupCopy: (groupId: string) => void;
  onGroupRun: (groupId: string) => void;
  onGroupBatchDownload: (groupId: string) => void;
  batchDownloading?: boolean;
  overlayRoot?: HTMLElement | null;
}

function stopGroupButtonPointer(event: ReactPointerEvent<HTMLButtonElement>) {
  event.stopPropagation();
}

function getStagePopoverStyle(
  frame: { x: number; y: number },
  viewport: Viewport
): CSSProperties {
  const zoom = viewport.zoom || 1;

  return {
    left: frame.x * zoom + viewport.x,
    top: frame.y * zoom + viewport.y + 8
  };
}

function renderGroupOverlay(content: ReactNode, overlayRoot?: HTMLElement | null) {
  return overlayRoot ? createPortal(content, overlayRoot) : content;
}

export function CanvasGroupLayer({
  snapshot: documentSnapshot,
  previewStore,
  viewport,
  getViewport,
  viewportMoving,
  selectedGroupId,
  onGroupSelect,
  onGroupDragStart,
  onGroupMove,
  onGroupRename,
  onGroupBackgroundChange,
  onGroupUngroup,
  onGroupCopy,
  onGroupRun,
  onGroupBatchDownload,
  batchDownloading = false,
  overlayRoot
}: CanvasGroupLayerProps) {
  const positions = useSyncExternalStore(previewStore?.subscribe ?? noPreviewSubscription,
    previewStore?.getSnapshot ?? readNoPositionChanges, previewStore?.getSnapshot ?? readNoPositionChanges);
  const snapshot = useMemo(() => positions.length ? { ...documentSnapshot, nodes: applyNodeChanges(positions, documentSnapshot.nodes) }
    : documentSnapshot, [documentSnapshot, positions]);
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const copy = catalog.groupLayer;
  const groups = snapshot.groups || noGroups;
  const [getGroupFrame] = useState(() => createCanvasGroupFrameResolver(snapshot.nodes));
  const groupFrames = useMemo(() => {
    getGroupFrame.update(snapshot.nodes, groups);
    return groups.flatMap(group => { const frame = getGroupFrame(group); return frame ? [{ group, frame }] : []; });
  }, [getGroupFrame, snapshot.nodes, groups]);
  const zoom = viewport.zoom || 1;
  const [renamingGroup, setRenamingGroup] = useState<{ id: string; title: string } | null>(null);
  const [draggingGroupId, setDraggingGroupId] = useState<string | null>(null);
  const [stageSize, setStageSize] = useState<{ width: number; height: number } | null>(null);
  const [liveVisibility, setLiveVisibility] = useState<{
    calculate: (live: Viewport) => Set<string> | null; basis: Viewport; ids: Set<string> | null;
  } | null>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDrag.current?.(), []);
  useEffect(() => { if (draggingGroupId && !groups.some(group => group.id === draggingGroupId)) stopDrag.current?.(); }, [draggingGroupId, groups]);

  useLayoutEffect(() => {
    const measure = () => {
      const bounds = overlayRoot?.getBoundingClientRect();
      const next = bounds && bounds.width > 0 && bounds.height > 0 ? { width: bounds.width, height: bounds.height } : null;
      setStageSize(current => current?.width === next?.width && current?.height === next?.height ? current : next);
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (overlayRoot) observer?.observe(overlayRoot);
    window.addEventListener("resize", measure);
    return () => { observer?.disconnect(); window.removeEventListener("resize", measure); };
  }, [overlayRoot]);
  const calculateVisibleGroups = useCallback((live: Viewport) => {
    if (!stageSize) return null;
    const next = new Set<string>();
    for (const { group, frame } of groupFrames) {
      const left = frame.x * live.zoom + live.x, right = (frame.x + frame.width) * live.zoom + live.x;
      // Include the inverse-scaled group header as well as a screen-space margin.
      const top = frame.y * live.zoom + live.y - 80, bottom = (frame.y + frame.height) * live.zoom + live.y;
      if (right >= -groupViewportOverscan && left <= stageSize.width + groupViewportOverscan &&
        bottom >= -groupViewportOverscan && top <= stageSize.height + groupViewportOverscan) next.add(group.id);
    }
    return next;
  }, [groupFrames, stageSize]);
  const settledVisibility = useMemo(() => calculateVisibleGroups(viewport), [calculateVisibleGroups, viewport]);
  const visibleGroups = viewportMoving && liveVisibility?.calculate === calculateVisibleGroups && liveVisibility.basis === viewport
    ? liveVisibility.ids : settledVisibility;
  useEffect(() => {
    if (!viewportMoving || !getViewport) return;
    let frame = 0;
    const follow = () => {
      const ids = calculateVisibleGroups(getViewport());
      setLiveVisibility(current => current?.calculate === calculateVisibleGroups && current.basis === viewport &&
        (current.ids === ids || current.ids && ids && current.ids.size === ids.size && [...ids].every(id => current.ids!.has(id)))
        ? current : { calculate: calculateVisibleGroups, basis: viewport, ids });
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [getViewport, calculateVisibleGroups, viewportMoving, viewport]);

  const handlePointerDown = (groupId: string, event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    stopDrag.current?.();
    onGroupDragStart?.();
    setDraggingGroupId(groupId);
    if (selectedGroupId !== groupId) {
      setRenamingGroup(null);
    }
    onGroupSelect(groupId);
    const dragZoom = getViewport?.().zoom || zoom;

    let lastClientX = event.clientX;
    let lastClientY = event.clientY;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const delta = {
        x: (moveEvent.clientX - lastClientX) / dragZoom,
        y: (moveEvent.clientY - lastClientY) / dragZoom
      };
      lastClientX = moveEvent.clientX;
      lastClientY = moveEvent.clientY;
      if (delta.x !== 0 || delta.y !== 0) {
        onGroupMove(groupId, delta);
      }
    };

    const handlePointerUp = () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
      window.removeEventListener("blur", handlePointerUp);
      stopDrag.current = null;
      setDraggingGroupId(null);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    window.addEventListener("blur", handlePointerUp);
    stopDrag.current = handlePointerUp;
  };

  const openRenameDialog = (groupId: string, title: string) => {
    setRenamingGroup({ id: groupId, title });
  };

  const handleRenameSubmit = (groupId: string, title: string) => {
    onGroupRename(groupId, title);
    setRenamingGroup(null);
  };

  return (
    <>
      {groupFrames.map(({ group, frame: memberFrame }) => {
        if (visibleGroups && !visibleGroups.has(group.id) && group.id !== selectedGroupId && group.id !== draggingGroupId && group.id !== renamingGroup?.id) return null;
        // Node titles sit above their cards in screen pixels. Reserve a separate
        // name row at every zoom without moving members or changing domain bounds.
        const headerInset = (32 + Math.max(0, 40 - 32 * zoom)) / zoom;
        const frame = { ...memberFrame, y: memberFrame.y - headerInset, height: memberFrame.height + headerInset };
        const background = CANVAS_TEXT_BACKGROUNDS.find(value => value === group.background) ?? "default";
        const groupFrameStyle = {
          left: frame.x,
          top: frame.y,
          width: frame.width,
          height: frame.height,
          "--canvas-group-floating-ui-scale": `${1 / zoom}`,
          "--canvas-group-floating-toolbar-top": `${-54 / zoom}px`
        } as CSSProperties;

        return (
          <div
            key={group.id}
            className="canvas-group-frame"
            data-group-background={background}
            style={groupFrameStyle}
            aria-label={copy.frameAria(group.title)}
            onPointerDown={(event) => handlePointerDown(group.id, event)}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="canvas-group-frame__header"
              onDoubleClick={event => { event.stopPropagation(); onGroupSelect(group.id); openRenameDialog(group.id, group.title); }}>
              <span className="canvas-group-frame__title" title={group.title}>{group.title}</span>
            </div>
            {selectedGroupId === group.id ? (
              <CanvasGroupToolbar frame={frame} viewport={viewport} overlayRoot={overlayRoot}
                getViewport={getViewport} viewportMoving={viewportMoving}
                label={copy.toolbarAria(group.title)}
                onPointerDown={(event) => handlePointerDown(group.id, event)}
              >
                <button
                  type="button"
                  className="canvas-group-frame__shortcut canvas-floating-toolbar__button"
                  aria-label={copy.runAria(group.title)}
                  data-canvas-tooltip={copy.runGroup}
                  onPointerDown={stopGroupButtonPointer}
                  onClick={() => onGroupRun(group.id)}
                >
                  <Play size={14} aria-hidden="true" />
                  <span>{copy.run}</span>
                </button>
                <CanvasBackgroundPicker value={background} ariaLabel="设置分组背景色" label="背景"
                  buttonClassName="canvas-group-frame__shortcut canvas-floating-toolbar__button"
                  onChange={onGroupBackgroundChange ? value => onGroupBackgroundChange(group.id, value) : undefined} />
                <button
                  type="button"
                  className="canvas-group-frame__shortcut canvas-floating-toolbar__button"
                  aria-label={copy.renameAria(group.title)}
                  data-canvas-tooltip={copy.renameGroup}
                  onPointerDown={stopGroupButtonPointer}
                  onClick={() => openRenameDialog(group.id, group.title)}
                >
                  <Pencil size={14} aria-hidden="true" />
                  <span>{copy.rename}</span>
                </button>
                <button
                  type="button"
                  className="canvas-group-frame__shortcut canvas-floating-toolbar__button"
                  aria-label={copy.copyAria(group.title)}
                  data-canvas-tooltip={copy.copyGroup}
                  onPointerDown={stopGroupButtonPointer}
                  onClick={() => onGroupCopy(group.id)}
                >
                  <Copy size={14} aria-hidden="true" />
                  <span>{copy.copy}</span>
                </button>
                <button
                  type="button"
                  className="canvas-group-frame__shortcut canvas-floating-toolbar__button"
                  aria-label={batchDownloading ? `${copy.batchDownloading} ${group.title}` : copy.batchDownloadAria(group.title)}
                  aria-busy={batchDownloading}
                  data-canvas-tooltip={batchDownloading ? copy.batchDownloading : copy.batchDownload}
                  disabled={batchDownloading}
                  onPointerDown={stopGroupButtonPointer}
                  onClick={() => {
                    if (!batchDownloading) {
                      onGroupBatchDownload(group.id);
                    }
                  }}
                >
                  <Download size={14} aria-hidden="true" />
                  <span>{batchDownloading ? copy.batchDownloading : copy.batchDownload}</span>
                </button>
                <button
                  type="button"
                  className="canvas-group-frame__shortcut canvas-floating-toolbar__button"
                  aria-label={copy.ungroupAria(group.title)}
                  data-canvas-tooltip={copy.ungroup}
                  onPointerDown={stopGroupButtonPointer}
                  onClick={() => onGroupUngroup(group.id)}
                >
                  <Ungroup size={14} aria-hidden="true" />
                  <span>{copy.ungroup}</span>
                </button>
              </CanvasGroupToolbar>
            ) : null}
            {selectedGroupId === group.id && renamingGroup?.id === group.id
              ? renderGroupOverlay(
                  <CanvasGroupNameDialog
                    title={copy.renameGroup}
                    initialValue={renamingGroup.title}
                    variant="popover"
                    className={overlayRoot ? "canvas-group-name-dialog--stage-popover" : ""}
                    style={overlayRoot ? getStagePopoverStyle(frame, viewport) : undefined}
                    onSubmit={(title) => handleRenameSubmit(group.id, title)}
                    onCancel={() => setRenamingGroup(null)}
                  />,
                  overlayRoot
                )
              : null}
          </div>
        );
      })}
    </>
  );
}
