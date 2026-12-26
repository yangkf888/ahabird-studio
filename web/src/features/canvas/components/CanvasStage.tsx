import { CanvasAdaptiveBackground } from "./CanvasAdaptiveBackground";
import type { CanvasAudioShortcutRuntime } from "../canvasAudioShortcuts";
import { CanvasViewportGuidance } from "./CanvasViewportGuidance";
import { CanvasTextOverviewContext } from "../canvasRenderDetailContext";
import { CanvasVideoOverviewContext } from "../canvasVideoOverviewContext";
import { CanvasVideoPrewarmContext } from "../canvasVideoPrewarmContext";
import { createCanvasVideoPrewarm, type CanvasVideoPrewarm } from "../canvasVideoPrewarm";
import { cancelCanvasVideoHover } from "../canvasVideoHover";
import { resolveCanvasTextOverviewAtZoom, resolveCanvasVideoOverviewAtZoom } from "../canvasRenderDetailPolicy";
import type { CanvasDocumentChangeSet } from "../canvasDocumentOperations";
import { getCanvasNodeDependencyToken } from "../canvasGraphIndex";
import { CanvasRuntimeMediaContext, createCanvasRuntimeMediaStore } from "../canvasRuntimeMediaStore";
import { createCanvasViewPreviewStore, type CanvasViewPreviewStore } from "../canvasViewPreviewStore";
import type { CanvasSkillAction } from "../canvas-agent-skill";
import {
  BaseEdge,
  ConnectionLineType,
  EdgeLabelRenderer,
  MiniMap,
  PanOnScrollMode,
  Position,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  ViewportPortal,
  applyNodeChanges,
  getBezierPath,
  useReactFlow,
  useStoreApi,
  type Connection,
  type ConnectionLineComponentProps,
  type EdgeChange,
  type EdgeProps,
  type EdgeRemoveChange,
  type EdgeTypes,
  type FinalConnectionState,
  type IsValidConnection,
  type NodeChange,
  type NodePositionChange,
  type NodeTypes,
  type OnConnectStartParams,
  type OnSelectionChangeParams,
  type Viewport,
  type XYPosition
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Scissors } from "lucide-react";
import { useUiTheme } from "../../../app/ui/UiPreferencesProvider";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";
import {
  createContext,
  useCallback,
  useContext,
  useImperativeHandle,
  type Ref,
  useEffect, useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type SetStateAction
} from "react";
import type { CanvasEdge, CanvasMediaType, CanvasNode, CanvasNodeKind, CanvasSnapshot, CanvasTextBackground } from "../types";
import type { CanvasPanoramaCapture } from "./CanvasPanoramaViewer";
import {
  arrangeCanvasSnapshot,
  createCanvasAlignmentResolver,
  type CanvasAlignmentGuide
} from "../canvasAlignment";
import {
  applyCanvasEdgeChanges,
  connectCanvasNodesFromSelection,
  getCanvasTextSourceMedia,
  isCanvasSelectionConnectionValid,
  getCanvasSelectionConnectionError,
  type CanvasConnectionOptions
} from "../canvasConnections";
import {
  buildCanvasImageReferenceOriginalUrls,
  buildCanvasReferenceDurationSecondsBySlot,
  buildCanvasReferenceOriginalUrlsBySlot
} from "../canvasImageReferences";
import {
  copyCanvasGroup,
  reconcileCanvasGroups,
  renameCanvasGroup,
  setCanvasGroupBackground,
  ungroupCanvasGroup
} from "../canvasGroups";
import type {
  CanvasImageCropImageDimensions,
  CanvasImageMarkupImageDimensions,
  CanvasImageMarkupRect,
  CanvasImageMarkupStroke,
  CanvasImageMarkupText,
  CanvasImageShortcutAction,
  CanvasImageShortcutActionId
} from "../canvasImageShortcuts";
import type { CanvasImageCropRegion } from "../canvasImageCrop";
import { CanvasGenerationNode } from "../nodes/CanvasGenerationNode";
import { CanvasMediaNode } from "../nodes/CanvasMediaNode";
import { CanvasOutputNode } from "../nodes/CanvasOutputNode";
import { CanvasTaskNode } from "../nodes/CanvasTaskNode";
import { CanvasTextNode } from "../nodes/CanvasTextNode";
import { CanvasDirectorNode } from "../nodes/CanvasDirectorNode";
import type {
  CanvasPromptComposerConfig,
  CanvasPromptEditorRuntime
} from "./CanvasPromptComposerAnchor";
import type { CanvasPromptComposerParameters } from "./CanvasPromptComposer";
import type { CanvasVideoShortcutActionId } from "../canvasVideoShortcuts";
import type { GenerationVideoMediaSlot as CanvasVideoMediaSlot } from "../../generation-composer/modelProfiles";
import { CanvasGroupLayer } from "./CanvasGroupLayer";
import { CanvasEdgeLightTrail } from "./CanvasEdgeLightTrail";
import { CANVAS_EDGE_LIGHT_TRAIL_SLICE_COUNT, getCanvasEdgeLightTrailSliceCount } from "../canvasEdgeLightTrail";
import { useCanvasDragPreview } from "../hooks/useCanvasDragPreview";
import { useCanvasEventHandlers } from "../hooks/useCanvasEventHandlers";
import { isCanvasShortcutTextTarget } from "../canvasWorkspaceHelpers";
import { applyCanvasNodeChanges } from "../canvasNodeChanges";
import { useCanvasNodeRetention } from "../hooks/useCanvasNodeRetention";
import { createCanvasRuntimeProjection } from "../canvasRuntimeProjection";
import { useCanvasSelectionPreview } from "../hooks/useCanvasSelectionPreview";
import { CanvasSelectionToolbar } from "./CanvasSelectionToolbar";
import { CanvasViewportControls } from "./CanvasViewportControls";
import {
  CanvasConnectionPreviewLine,
  CanvasMultiConnectionLine,
  getCanvasConnectionPreviewSources,
  type CanvasConnectionPreview
} from "../canvasConnectionPreview";
export { getFlowViewportPosition } from "../canvasViewportGeometry";
export {
  getCanvasConnectionPreviewSources,
  getConnectionPreviewLineGeometry
} from "../canvasConnectionPreview";

const nodeTypes = {
  text: CanvasTextNode,
  image: CanvasMediaNode,
  video: CanvasMediaNode,
  audio: CanvasMediaNode,
  director: CanvasDirectorNode,
  generation: CanvasGenerationNode,
  task: CanvasTaskNode,
  output: CanvasOutputNode
} satisfies NodeTypes;

type CanvasEdgeActions = {
  onCutEdge: (edgeId: string) => void;
};

const CanvasEdgeActionsContext = createContext<CanvasEdgeActions | null>(null);
type CanvasEdgeEffectsMode = "enabled" | "paused" | "disabled";
const CanvasEdgeEffectsContext = createContext<CanvasEdgeEffectsMode>("enabled");
const CanvasEdgeSliceCountContext = createContext(CANVAS_EDGE_LIGHT_TRAIL_SLICE_COUNT);
const CanvasSettledZoomContext = createContext(1);
const emptySelectedNodeIds: string[] = [];

const edgeTypes = {
  canvasBezier: CanvasReferenceEdge
} satisfies EdgeTypes;

const reactFlowProOptions = { hideAttribution: true };
const canvasConnectionLineStyle = {
  stroke: "rgba(168, 184, 204, 0.78)",
  strokeWidth: 1.8
};

export interface CanvasStageProps {
  backgroundHost?: HTMLElement | null;
  locateNodeRef?: Ref<(nodeId: string) => void>;
  agentFocus?: { assetId?: string; nodeId?: string; groupId?: string; nonce: number } | null;
  fitAgentContent?: boolean;
  snapshot: CanvasSnapshot;
  promptEditor?: CanvasPromptEditor | null;
  onSnapshotChange: (update: SetStateAction<CanvasSnapshot>, changes?: CanvasDocumentChangeSet) => void;
  onCloseContextMenu: () => void;
  onOpenContextMenu: (request: CanvasContextMenuRequest) => void;
  onAddNode?: (kind: CanvasNodeKind, position?: XYPosition) => void;
  onOpenConnectionNodeMenu?: (request: CanvasConnectionNodeMenuRequest) => void;
  onSelectedNodeIdChange: (nodeId: string | null) => void;
  onAgentReferenceSelectionChange?: (nodeId: string | null) => void;
  selectedNodeIds?: string[];
  onSelectedNodeIdsChange?: (nodeIds: string[]) => void;
  onCreateGroup?: () => void;
  onGroupRun?: (groupId: string) => void;
  onBatchDownloadNodes?: (nodeIds: string[]) => void;
  batchDownloading?: boolean;
  onReplaceMediaNode?: (nodeId: string, mediaType: CanvasMediaType) => void;
  onRefreshMediaNode?: (nodeId: string) => void;
  onPreviewMedia?: (request: CanvasMediaPreviewRequest) => void;
  onDownloadMediaNode?: (nodeId: string) => Promise<void>;
  onPanoramaCapture?: (sourceNodeId: string, captures: CanvasPanoramaCapture[]) => void;
  onOpenDirectorDesk?: (nodeId: string) => void;
  imageShortcuts?: CanvasImageShortcutRuntime | null;
  videoShortcuts?: CanvasVideoShortcutRuntime | null;
  audioShortcuts?: CanvasAudioShortcutRuntime | null;
  connectionOptions?: CanvasConnectionOptions;
  connectionPreview?: CanvasConnectionPreview | null;
  onViewportChange?: (viewport: Viewport) => void;
}

export type CanvasMediaPreviewRequest = {
  url: string;
  downloadUrl?: string;
  mediaType: CanvasMediaType;
  title: string;
  cropRegion?: CanvasImageCropRegion;
  viewMode?: "standard" | "panorama";
  panoramaCaptureMode?: "current" | "cardinal";
  sourceNodeId?: string;
};

export type CanvasPromptEditor = {
  onRefreshReferencePreview?: CanvasPromptEditorRuntime["onRefreshReferencePreview"];
  mentionSuggestions?: CanvasPromptEditorRuntime["mentionSuggestions"];
  getMentionSuggestions?: CanvasPromptEditorRuntime["getMentionSuggestions"];
  mentionScopeKey?: string;
  onMentionSelect?: CanvasPromptEditorRuntime["onMentionSelect"];
  onReadArtifact?: (nodeId: string) => Promise<{ title: string; text: string }>;
  onArtifactReferenceBlocked?: () => void;
  onSkillSelect?: (nodeId: string, action: CanvasSkillAction) => void;
  dockToWorkspace?: boolean;
  selectedNodeId: string | null;
  getConfig: (kind: CanvasNodeKind, node: CanvasNode) => CanvasPromptComposerConfig | null;
  onPromptChange: (nodeId: string, prompt: string) => void;
  onManualTextChange?: (nodeId: string, text: string) => void;
  onTextContentChange?: (nodeId: string, text: string) => void;
  onTextBackgroundChange?: (nodeId: string, background: CanvasTextBackground) => void;
  onTextTitleChange?: (nodeId: string, title: string) => void;
  onNodeTitleChange?: (nodeId: string, title: string) => void;
  onParameterChange?: (nodeId: string, patch: Partial<CanvasPromptComposerParameters>) => void;
  onPromptSubmit?: (nodeId: string) => void;
  onManualTextCreate?: (nodeId: string) => void;
  onReferenceImageRemove?: (nodeId: string, imageUrl?: string) => void;
  onReferenceImageReorder?: (nodeId: string, orderedUrls: string[]) => void;
  onSelectSpeechSample?: (nodeId: string) => void;
  beforeCreateSpeechVoice?: () => Promise<boolean>;
  speechScopeKey?: string;
  onReferenceMediaRemove?: (nodeId: string, slot: CanvasVideoMediaSlot, url?: string) => void;
  onReferenceMediaReorder?: (
    nodeId: string,
    slot: CanvasVideoMediaSlot,
    orderedUrls: string[]
  ) => void;
  canSubmit?: (kind: CanvasNodeKind, node: CanvasNode) => boolean;
  isSubmitting?: (nodeId: string) => boolean;
  token?: string | null;
  modelCatalogEnabled?: boolean;
  modelCatalogStatus?: "idle" | "loading" | "ready" | "error";
  v2ImagePromptOnly?: boolean;
};

export type CanvasImageShortcutRuntime = {
  getActions: (node: CanvasNode) => CanvasImageShortcutAction[];
  onAction: (nodeId: string, actionId: CanvasImageShortcutActionId) => void;
  onCrop?: (nodeId: string) => void;
  onGridSplit?: (nodeId: string, rows: number, cols: number) => void;
  isCropActive?: (node: CanvasNode) => boolean;
  onCropSave?: (
    nodeId: string,
    cropRegion: CanvasImageCropRegion,
    croppedImageUrl?: string,
    imageDimensions?: CanvasImageCropImageDimensions
  ) => void;
  onCropCancel?: (nodeId: string) => void;
  isMarkupActive?: (node: CanvasNode) => boolean;
  onMarkupSave?: (
    nodeId: string,
    strokes: CanvasImageMarkupStroke[],
    annotatedImageUrl?: string,
    imageDimensions?: CanvasImageMarkupImageDimensions,
    rects?: CanvasImageMarkupRect[],
    texts?: CanvasImageMarkupText[]
  ) => void;
  onMarkupCancel?: (nodeId: string) => void;
};

export type CanvasVideoShortcutRuntime = {
  canExtractFrames: (node: CanvasNode) => boolean;
  canSeparateAudio: (node: CanvasNode) => boolean;
  onExtractFrames: (nodeId: string) => void;
  onSeparateAudio: (nodeId: string) => void;
  getSubmittingAction?: (node: CanvasNode) => CanvasVideoShortcutActionId | null;
};

export interface CanvasContextMenuRequest {
  flowPosition: XYPosition;
  screenPosition: XYPosition;
  mode?: "add" | "actions" | "node";
  nodeId?: string;
  nodeIds?: string[];
}

export interface CanvasConnectionNodeMenuRequest extends CanvasContextMenuRequest {
  sourceNodeId: string;
  sourceHandle?: string | null;
  sourcePosition: XYPosition;
}

function getCanvasEdgeClassName(className: string | undefined, active: boolean) {
  const classNames = String(className || "")
    .split(/\s+/)
    .filter((item) => item && item !== "canvas-edge--node-active");

  for (const required of ["canvas-edge", "canvas-edge--reference", "canvas-edge--bezier"]) {
    if (!classNames.includes(required)) classNames.push(required);
  }

  if (active) {
    classNames.push("canvas-edge--node-active");
  }

  return classNames.join(" ");
}

export function getCanvasRuntimeEdges(edges: CanvasEdge[], selectedNodeIds: string | readonly string[] | null,
  nodes: readonly CanvasNode[] = []): CanvasEdge[] {
  const activeNodeIds = new Set(typeof selectedNodeIds === "string" ? [selectedNodeIds] : selectedNodeIds ?? []);
  for (const node of nodes) if (node.selected) activeNodeIds.add(node.id);
  return edges.map((edge) => {
    if (!edge.data?.canvasConnection && edge.type !== "canvasBezier") {
      return edge;
    }

    const active = activeNodeIds.has(edge.source) || activeNodeIds.has(edge.target);

    return {
      ...edge,
      type: "canvasBezier",
      className: getCanvasEdgeClassName(`${edge.className || ""}${edge.id.startsWith("storyboard-edge-")
        ? " canvas-edge--narrative-import" : ""}`, active),
      data: {
        ...edge.data,
        active
      }
    };
  });
}

/** Node text updates cannot change edge geometry or selected-node membership.
 * Retain one projection per Stage so typing does not republish every Flow edge. */
function createCanvasRuntimeEdgeProjection() {
  let previousEdges: CanvasEdge[] | undefined;
  let previousSelection = new Set<string>();
  let previousProjection: CanvasEdge[] = [];
  return (edges: CanvasEdge[], selectedIds: readonly string[], nodes: readonly CanvasNode[]) => {
    const selection = new Set(selectedIds);
    for (const node of nodes) if (node.selected) selection.add(node.id);
    if (previousEdges === edges && selection.size === previousSelection.size &&
      [...selection].every(id => previousSelection.has(id))) return previousProjection;
    const projected = getCanvasRuntimeEdges(edges, [...selection]);
    previousEdges = edges;
    previousSelection = selection;
    previousProjection = projected;
    return projected;
  };
}

export function getCanvasEdgeCutViewportScale(viewportZoom: number) {
  const normalizedZoom = Number.isFinite(viewportZoom) && viewportZoom > 0 ? viewportZoom : 1;
  return 1 / normalizedZoom;
}

// Flow connects to the outer edge of each unscaled 1px handle.
const CANVAS_EDGE_HANDLE_RADIUS = .5;

export function getCanvasEdgeNodeBoundaryPoint(
  point: XYPosition,
  position: Position
): XYPosition {
  const offset = CANVAS_EDGE_HANDLE_RADIUS;

  switch (position) {
    case Position.Left:
      return { x: point.x + offset, y: point.y };
    case Position.Right:
      return { x: point.x - offset, y: point.y };
    case Position.Top:
      return { x: point.x, y: point.y + offset };
    case Position.Bottom:
      return { x: point.x, y: point.y - offset };
  }
}

function getCanvasEdgeFlowStyle(edgeId: string): CSSProperties {
  // Stable phases keep connected edges from moving in lockstep or restarting on selection.
  let hash = 2166136261;
  for (const character of edgeId) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  const seed = hash >>> 0;
  return {
    "--canvas-edge-travel-duration": `${6.4 + (seed % 17) / 10}s`,
    "--canvas-edge-travel-delay": `${-((seed >>> 8) % 8000) / 1000}s`,
    "--canvas-edge-spectrum-duration": `${28 + (seed % 9)}s`,
    "--canvas-edge-spectrum-delay": `${-((seed >>> 4) % 32000) / 1000}s`
  } as CSSProperties;
}

export function CanvasReferenceEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerStart,
  markerEnd,
  selected,
  data,
  style
}: EdgeProps<CanvasEdge>) {
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const edgeActions = useContext(CanvasEdgeActionsContext);
  const effectsMode = useContext(CanvasEdgeEffectsContext);
  const showEffects = effectsMode === "enabled";
  const sliceCount = useContext(CanvasEdgeSliceCountContext);
  const viewportZoom = useContext(CanvasSettledZoomContext);
  const sourceBoundary = getCanvasEdgeNodeBoundaryPoint(
    { x: sourceX, y: sourceY },
    sourcePosition
  );
  const targetBoundary = getCanvasEdgeNodeBoundaryPoint(
    { x: targetX, y: targetY },
    targetPosition
  );
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX: sourceBoundary.x,
    sourceY: sourceBoundary.y,
    targetX: targetBoundary.x,
    targetY: targetBoundary.y,
    sourcePosition,
    targetPosition,
    curvature: 0.36
  });
  const isActive = Boolean(data?.active);
  const flowStyle = useMemo(() => getCanvasEdgeFlowStyle(id), [id]);
  const showCutAction = Boolean(selected);
  const cutActionScale = getCanvasEdgeCutViewportScale(viewportZoom);

  const handleCutClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    edgeActions?.onCutEdge(id);
  };

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerStart={markerStart}
        markerEnd={markerEnd}
        className="canvas-edge__base"
        style={style}
        interactionWidth={18}
      />
      {isActive && effectsMode !== "disabled" ? <g className="canvas-edge__signals"
        style={{ ...flowStyle, visibility: showEffects ? undefined : "hidden",
          "--canvas-edge-play-state": showEffects ? "running" : "paused" } as CSSProperties}
        aria-hidden="true" pointerEvents="none">
        <CanvasEdgeLightTrail enabled={showEffects} sliceCount={sliceCount} path={edgePath} zoom={viewportZoom} active={isActive}
          fallbackLength={Math.hypot(targetBoundary.x - sourceBoundary.x, targetBoundary.y - sourceBoundary.y)} />
      </g> : null}
      {showCutAction ? (
        <EdgeLabelRenderer>
          <div
            className="canvas-edge-cut-anchor nodrag nopan"
            style={{
              transform: `translate(${labelX}px, ${labelY}px) scale(${cutActionScale})`
            }}
          >
            <button
              type="button"
              className="canvas-edge-cut nodrag nopan"
              aria-label={catalog.viewport.cutConnection}
              data-canvas-tooltip={catalog.viewport.cutConnection}
              onClick={handleCutClick}
              onMouseDown={(event) => event.stopPropagation()}
            >
              <Scissors size={20} aria-hidden="true" />
            </button>
          </div>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}

function getConnectionEventScreenPosition(event: MouseEvent | TouchEvent): XYPosition | null {
  if ("changedTouches" in event) {
    const touch = event.changedTouches[0];
    return touch ? { x: touch.clientX, y: touch.clientY } : null;
  }

  return { x: event.clientX, y: event.clientY };
}

function isUnmodifiedPrimaryCanvasEvent(event: ReactMouseEvent): boolean {
  return event.button === 0 && !event.defaultPrevented &&
    !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey;
}

function isPlainPrimaryCanvasClick(event: ReactMouseEvent): boolean {
  return event.type === "click" && event.detail === 1 && isUnmodifiedPrimaryCanvasEvent(event);
}

function isPlainCanvasPaneClick(event: ReactMouseEvent): boolean {
  // With selectionOnDrag, React Flow sends a stationary pane release through
  // onPaneClick as pointerup (detail=0), and filters out marquee releases first.
  return isPlainPrimaryCanvasClick(event) ||
    event.type === "pointerup" && event.detail === 0 && isUnmodifiedPrimaryCanvasEvent(event);
}

function isCanvasNodeBodyClick(event: ReactMouseEvent): boolean {
  if (!(event.target instanceof Element)) return false;
  const control = event.target.closest(
    'button, input, textarea, select, option, a, label, summary, [tabindex]:not([tabindex="-1"]), ' +
    '[contenteditable]:not([contenteditable="false"]), ' +
    '[role="button"], [role="link"], [role="textbox"], [role="combobox"], ' +
    '[role="checkbox"], [role="radio"], [role="switch"], [role="slider"], ' +
    '[role="spinbutton"], [role="menuitem"], [role="tab"], [role="option"], ' +
    'video[controls], audio[controls], .react-flow__handle, .react-flow__resize-control, .nodrag, .nopan'
  );
  // React Flow's node wrapper may itself be focusable or expose a button role.
  // Only controls inside that wrapper count as a separate node interaction.
  return !control || control === event.currentTarget || !event.currentTarget.contains(control);
}

function CanvasAlignmentGuides({ store }: { store: CanvasViewPreviewStore<CanvasAlignmentGuide[]> }) {
  const guides = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return <>{guides.map(guide => <div key={guide.orientation}
    className={`canvas-alignment-guide canvas-alignment-guide--${guide.orientation}`} aria-hidden="true"
    style={guide.orientation === "vertical" ? { left: guide.position, top: guide.start, height: Math.max(1, guide.end - guide.start) }
      : { left: guide.start, top: guide.position, width: Math.max(1, guide.end - guide.start) }} />)}</>;
}

function CanvasStageInner({
  backgroundHost,
  agentFocus,
  fitAgentContent,
  snapshot,
  promptEditor,
  locateNodeRef,
  onSnapshotChange,
  onCloseContextMenu,
  onOpenContextMenu,
  onAddNode,
  onOpenConnectionNodeMenu,
  onSelectedNodeIdChange,
  onAgentReferenceSelectionChange,
  selectedNodeIds = emptySelectedNodeIds,
  onSelectedNodeIdsChange,
  onCreateGroup,
  onGroupRun,
  onBatchDownloadNodes,
  batchDownloading = false,
  onReplaceMediaNode,
  onRefreshMediaNode,
  onPreviewMedia,
  onDownloadMediaNode,
  onPanoramaCapture,
  onOpenDirectorDesk,
  imageShortcuts,
  videoShortcuts,
  audioShortcuts,
  connectionOptions,
  connectionPreview,
  onViewportChange
}: CanvasStageProps) {
  const theme = useUiTheme();
  const { screenToFlowPosition, fitView, getViewport } = useReactFlow<CanvasNode>();
  const flowStore = useStoreApi<CanvasNode>();
  const focusedAgentRequest = useRef<number | null>(null);
  const videoPrewarmRef = useRef<CanvasVideoPrewarm | null>(null);
  const videoPrewarmInteractionBlocked = useRef(false);
  const [videoPrewarm, setVideoPrewarm] = useState<CanvasVideoPrewarm | null>(null);
  const fittedAgentContent = useRef(false);
  useEffect(() => {
    const request = agentFocus && focusedAgentRequest.current !== agentFocus.nonce ? agentFocus : null;
    const groupNodeIds = new Set(request?.groupId
      ? snapshot.groups?.find(group => group.id === request.groupId)?.nodeIds ?? [] : []);
    const nodes = request?.groupId ? snapshot.nodes.filter(node => groupNodeIds.has(node.id))
      : request?.nodeId ? snapshot.nodes.filter(node => node.id === request.nodeId)
      : request?.assetId ? snapshot.nodes.filter(node => node.data.assetId === request.assetId) : [];
    if (request && nodes.length === 0) return;
    if (!request && (!fitAgentContent || fittedAgentContent.current || !snapshot.nodes.length)) return;
    let cancelled = false;
    void Promise.resolve(fitView({ ...(nodes.length ? { nodes: nodes.map(node => ({ id: node.id })) } : {}), duration: 250, maxZoom: .9, padding: .3 })).then(fitted => {
      if (!cancelled && fitted) { fittedAgentContent.current = true; if (request) focusedAgentRequest.current = request.nonce; }
    });
    return () => { cancelled = true; };
  }, [agentFocus, snapshot.nodes, snapshot.groups, fitView, fitAgentContent]);
  // React Flow transforms the existing scene during gestures. Rebuild inverse-scaled
  // controls and remeasure handles only at rest, not for every wheel/pointer frame.
  const [viewport, setViewport] = useState(snapshot.viewport);
  const [viewportMoving, setViewportMoving] = useState(false);
  const [textOverview, setTextOverview] = useState(() => resolveCanvasTextOverviewAtZoom(snapshot.viewport.zoom));
  const [videoOverview, setVideoOverview] = useState(() => resolveCanvasVideoOverviewAtZoom(snapshot.viewport.zoom));
  const viewportMovingRef = useRef(false);
  const textOverviewRef = useRef(textOverview);
  const videoOverviewRef = useRef(videoOverview);
  const updateTextOverview = useCallback((zoom: number, moving = false) => {
    // A pinch can cross the readable range and return in the same gesture.
    // Recreate manuscript layout only after the final zoom has settled.
    const overview = moving && textOverviewRef.current || resolveCanvasTextOverviewAtZoom(zoom, textOverviewRef.current);
    if (overview !== textOverviewRef.current) { textOverviewRef.current = overview; setTextOverview(overview); }
  }, []);
  const updateVideoOverview = useCallback((zoom: number) => {
    const overview = resolveCanvasVideoOverviewAtZoom(zoom, videoOverviewRef.current);
    if (overview !== videoOverviewRef.current) { videoOverviewRef.current = overview; setVideoOverview(overview); }
  }, []);
  const viewportIdleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleViewport = useCallback((next: Viewport) => {
    if (viewportIdleTimer.current !== null) clearTimeout(viewportIdleTimer.current);
    viewportIdleTimer.current = null;
    viewportMovingRef.current = false;
    updateTextOverview(next.zoom);
    updateVideoOverview(next.zoom);
    // Start/end may be batched with no final React state change. Restore the
    // manager synchronously as well as through the rendered interaction flags.
    videoPrewarmRef.current?.setBlocked(videoOverviewRef.current || videoPrewarmInteractionBlocked.current);
    setViewport(current => {
      // Wheel/pinch math can return .2999999999999997 for the same .3 scale.
      // Preserve settled metadata per field so neutral gestures and ordinary
      // pans do not invalidate every runtime node and its measured handles.
      const settled = {
        x: Math.abs(current.x - next.x) < .001 ? current.x : next.x,
        y: Math.abs(current.y - next.y) < .001 ? current.y : next.y,
        zoom: Math.abs(current.zoom - next.zoom) < .000001 ? current.zoom : next.zoom
      };
      return current.x === settled.x && current.y === settled.y && current.zoom === settled.zoom ? current : settled;
    });
    setViewportMoving(false);
  }, [updateTextOverview, updateVideoOverview]);
  const handleViewportMove = useCallback((_event?: MouseEvent | TouchEvent | null, next?: Viewport) => {
    videoPrewarmRef.current?.setBlocked(true);
    cancelCanvasVideoHover(document);
    const live = next ?? getViewport();
    updateTextOverview(live.zoom, true);
    updateVideoOverview(live.zoom);
    if (!viewportMovingRef.current) { viewportMovingRef.current = true; setViewportMoving(true); }
    if (viewportIdleTimer.current !== null) clearTimeout(viewportIdleTimer.current);
    // A lone scroll event may only emit start. Pinch/end events also arrive late.
    viewportIdleTimer.current = setTimeout(() => settleViewport(getViewport()), 180);
  }, [getViewport, settleViewport, updateTextOverview, updateVideoOverview]);
  const handleViewportEnd = useCallback((_event: MouseEvent | TouchEvent | null, next: Viewport) => {
    cancelCanvasVideoHover(document);
    const live = getViewport();
    // The library delays wheel-end notifications; an older gesture may end after a new one starts.
    if (live.x === next.x && live.y === next.y && live.zoom === next.zoom) settleViewport(live);
  }, [getViewport, settleViewport]);
  useEffect(() => {
    const finish = () => settleViewport(getViewport());
    window.addEventListener("blur", finish);
    window.addEventListener("pointercancel", finish);
    return () => {
      window.removeEventListener("blur", finish); window.removeEventListener("pointercancel", finish);
      if (viewportIdleTimer.current !== null) clearTimeout(viewportIdleTimer.current);
    };
  }, [getViewport, settleViewport]);
  const [stageElement, setStageElement] = useState<HTMLDivElement | null>(null);
  const handleStageElement = useCallback((element: HTMLDivElement | null) => {
    videoPrewarmRef.current?.dispose();
    const manager = element ? createCanvasVideoPrewarm(element) : null;
    videoPrewarmRef.current = manager;
    setVideoPrewarm(manager);
    setStageElement(element);
  }, []);
  const retainNodeInstances = useCanvasNodeRetention(snapshot.nodes, selectedNodeIds, promptEditor?.selectedNodeId, stageElement);
  const connectionStartRef = useRef<OnConnectStartParams | null>(null);
  const suppressNextPaneClickRef = useRef(false);
  const [isMiddlePanning, setIsMiddlePanning] = useState(false);
  const [isSpacePanReady, setIsSpacePanReady] = useState(false);
  const [isSpacePanning, setIsSpacePanning] = useState(false);
  const [showMiniMap, setShowMiniMap] = useState(false);
  const [connectionsHidden, setConnectionsHidden] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [alignmentGuideStore] = useState(() => createCanvasViewPreviewStore<CanvasAlignmentGuide[]>([]));
  const setAlignmentGuides = useCallback((update: SetStateAction<CanvasAlignmentGuide[]>) => {
    alignmentGuideStore.publish(typeof update === "function" ? update(alignmentGuideStore.getSnapshot()) : update);
  }, [alignmentGuideStore]);
  const resolveAlignment = useMemo(() => createCanvasAlignmentResolver(snapshot.nodes), [snapshot.nodes]);
  const prepareDragChanges = useCallback((changes: NodePositionChange[]) => {
    let guides: CanvasAlignmentGuide[] = [];
    const prepared = changes.map(change => {
      if (!snapEnabled || changes.length > 1 || !change.position) return change;
      const result = resolveAlignment(change.id, change.position);
      if (change.dragging) guides = result.guides;
      return { ...change, position: result.position, positionAbsolute: result.position };
    });
    setAlignmentGuides(current => current.length === guides.length && current.every((guide, index) => {
      const next = guides[index];
      return guide.orientation === next.orientation && guide.position === next.position && guide.start === next.start && guide.end === next.end;
    }) ? current : guides);
    return prepared;
  }, [resolveAlignment, snapEnabled, setAlignmentGuides]);
  const writeDragView = useCallback((changes: NodePositionChange[]) => {
    if (!changes.length) return;
    const view = flowStore.getState();
    // Pointer movement within a snap plateau must not rebuild Flow's full
    // node lookup. Still repair a re-projected view and dragging-only changes.
    const effective = changes.filter(change => {
      const node = view.nodeLookup.get(change.id);
      return node && (change.position && (node.position.x !== change.position.x || node.position.y !== change.position.y)
        || change.dragging !== undefined && node.dragging !== change.dragging);
    });
    if (!effective.length) return;
    const affected = new Set(effective.map(change => change.id));
    const nodes = applyNodeChanges(effective, view.nodes).map(node => {
      // Runtime measurements belong to Flow, never the durable document. Keep
      // them when moving a measured view so Flow need not rediscover its handles.
      const measured = affected.has(node.id) && !node.measured ? view.nodeLookup.get(node.id)?.measured : undefined;
      return measured?.width !== undefined && measured.height !== undefined ? { ...node, measured: { ...measured } } : node;
    });
    view.setNodes(nodes);
  }, [flowStore]);
  const dragPreview = useCanvasDragPreview(snapshot, onSnapshotChange, prepareDragChanges, writeDragView);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const commitSelectedNodes = useCallback((ids: string[]) => {
    if (ids.length) setSelectedGroupId(null);
    onSelectedNodeIdsChange?.(ids);
    onSelectedNodeIdChange(ids.length === 1 ? ids[0] : null);
  }, [onSelectedNodeIdChange, onSelectedNodeIdsChange]);
  const selectionPreview = useCanvasSelectionPreview(snapshot, onSnapshotChange, commitSelectedNodes);
  const { finish: finishSelectionPreview, isSelecting: isSelectingPreview } = selectionPreview;
  useLayoutEffect(() => {
    videoPrewarmInteractionBlocked.current = dragPreview.dragging || selectionPreview.selecting;
    videoPrewarm?.setBlocked(viewportMoving || videoOverview || dragPreview.dragging || selectionPreview.selecting);
  }, [videoPrewarm, viewportMoving, videoOverview, dragPreview.dragging, selectionPreview.selecting]);
  const knownGroupIdsRef = useRef(new Set((snapshot.groups || []).map((group) => group.id)));
  const multiConnectionLineComponent = useCallback(
    (props: ConnectionLineComponentProps<CanvasNode>) => (
      <CanvasMultiConnectionLine
        {...props}
        nodes={snapshot.nodes}
        selectedNodeIds={selectedNodeIds}
      />
    ),
    [selectedNodeIds, snapshot.nodes]
  );
  const connectionPreviewSources = useMemo(
    () => connectionPreview
      ? getCanvasConnectionPreviewSources(
          snapshot.nodes,
          connectionPreview.sourceNodeId,
          selectedNodeIds,
          connectionPreview.sourcePosition
        )
      : [],
    [connectionPreview, selectedNodeIds, snapshot.nodes]
  );
  const viewportZoom = viewport.zoom || 1;
  const [projectRuntimeEdges] = useState(createCanvasRuntimeEdgeProjection);
  const runtimeEdges = useMemo(
    () => projectRuntimeEdges(snapshot.edges, selectedNodeIds, snapshot.nodes),
    [projectRuntimeEdges, selectedNodeIds, snapshot.edges, snapshot.nodes]
  );
  const handleCutEdge = useCallback((edgeId: string) => {
    onSnapshotChange((current) =>
      applyCanvasEdgeChanges(current, [{ id: edgeId, type: "remove" } as EdgeRemoveChange]),
      { kind: "content", affectedEdgeIds: [edgeId] }
    );
  }, [onSnapshotChange]);
  const edgeActions = useMemo(() => ({ onCutEdge: handleCutEdge }), [handleCutEdge]);
  const [runtimeProjection] = useState(createCanvasRuntimeProjection);
  const runtimeNodes = useMemo(() => {
    const singleSelectedNodeId =
      selectedNodeIds.length === 1
        ? selectedNodeIds[0]
        : selectedNodeIds.length === 0
          ? promptEditor?.selectedNodeId ?? null
          : null;
    const commonPromptValues = promptEditor ? Object.entries(promptEditor).filter(([key]) =>
      !["selectedNodeId", "mentionSuggestions", "getMentionSuggestions", "mentionScopeKey", "isSubmitting"].includes(key)).flat() : [];
    const commonImageValues = imageShortcuts ? Object.entries(imageShortcuts).filter(([key]) =>
      !["isMarkupActive", "isCropActive"].includes(key)).flat() : [];
    const commonVideoValues = videoShortcuts ? Object.entries(videoShortcuts).filter(([key]) => key !== "getSubmittingAction").flat() : [];
    const promptRuntimeNodes = promptEditor
      ? snapshot.nodes.map((node) => {
          const isSingleSelectedNode = singleSelectedNodeId === node.id;
          const imageMarkupActive =
            imageShortcuts && node.data.kind === "image"
              ? imageShortcuts.isMarkupActive?.(node) ?? false
              : false;
          const imageCropActive =
            imageShortcuts && node.data.kind === "image"
              ? imageShortcuts.isCropActive?.(node) ?? false
              : false;
          const imageEditingActive = imageMarkupActive || imageCropActive;
          const selected = promptEditor.selectedNodeId === node.id;
          const submitting = promptEditor.isSubmitting?.(node.id) ?? false;
          const canSubmit = promptEditor.canSubmit?.(node.data.kind, node) ?? false;
          const videoAction = videoShortcuts?.getSubmittingAction?.(node) ?? null;
          return runtimeProjection.project(node, [getCanvasNodeDependencyToken(snapshot, node),
            viewportZoom, isSingleSelectedNode, selected, submitting, canSubmit, videoAction, imageMarkupActive, imageCropActive,
            ...commonPromptValues, ...(node.data.kind === "image" ? commonImageValues : []),
            ...(node.data.kind === "video" ? commonVideoValues : []),
            node.data.kind === "audio" ? audioShortcuts?.onSave : null,
            node.data.kind === "audio" ? audioShortcuts?.resolveSource : null,
            node.data.kind === "audio" ? audioShortcuts?.scopeKey : null,
            selected ? promptEditor.mentionSuggestions : null, selected ? promptEditor.getMentionSuggestions : null,
            selected ? promptEditor.mentionScopeKey : null,
            onPreviewMedia, onDownloadMediaNode, onReplaceMediaNode, onRefreshMediaNode, onPanoramaCapture], () => {
          const sourceMedia = node.data.kind === "text" ? getCanvasTextSourceMedia(snapshot, node.id) : [];
          const referenceMediaDurationSecondsBySlot =
            buildCanvasReferenceDurationSecondsBySlot(snapshot, node.data);
          const referenceImageOriginalUrls =
            buildCanvasImageReferenceOriginalUrls(snapshot, node.data, node.id);
          const referenceMediaOriginalUrlsBySlot =
            buildCanvasReferenceOriginalUrlsBySlot(snapshot, node.data, node.id);
          return {
            ...node,
            draggable: imageEditingActive ? false : node.draggable,
            connectable: imageEditingActive ? false : node.connectable,
            data: {
              ...node.data,
              __viewportZoom: viewportZoom,
              __quickMenuSelected: isSingleSelectedNode,
              ...(sourceMedia.length > 0
                ? {
                    sourceMedia,
                    sourceMediaNodeIds: sourceMedia.map((item) => item.nodeId)
                  }
                : {}),
              ...(Object.keys(referenceMediaDurationSecondsBySlot).length > 0
                ? { referenceMediaDurationSecondsBySlot }
                : {}),
              ...(referenceImageOriginalUrls.length > 0
                ? { referenceImageOriginalUrls }
                : {}),
              ...(Object.keys(referenceMediaOriginalUrlsBySlot).length > 0
                ? { referenceMediaOriginalUrlsBySlot }
                : {}),
              __mediaPreview: onPreviewMedia || onDownloadMediaNode
                ? {
                    onPreview: onPreviewMedia,
                    onDownload: onDownloadMediaNode
                  }
                : undefined,
              __mediaReplace: onReplaceMediaNode
                ? {
                    onReplace: onReplaceMediaNode
                  }
                : undefined,
              __mediaRefresh: onRefreshMediaNode
                ? {
                    onRefresh: onRefreshMediaNode
                  }
                : undefined,
              __imageShortcuts:
                imageShortcuts && node.data.kind === "image"
                  ? {
                      selected: isSingleSelectedNode,
                      actions: imageShortcuts.getActions(node),
                      onAction: imageShortcuts.onAction,
                      onCrop: imageShortcuts.onCrop,
                      onGridSplit: imageShortcuts.onGridSplit
                  }
                : undefined,
              __audioShortcuts: node.data.kind === "audio" ? audioShortcuts ?? undefined : undefined,
              __panorama: onPanoramaCapture && node.data.panorama720
                ? { onCapture: onPanoramaCapture }
                : undefined,
              __videoShortcuts:
                videoShortcuts && node.data.kind === "video"
                  ? {
                      selected: isSingleSelectedNode,
                      canExtractFrames: videoShortcuts.canExtractFrames(node),
                      canSeparateAudio: videoShortcuts.canSeparateAudio(node),
                      onExtractFrames: videoShortcuts.onExtractFrames,
                      onSeparateAudio: videoShortcuts.onSeparateAudio,
                      submittingAction: videoAction
                    }
                  : undefined,
              __imageCrop:
                imageShortcuts && node.data.kind === "image"
                  ? {
                      active: imageCropActive,
                      onSave: imageShortcuts.onCropSave,
                      onCancel: imageShortcuts.onCropCancel
                    }
                  : undefined,
              __imageMarkup:
                imageShortcuts && node.data.kind === "image"
                  ? {
                      active: imageMarkupActive,
                      onSave: imageShortcuts.onMarkupSave,
                      onCancel: imageShortcuts.onMarkupCancel
                    }
                  : undefined,
              __promptEditor: {
                onRefreshReferencePreview: promptEditor.onRefreshReferencePreview,
                onReadArtifact: promptEditor.onReadArtifact,
                onArtifactReferenceBlocked: promptEditor.onArtifactReferenceBlocked,
                dockToWorkspace: promptEditor.dockToWorkspace,
                selected: promptEditor.selectedNodeId === node.id,
                config: runtimeProjection.getConfig(node, promptEditor.getConfig),
                onPromptChange: promptEditor.onPromptChange,
                mentionSuggestions: promptEditor.selectedNodeId === node.id ? promptEditor.mentionSuggestions : undefined,
                getMentionSuggestions: promptEditor.selectedNodeId === node.id ? promptEditor.getMentionSuggestions : undefined,
                mentionScopeKey: promptEditor.selectedNodeId === node.id ? promptEditor.mentionScopeKey : undefined,
                onMentionSelect: promptEditor.onMentionSelect,
                onManualTextChange: promptEditor.onManualTextChange,
                onTextContentChange: promptEditor.onTextContentChange,
                onTextBackgroundChange: promptEditor.onTextBackgroundChange,
                onTextTitleChange: promptEditor.onTextTitleChange,
                onNodeTitleChange: promptEditor.onNodeTitleChange,
                onParameterChange: promptEditor.onParameterChange,
                onPromptSubmit: promptEditor.onPromptSubmit,
                onManualTextCreate: promptEditor.onManualTextCreate,
                onReferenceImageRemove: promptEditor.onReferenceImageRemove,
                onReferenceImageReorder: promptEditor.onReferenceImageReorder,
                onSelectSpeechSample: promptEditor.onSelectSpeechSample,
                beforeCreateSpeechVoice: promptEditor.beforeCreateSpeechVoice,
                speechScopeKey: promptEditor.speechScopeKey,
                onReferenceMediaRemove: promptEditor.onReferenceMediaRemove,
                onReferenceMediaReorder: promptEditor.onReferenceMediaReorder,
                canSubmit,
                submitting,
                viewportZoom,
                token: promptEditor.token ?? null,
                modelCatalogEnabled: promptEditor.modelCatalogEnabled !== false,
                modelCatalogStatus: promptEditor.modelCatalogStatus,
                v2ImagePromptOnly: promptEditor.v2ImagePromptOnly,
                onSkillSelect: promptEditor.onSkillSelect
              } satisfies CanvasPromptEditorRuntime
            }
          };
          });
        })
      : snapshot.nodes.map((node) => runtimeProjection.project(node, [viewportZoom, singleSelectedNodeId === node.id,
          node.data.kind === "audio" ? audioShortcuts?.onSave : null,
          node.data.kind === "audio" ? audioShortcuts?.resolveSource : null,
          node.data.kind === "audio" ? audioShortcuts?.scopeKey : null], () => ({
          ...node,
          data: {
            ...node.data,
            __viewportZoom: viewportZoom,
            __quickMenuSelected: singleSelectedNodeId === node.id,
            __audioShortcuts: node.data.kind === "audio" ? audioShortcuts ?? undefined : undefined
          }
        })));

    return runtimeProjection.reconcile(promptRuntimeNodes.map((node) =>
      node.data.kind === "director"
        ? {
            ...node,
            data: {
              ...node.data,
              __directorDesk: onOpenDirectorDesk ? { onOpen: onOpenDirectorDesk } : undefined
            }
          }
        : node
    ));
  }, [
    runtimeProjection,
    imageShortcuts,
    audioShortcuts,
    onDownloadMediaNode,
    onPreviewMedia,
    onPanoramaCapture,
    onOpenDirectorDesk,
    onRefreshMediaNode,
    onReplaceMediaNode,
    promptEditor,
    selectedNodeIds,
    snapshot,
    videoShortcuts,
    viewportZoom
  ]);
  const [runtimeMediaStore] = useState(() => createCanvasRuntimeMediaStore(runtimeNodes));
  useLayoutEffect(() => { runtimeMediaStore.publish(runtimeNodes); }, [runtimeMediaStore, runtimeNodes]);
  const { applyPreview } = dragPreview;
  const { applyNodes: applySelectionNodes, applyEdges: applySelectionEdges } = selectionPreview;
  const displayNodes = useMemo(() => applySelectionNodes(dragPreview.dragging ? applyPreview(runtimeNodes) : runtimeNodes),
    [applySelectionNodes, applyPreview, runtimeNodes, dragPreview.dragging]);
  useLayoutEffect(() => {
    // A drag returning to its origin has no document update, so controlled props
    // may keep the same array. Explicitly restore the committed view on release.
    const view = flowStore.getState();
    if (!dragPreview.dragging && view.nodes !== displayNodes) view.setNodes(displayNodes);
  }, [dragPreview.dragging, displayNodes, flowStore]);
  const displayEdges = useMemo(() => {
    const edges = applySelectionEdges(runtimeEdges);
    // Keep relationships in the document, but make invisible edges noninteractive.
    return connectionsHidden ? edges.map(edge => ({ ...edge, hidden: true, selected: false, selectable: false })) : edges;
  }, [applySelectionEdges, runtimeEdges, connectionsHidden]);
  // Only visible, selected-node connections allocate animated SVG trails.
  const activeEdgeCount = displayEdges.filter(edge =>
    !edge.hidden && edge.type === "canvasBezier" && edge.data?.active).length;

  const handleNodesChange = (incoming: NodeChange<CanvasNode>[]) => {
    const changes = selectionPreview.filterNodes(incoming);
    if (!changes.length) return;
    // Queue raw pointer updates; snapping, guides and preview run together once per frame.
    const positions = changes.filter((change): change is NodePositionChange => change.type === "position" && typeof change.dragging === "boolean");
    const otherChanges = changes.filter(change => change.type !== "position" || typeof change.dragging !== "boolean");
    if (positions.length) dragPreview.preview(positions);
    if (!otherChanges.length) return;

    onSnapshotChange((current) => applyCanvasNodeChanges(current, otherChanges), { kind: otherChanges.every(change => change.type === "select") ? "interaction"
      : otherChanges.every(change => change.type === "position" || change.type === "dimensions") ? "layout" : "content",
      affectedNodeIds: otherChanges.map(change => "id" in change ? change.id : change.item.id) });
  };

  const handleConnect = (connection: Connection) => {
    onSnapshotChange((current) =>
      connectCanvasNodesFromSelection(current, connection, selectedNodeIds, connectionOptions),
      { kind: "content", affectedNodeIds: [connection.source, connection.target, ...selectedNodeIds] }
    );
  };

  const handleEdgesChange = (incoming: EdgeChange<CanvasEdge>[]) => {
    const changes = selectionPreview.filterEdges(incoming);
    if (!changes.length) return;
    onSnapshotChange((current) => {
      const next = applyCanvasEdgeChanges(current, changes);
      return changes.every(change => change.type === "select") ? next : reconcileCanvasGroups(next);
    }, { kind: changes.every(change => change.type === "select") ? "interaction" : "content",
      affectedEdgeIds: changes.map(change => "id" in change ? change.id : change.item.id) });
  };

  const handleConnectStart = (_event: MouseEvent | TouchEvent, params: OnConnectStartParams) => {
    connectionStartRef.current = params;
  };

  const handleConnectEnd = (event: MouseEvent | TouchEvent, connectionState: FinalConnectionState) => {
    const start = connectionStartRef.current;
    connectionStartRef.current = null;

    if (start?.nodeId && start.handleType === "source" && connectionState.isValid === false &&
      connectionState.toNode && connectionState.toHandle?.type === "target") {
      const error = getCanvasSelectionConnectionError(snapshot, { source: start.nodeId, sourceHandle: start.handleId,
        target: connectionState.toNode.id, targetHandle: connectionState.toHandle.id }, selectedNodeIds, connectionOptions);
      if (error) connectionOptions?.onConnectionRejected?.(error);
      return;
    }

    if (!onOpenConnectionNodeMenu || !start?.nodeId || start.handleType !== "source") {
      return;
    }
    if (connectionState.isValid) {
      return;
    }
    if (!connectionState.from) {
      return;
    }
    if (event.target instanceof Element && event.target.closest(".react-flow__node, .react-flow__handle")) {
      return;
    }

    const screenPosition = getConnectionEventScreenPosition(event);
    if (!screenPosition) {
      return;
    }

    suppressNextPaneClickRef.current = true;
    onOpenConnectionNodeMenu({
      sourceNodeId: start.nodeId,
      sourceHandle: start.handleId,
      sourcePosition: connectionState.from,
      flowPosition: screenToFlowPosition(screenPosition),
      screenPosition
    });
  };

  const isValidConnection: IsValidConnection<CanvasEdge> = (connection) =>
    isCanvasSelectionConnectionValid(snapshot, connection, selectedNodeIds, connectionOptions);

  // ReactFlow also reruns its selection listener when this callback changes.
  // Keep it stable while group selection and controlled node flags reconcile.
  const handleSelectionChange = useCallback(({ nodes }: OnSelectionChangeParams<CanvasNode>) => {
    if (!isSelectingPreview()) commitSelectedNodes(nodes.map(node => node.id));
  }, [commitSelectedNodes, isSelectingPreview]);

  useImperativeHandle(locateNodeRef, () => (nodeId: string) => {
    const view = flowStore.getState();
    if (!view.nodeLookup.has(nodeId)) return;
    setSelectedGroupId(null);
    view.addSelectedNodes([nodeId]);
    commitSelectedNodes([nodeId]);
    void fitView({ nodes: [{ id: nodeId }], duration: 250, maxZoom: .9, padding: .3 });
  }, [flowStore, commitSelectedNodes, fitView]);

  // Flow forwards this command to every memoized NodeWrapper. Camera/selection
  // renders must not invalidate the entire graph's wrapper props.
  const { handleNodeClick, handleNodeContextMenu } = useCanvasEventHandlers({ handleNodeClick: (event: ReactMouseEvent, node: CanvasNode) => {
    // At a zero drag threshold Flow selects on pointer-down. Assistive or
    // programmatic clicks can arrive without that pointer event sequence.
    const view = flowStore.getState();
    if (event.detail === 0 && node.selectable !== false && !view.nodeLookup.get(node.id)?.selected) {
      view.addSelectedNodes([node.id]);
    }
    setSelectedGroupId(null);
    onSelectedNodeIdsChange?.([node.id]);
    onSelectedNodeIdChange(node.id);
    // React Flow suppresses the click following a drag; selection feedback and
    // programmatic focus must never create an Agent reference on their own.
    if (isPlainPrimaryCanvasClick(event) && isCanvasNodeBodyClick(event) &&
      !node.dragging && !isSelectingPreview() && !isSpacePanReady) {
      onAgentReferenceSelectionChange?.(node.id);
    }
  }, handleNodeContextMenu: (event: ReactMouseEvent, node: CanvasNode) => {
    if (isCanvasShortcutTextTarget(event.target)) {
      onCloseContextMenu();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (isSelectingPreview()) finishSelectionPreview();
    const view = flowStore.getState();
    const selected = view.nodes.filter(item => item.selected).map(item => item.id);
    const nodeIds = selected.includes(node.id) ? selected : [node.id];
    if (!selected.includes(node.id)) {
      // Right-click chooses a command target even while Shift is held.
      view.unselectNodesAndEdges();
      view.addSelectedNodes([node.id]);
    }
    setSelectedGroupId(null);
    commitSelectedNodes(nodeIds);
    onOpenContextMenu({
      mode: "node", nodeId: node.id, nodeIds,
      flowPosition: screenToFlowPosition({ x: event.clientX, y: event.clientY }),
      screenPosition: { x: event.clientX, y: event.clientY }
    });
  } });

  const handleToggleSnap = () => {
    setSnapEnabled((current) => !current);
    setAlignmentGuides([]);
  };

  const handleArrangeCanvas = () => {
    setAlignmentGuides([]);
    onSnapshotChange((current) => arrangeCanvasSnapshot(current), { kind: "layout", affectedNodeIds: snapshot.nodes.map(node => node.id) });
  };

  const handleGroupMove = (groupId: string, delta: XYPosition) => {
    dragPreview.moveGroup(groupId, delta);
  };

  const handleGroupSelect = useCallback((groupId: string) => {
    if (isSelectingPreview()) finishSelectionPreview();
    onSnapshotChange(current => {
      const selectedNodes = current.nodes.some(node => node.selected);
      const selectedEdges = current.edges.some(edge => edge.selected);
      if (!selectedNodes && !selectedEdges) return current;
      return { ...current,
        nodes: selectedNodes ? current.nodes.map(node => node.selected ? { ...node, selected: false } : node) : current.nodes,
        edges: selectedEdges ? current.edges.map(edge => edge.selected ? { ...edge, selected: false } : edge) : current.edges };
    });
    setSelectedGroupId(groupId);
    onSelectedNodeIdsChange?.([]);
    onSelectedNodeIdChange(null);
  }, [finishSelectionPreview, isSelectingPreview, onSnapshotChange, onSelectedNodeIdsChange, onSelectedNodeIdChange]);

  const handleGroupRename = (groupId: string, title: string) => {
    onSnapshotChange((current) => renameCanvasGroup(current, groupId, title), { kind: "content", affectedGroupIds: [groupId] });
  };

  const handleGroupBackgroundChange = (groupId: string, background: CanvasTextBackground) => {
    onSnapshotChange((current) => setCanvasGroupBackground(current, groupId, background), { kind: "content", affectedGroupIds: [groupId] });
  };

  const handleGroupUngroup = (groupId: string) => {
    setAlignmentGuides([]);
    setSelectedGroupId((current) => current === groupId ? null : current);
    onSnapshotChange((current) => ungroupCanvasGroup(current, groupId), { kind: "content", affectedGroupIds: [groupId] });
  };

  const handleGroupCopy = (groupId: string) => {
    const group = (snapshot.groups ?? []).find(item => item.id === groupId);
    if (snapshot.nodes.some(node => group?.nodeIds.includes(node.id) && node.data.artifactReference !== undefined)) {
      promptEditor?.onArtifactReferenceBlocked?.(); return;
    }
    setAlignmentGuides([]);
    onSnapshotChange((current) => copyCanvasGroup(current, groupId), { kind: "content", affectedGroupIds: [groupId] });
  };

  const handleGroupBatchDownload = (groupId: string) => {
    const group = (snapshot.groups || []).find((item) => item.id === groupId);
    if (!group) {
      return;
    }

    onBatchDownloadNodes?.(group.nodeIds);
  };

  const handlePaneContextMenu = (event: ReactMouseEvent | MouseEvent) => {
    event.preventDefault();
    onOpenContextMenu({
      flowPosition: screenToFlowPosition({ x: event.clientX, y: event.clientY }),
      screenPosition: { x: event.clientX, y: event.clientY },
      mode: "actions"
    });
  };

  const handlePaneClick = (event: ReactMouseEvent) => {
    if (suppressNextPaneClickRef.current) {
      suppressNextPaneClickRef.current = false;
      return;
    }
    setSelectedGroupId(null);
    onCloseContextMenu();
    if (isPlainCanvasPaneClick(event) && event.target === event.currentTarget &&
      !isSelectingPreview() && !isSpacePanReady) {
      onAgentReferenceSelectionChange?.(null);
    }
  };

  const handleStageMouseDownCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.button === 1) {
      setIsMiddlePanning(true);
    }
    if (event.button === 0 && isSpacePanReady) {
      setIsSpacePanning(true);
    }
  };

  const handleStageMouseUpCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.button === 1) {
      setIsMiddlePanning(false);
    }
    if (event.button === 0) {
      setIsSpacePanning(false);
    }
  };

  const handleStageClickCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!(event.target instanceof Element)) {
      return;
    }
    if (event.target.closest(".canvas-group-frame, .canvas-group-frame__toolbar, .canvas-text-palette")) {
      return;
    }

    if (event.target.closest(".react-flow__pane")) {
      if (suppressNextPaneClickRef.current) {
        return;
      }
      setSelectedGroupId(null);
      onCloseContextMenu();
    }
  };

  useEffect(() => {
    const groups = snapshot.groups || [];
    const nextGroupIds = new Set(groups.map((group) => group.id));
    const createdGroup = groups.find((group) => !knownGroupIdsRef.current.has(group.id));
    knownGroupIdsRef.current = nextGroupIds;

    if (createdGroup) {
      handleGroupSelect(createdGroup.id);
    } else {
      setSelectedGroupId(current => current && nextGroupIds.has(current) ? current : null);
    }
  }, [handleGroupSelect, snapshot.groups]);

  useEffect(() => {
    if (!isMiddlePanning) {
      return undefined;
    }

    const stopMiddlePanning = () => setIsMiddlePanning(false);

    window.addEventListener("mouseup", stopMiddlePanning, true);
    window.addEventListener("blur", stopMiddlePanning);

    return () => {
      window.removeEventListener("mouseup", stopMiddlePanning, true);
      window.removeEventListener("blur", stopMiddlePanning);
    };
  }, [isMiddlePanning]);

  useEffect(() => {
    const isTextInputTarget = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      (target.isContentEditable || Boolean(target.closest("input, textarea, select, [contenteditable='true']")));

    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.code === "Space" || event.key === " ") && !isTextInputTarget(event.target)) {
        setIsSpacePanReady(true);
      }
    };
    const resetSpacePanning = () => {
      setIsSpacePanReady(false);
      setIsSpacePanning(false);
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code !== "Space" && event.key !== " ") {
        return;
      }
      resetSpacePanning();
    };
    const handleMouseUp = (event: MouseEvent) => {
      if (event.button === 0) {
        setIsSpacePanning(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("mouseup", handleMouseUp, true);
    window.addEventListener("blur", resetSpacePanning);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("mouseup", handleMouseUp, true);
      window.removeEventListener("blur", resetSpacePanning);
    };
  }, []);

  useEffect(() => {
    onViewportChange?.(viewport);
  }, [onViewportChange, viewport]);

  return (
    <div
      ref={handleStageElement}
      className={`canvas-stage workspace-entry-reveal${viewportMoving ? " canvas-stage--viewport-moving" : ""}${dragPreview.dragging ? " canvas-stage--dragging" : ""}${snapshot.nodes.length >= 60 ? " canvas-stage--large" : ""}${isMiddlePanning ? " canvas-stage--middle-panning" : ""}${isSpacePanReady ? " canvas-stage--space-pan-ready" : ""}${isSpacePanning ? " canvas-stage--space-panning" : ""}`}
      onClickCapture={handleStageClickCapture}
      onMouseDownCapture={handleStageMouseDownCapture}
      onMouseUpCapture={handleStageMouseUpCapture}
      onDoubleClick={event => {
        if (!(event.target instanceof Element) || !event.target.classList.contains("react-flow__pane") || isSpacePanReady) return;
        event.preventDefault();
        onOpenContextMenu({ flowPosition: screenToFlowPosition({ x: event.clientX, y: event.clientY }),
          screenPosition: { x: event.clientX, y: event.clientY }, mode: "add" });
      }}
    >
      <CanvasRuntimeMediaContext.Provider value={runtimeMediaStore}>
      <CanvasTextOverviewContext.Provider value={textOverview}>
      <CanvasVideoOverviewContext.Provider value={videoOverview}>
      <CanvasVideoPrewarmContext.Provider value={videoPrewarm}>
      <CanvasEdgeActionsContext.Provider value={edgeActions}>
      <CanvasSettledZoomContext.Provider value={viewportZoom}>
      <CanvasEdgeSliceCountContext.Provider value={getCanvasEdgeLightTrailSliceCount(activeEdgeCount)}>
      <CanvasEdgeEffectsContext.Provider value={activeEdgeCount <= 33
        ? !viewportMoving && !dragPreview.dragging && !selectionPreview.selecting ? "enabled" : "paused" : "disabled"}>
        <ReactFlow
          colorMode={theme}
          nodes={displayNodes}
          edges={displayEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          proOptions={reactFlowProOptions}
          defaultViewport={snapshot.viewport}
          minZoom={0.1}
          maxZoom={1.8}
          nodesDraggable
          onlyRenderVisibleElements={!retainNodeInstances}
          // XYDrag otherwise captures the grab offset at the first mousemove,
          // losing that displacement. Anchor at pointer-down; the default zero
          // click distance suppresses Agent reference clicks after any movement.
          nodeDragThreshold={0}
          nodesConnectable
          selectionMode={SelectionMode.Partial}
          selectionOnDrag
          panOnDrag={[1]}
          panOnScroll
          panOnScrollMode={PanOnScrollMode.Free}
          zoomActivationKeyCode={["Control", "Meta"]}
          zoomOnScroll={false}
          zoomOnDoubleClick={false}
          connectionLineType={ConnectionLineType.Bezier}
          connectionLineStyle={canvasConnectionLineStyle}
          connectionLineComponent={multiConnectionLineComponent}
          onConnect={handleConnect}
          onConnectStart={handleConnectStart}
          onConnectEnd={handleConnectEnd}
          isValidConnection={isValidConnection}
          onBeforeDelete={async ({ nodes, edges }) => {
            // The library listens on document, including while a portal is open.
            const active = document.activeElement;
            if (isCanvasShortcutTextTarget(active) || active?.closest('[role="dialog"], [role="alertdialog"], [role="menu"]') ||
              document.querySelector('dialog[open], [aria-modal="true"]:not([hidden]):not([aria-hidden="true"])')) return false;
            // React Flow normally emits edge and node removals separately. A
            // single Backspace must be one undo entry and one journal edit.
            if (!nodes.length) return true;
            const nodeIds = nodes.map(node => node.id), edgeIds = edges.map(edge => edge.id);
            onSnapshotChange(current => applyCanvasNodeChanges(current, nodeIds.map(id => ({ type: "remove", id })), edgeIds),
              { kind: "content", affectedNodeIds: nodeIds, affectedEdgeIds: edgeIds });
            return false;
          }}
          onNodesChange={handleNodesChange}
          onNodeDragStart={dragPreview.begin}
          onEdgesChange={handleEdgesChange}
          onPaneClick={handlePaneClick}
          onPaneContextMenu={handlePaneContextMenu}
          onNodeContextMenu={handleNodeContextMenu}
          onSelectionContextMenu={(event, nodes) => { if (nodes[0]) handleNodeContextMenu(event, nodes[0]); }}
          onSelectionChange={handleSelectionChange}
          onSelectionStart={selectionPreview.begin}
          onSelectionEnd={selectionPreview.finish}
          onNodeClick={handleNodeClick}
          onMoveStart={handleViewportMove}
          onMove={handleViewportMove}
          onMoveEnd={handleViewportEnd}
        >
          <CanvasAdaptiveBackground
            host={backgroundHost}
            color={theme === "light" ? "rgba(155, 163, 175, .4)" : "rgba(136, 145, 158, .3)"}
          />
          <CanvasViewportGuidance onAddNode={onAddNode} />
          <ViewportPortal>
            <CanvasGroupLayer
              snapshot={snapshot}
              previewStore={dragPreview.store}
              viewport={viewport}
              getViewport={getViewport}
              viewportMoving={viewportMoving}
              selectedGroupId={selectedGroupId}
              onGroupSelect={handleGroupSelect}
              onGroupDragStart={dragPreview.begin}
              onGroupMove={handleGroupMove}
              onGroupRename={handleGroupRename}
              onGroupBackgroundChange={handleGroupBackgroundChange}
              onGroupUngroup={handleGroupUngroup}
              onGroupCopy={handleGroupCopy}
              onGroupRun={onGroupRun || (() => undefined)}
              onGroupBatchDownload={handleGroupBatchDownload}
              batchDownloading={batchDownloading}
              overlayRoot={stageElement}
            />
            <CanvasSelectionToolbar
              selectedNodeIds={selectionPreview.selecting ? emptySelectedNodeIds : selectedNodeIds}
              onCreateGroup={onCreateGroup}
              onBatchDownload={onBatchDownloadNodes}
              batchDownloading={batchDownloading}
            />
            {connectionPreview
              ? connectionPreviewSources.map((source) => (
                  <CanvasConnectionPreviewLine
                    key={source.nodeId}
                    preview={{
                      ...connectionPreview,
                      sourceNodeId: source.nodeId,
                      sourcePosition: source.position
                    }}
                  />
                ))
              : null}
            {dragPreview.dragging && <CanvasAlignmentGuides store={alignmentGuideStore} />}
          </ViewportPortal>
          {showMiniMap ? (
            <MiniMap
              className="canvas-minimap"
              position="bottom-left"
              pannable
              zoomable
              style={{ width: 150, height: 96 }}
              bgColor="rgba(26, 27, 28, 0.96)"
              nodeBorderRadius={6}
              nodeColor="rgba(118, 120, 124, 0.86)"
              nodeStrokeColor="rgba(244, 242, 234, 0.24)"
              maskColor="rgba(7, 8, 9, 0.42)"
              maskStrokeColor="rgba(244, 242, 234, 0.32)"
              maskStrokeWidth={1}
            />
          ) : null}
          <CanvasViewportControls
            showMiniMap={showMiniMap}
            snapEnabled={snapEnabled}
            connectionsHidden={connectionsHidden}
            onToggleMiniMap={() => setShowMiniMap((current) => !current)}
            onToggleSnap={handleToggleSnap}
            onToggleConnections={() => setConnectionsHidden(current => !current)}
            onArrange={handleArrangeCanvas}
          />
        </ReactFlow>
      </CanvasEdgeEffectsContext.Provider>
      </CanvasEdgeSliceCountContext.Provider>
      </CanvasSettledZoomContext.Provider>
      </CanvasEdgeActionsContext.Provider>
      </CanvasVideoPrewarmContext.Provider>
      </CanvasVideoOverviewContext.Provider>
      </CanvasTextOverviewContext.Provider>
      </CanvasRuntimeMediaContext.Provider>
    </div>
  );
}

export function CanvasStage(props: CanvasStageProps) {
  return (
    <ReactFlowProvider>
      <CanvasStageInner {...props} />
    </ReactFlowProvider>
  );
}
