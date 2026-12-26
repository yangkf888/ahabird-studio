import { blankNodeDefaults, useCreationPreferences } from "../../app/ui/creation-defaults";
import { CANVAS_AUDIO_SCENE_KEY, CANVAS_AUDIO_SPEAKER_SLOT_KEY, buildCanvasAudioModelOptions, findCanvasAudioModelOption, resolveCanvasAudioMediaSlots, resolveCanvasAudioRouteKey } from "./canvasAudioModelOptions";
import { readV2CanvasAudioCatalog, resolveCanvasSpeechValues } from "./v2-canvas-audio";
import { applyCanvasAudioEdit, getCanvasAudioSourceIdentity, type CanvasAudioEditDetails, type CanvasAudioEditMode } from "./canvasAudioShortcuts";
import "./canvas.css";
import type { ArtifactRef } from "../agent-chat/canvas-artifact-client";
import { ARTIFACT_REFERENCE_NOTICE, readCanvasArtifactReference } from "./canvasArtifactReference";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import { WorkspaceLoading } from "../../components/ui/workspace-loading";
import { getRequestErrorCode } from "../../lib/api";
import type { Viewport, XYPosition } from "@xyflow/react";
import { buildCanvasSkillDraft, type CanvasSkillAction } from "./canvas-agent-skill";
import type { CreativeSkillDraft } from "../agent-chat/creative-agent-client";
import { CANVAS_IMAGE_SCENE_KEY, CANVAS_VIDEO_SCENE_KEY } from "./api";
import {
  buildGenerationImageModelProfiles as buildCanvasImageModelOptions,
  buildGenerationVideoModelProfiles as buildCanvasVideoModelOptions,
  buildGenerationVideoTaskInput as buildCanvasVideoTaskInput,
  findGenerationImageModelProfile as findCanvasImageModelOption,
  findGenerationVideoModelProfile as findCanvasVideoModelOption,
  resolveGenerationImageParameters as resolveCanvasImageParameters,
  resolveGenerationImageParametersForAspectRatio as resolveCanvasImageParametersForAspectRatio,
  resolveGenerationImageReferenceLimit as resolveCanvasImageReferenceLimit,
  resolveGenerationImageRouteKey as resolveCanvasImageRouteKey,
  resolveGenerationImageModeParameterProfile as resolveCanvasImageModeParameterProfile,
  resolveGenerationVideoMediaSlots as resolveCanvasVideoMediaSlots,
  resolveGenerationVideoParameters as resolveCanvasVideoParameters,
  resolveGenerationVideoModeParameterProfile as resolveCanvasVideoModeParameterProfile,
  resolveGenerationVideoReferenceLimit as resolveCanvasVideoReferenceLimit,
  resolveGenerationVideoRouteKey as resolveCanvasVideoRouteKey,
  type GenerationVideoMediaSlot as CanvasVideoMediaSlot
} from "../generation-composer/modelProfiles";
import {
  getCanvasImageInputs,
  getCanvasMediaReferenceUrls,
  getCanvasVideoReferences
} from "./canvasImageReferences";
import {
  reorderCanvasReferenceImages,
  reorderCanvasReferenceMedia,
  removeCanvasReferenceImage,
  removeCanvasReferenceMedia
} from "./canvasReferenceUpdates";
import { getCanvasVideoConnectionModeVariants } from "./canvasConnectionModes";
import { pendingStoryboardDuration, resolveStoryboardVideoNode, storyboardVideoModelNotice, storyboardVideoModels } from "./canvasStoryboardVideoDefaults";
import {
  connectCanvasNodes,
  connectCanvasNodesFromSelection,
  getCanvasTextSourceMedia,
  getCanvasConnectionMediaUrl,
  syncCanvasConnectedSourceTargets,
  type CanvasConnectionTargetOptions
} from "./canvasConnections";
import {
  applyCanvasImageAnnotation,
  applyCanvasImageCrop,
  applyCanvasImageShortcut,
  applyCanvasImageGridSplit,
  getCanvasImageShortcutAction,
  getCanvasImageShortcutActions,
  type CanvasImageCropImageDimensions,
  type CanvasImageMarkupImageDimensions,
  type CanvasImageMarkupRect,
  type CanvasImageMarkupStroke,
  type CanvasImageMarkupText,
  type CanvasImageShortcutActionId
} from "./canvasImageShortcuts";
import {
  applyCanvasVideoAudioSeparationResult,
  applyCanvasVideoFrameExtractionResults,
  isDurableCanvasVideoTransformNodeData,
  isReadyCanvasVideoToolNodeData,
  type CanvasExtractedVideoFrame,
  type CanvasSeparatedVideoAudio,
  type CanvasVideoShortcutActionId
} from "./canvasVideoShortcuts";
import { applyCanvasTextGenerationResult } from "./canvasTextGeneration";
import { renderCanvasImageCropDataUrl, type CanvasImageCropRegion } from "./canvasImageCrop";
import { persistCanvasDerivedImage } from "./canvasDerivedImages";
import type { V2AssetWorkspaceAdapter } from "../assets/v2-asset-workspace-adapter";
import { v2AssetPreviewFields } from "../assets/v2-asset-preview";
import type { V2AssetAccess } from "../assets/v2-asset-client";
import { createCanvasPreviewBudget, type CanvasPreviewScope } from "./canvasPreviewBudget";
import { getCanvasVisiblePreviewIds } from "./canvasPreviewVisibility";
import { createCanvasAssetPreviewQueue, type CanvasPreviewResult } from "./canvasAssetPreviewQueue";
import { createCanvasPreviewExpiryScheduler } from "./canvasPreviewExpiryScheduler";
import { admitCanvasConnectionSelection, normalizeCanvasVideoReferenceMode } from "./canvasConnectionAdmission";
import type { AssetItem } from "../assets/types";
import type { V2CanvasTaskAdapter } from "./v2-canvas-task-adapter";
import type { BoundV2CanvasDocumentAdapter } from "./v2-canvas-document-adapter";
import type { BoundV2CanvasMediaTransformAdapter } from "./v2-canvas-media-transform-adapter";
import { canvasGenerationDraftKey, type BoundV2CanvasNodeGenerationAdapter } from "./v2-canvas-node-generation-adapter";
import { readV2CanvasSeedanceCatalog, resolveV2CanvasSeedanceReferenceMode } from
  "./v2-canvas-seedance";
import { resolveConfiguredVideoBooleans } from "../model-scenes/configured-video-ui";
import { readV2CanvasTextCatalog } from "./v2-canvas-text";
import { readV2CanvasImageCatalog } from "./v2-canvas-image";
import { canvasImageValues, canvasImageValuesPatch, canvasStandardImageProfile, canvasStandardImageOutput } from "./canvas-image-values";
import { buildCanvasPanoramaModelOptions, isCanvasPanoramaModelSelectionUnavailable, resolveCanvasPanoramaImageValues, resolveCanvasPanoramaParameters } from "./canvasPanoramaModelOptions";
import { resolveDynamicImageCapabilityProfile } from "../model-scenes/model-capability";
import { applyCurrentCanvasNodeGenerations, applyCompletedCanvasGenerationResults, canvasGenerationOutputReset, getCanvasTextReferenceCounts } from "./canvasNodeGeneration";
import { createCanvasGenerationResultRecovery } from "./canvasGenerationResultRecovery";
import { copyCanvasSelection, pasteCanvasClipboard, type CanvasClipboard } from "./canvasClipboard";
import { applyCanvasNodeChanges } from "./canvasNodeChanges";
import { arrangeCanvasSnapshot } from "./canvasAlignment";
import { downloadCanvasMediaFile } from "./canvasDownloads";
import { getCanvasGroupRunNodeIds } from "./canvasGroupRun";
import { createCanvasGroupFromSelection, reconcileCanvasGroups } from "./canvasGroups";
import { addCanvasNode, updateCanvasNodeData } from "./canvasState";
import {
  applyCanvasAssetReferenceUpdates,
  applyCanvasTaskUpdates,
  getCanvasReferenceAssetRefreshKey,
  getCanvasRemoteTaskRefreshKey,
  isActiveCanvasRemoteTaskNode,
  replaceCanvasMediaNodeWithAsset
} from "./canvasSync";
import { getFlowViewportPosition } from "./canvasViewportGeometry";
import { CanvasConnectionNodeMenu } from "./components/CanvasConnectionNodeMenu";
import { CanvasAddNodeMenu, CanvasContextMenu, CanvasNodeContextMenu } from "./components/CanvasContextMenu";
import { CanvasGroupNameDialog } from "./components/CanvasGroupNameDialog";
import type { CanvasPanoramaCapture } from "./components/CanvasPanoramaViewer";
import {
  CanvasProjectDeleteDialog,
  CanvasProjectList,
  type CanvasProjectListState
} from "./components/CanvasProjectList";
import type { CanvasPromptComposerConfig } from "./components/CanvasPromptComposerAnchor";
import type {
  CanvasConnectionNodeMenuRequest,
  CanvasContextMenuRequest,
  CanvasMediaPreviewRequest,
  CanvasPromptEditor
} from "./components/CanvasStage";
import { CanvasToolRail } from "./components/CanvasToolRail";
import { CanvasDocumentStatus } from "./components/CanvasDocumentStatus";
import { CanvasLeaveTransition } from "./components/CanvasLeaveTransition";
import {
  getCanvasNodeBaseTitle,
  getCanvasPromptComposerConfigs,
  getDefaultNodePosition,
  getNextCanvasNodeTitle,
  isCanvasShortcutTextTarget,
  shouldRecordCanvasHistory
} from "./canvasWorkspaceHelpers";
import {
  buildCanvasNodeInputFromAsset,
  useCanvasAssetActions,
  type CanvasAssetSelection
} from "./hooks/useCanvasAssetActions";
import { useCanvasDocumentController, useCanvasDocumentSelector } from "./hooks/useCanvasDocument";
import { useCanvasActionNotice } from "./hooks/useCanvasActionNotice";
import type { UseCanvasDocumentResult } from "./canvasDocumentSession";
import type { CanvasDocumentChangeSet } from "./canvasDocumentOperations";
import { useCanvasEventHandlers } from "./hooks/useCanvasEventHandlers";
import { CANVAS_NODE_LIMIT, CANVAS_CAPACITY_MESSAGE, createCanvasCapacityBudget } from "./canvasCapacity";
import { CanvasAlertDialog } from "./components/CanvasAlertDialog";
import { createCanvasEditHistory } from "./canvasEditHistory";
import type { CanvasPromptComposerParameters } from "./components/CanvasPromptComposer";
import {
  getModelSceneProviderModelOptions,
  getRuntimeModelScene
} from "../model-scenes/catalog";
import { useModelSceneCatalog, type ModelSceneCatalogStatus } from "../model-scenes/hooks";
import { requiresSeedanceReferenceDurationCheck } from "../model-scenes/generation-model-selection";
import { validateSeedanceReferenceVideoDurations } from "../generation-composer/references/reference-media-policy";
import { CANVAS_TEXT_BACKGROUNDS, type CanvasDocumentRecord, type CanvasMediaType, type CanvasNode, type CanvasNodeData, type CanvasNodeKind, type CanvasSnapshot, type CanvasTextBackground } from "./types";
import { resolveRuntimeUrl } from "../../lib/runtime";
import defaultCanvasCatalog from "../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../localization/useCatalog";
import {
  getDirectorDeskNode,
  getDirectorDeskPanoramaInput,
  type DirectorDeskCapture
} from "./directorDeskBridge";
import { normalizeCanvasNoticeErrorMessage } from "./canvasNoticeErrors";
import type { PromptMentionSelection, PromptMentionSuggestion, PromptMentionTransaction } from "../../lib/prompt-mentions";
import type { SubjectLibrarySelection } from "../subjects/SubjectLibrarySelector";
import {
  applyCanvasMentionReference, applyCanvasSubjectMentionReference, completeCanvasMentionSelection, getCanvasMentionSuggestions,
  getCanvasConnectedMentionSuggestions,
  type CanvasMentionConnectionOptions, type CanvasMentionReferenceResult
} from "./canvasMentionReferences";
import { rebaseCanvasHistoryPromptMentions, remapChangedCanvasPromptMentions } from "./canvasPromptMentionUpdates";

const CanvasSubjectMentionDialog = lazy(() =>
  import("./components/CanvasSubjectMentionDialog").then(module => ({ default: module.CanvasSubjectMentionDialog }))
);

const AssetSelector = lazy(() =>
  import("../../components/ui/asset-selector").then((module) => ({ default: module.AssetSelector }))
);
const CanvasStage = lazy(() =>
  import("./components/CanvasStage").then((module) => ({ default: module.CanvasStage }))
);
const CanvasMediaPreviewDialog = lazy(() =>
  import("./components/CanvasMediaPreviewDialog").then((module) => ({ default: module.CanvasMediaPreviewDialog }))
);
const CanvasDirectorDeskDialog = lazy(() =>
  import("./components/StudioDirectorDesk").then((module) => ({ default: module.StudioDirectorDesk }))
);
const AddSubjectDialog = lazy(() => import("../subjects/AddSubjectDialog")
  .then((module) => ({ default: module.AddSubjectDialog })));
const keepV2AssetSelectionReadOnly = async () => ({ success: true });
const canvasImageActions = (node: CanvasNode) => getCanvasImageShortcutActions(node.data);
const canvasVideoTransformReady = (node: CanvasNode) => isDurableCanvasVideoTransformNodeData(node.data) || isReadyCanvasVideoToolNodeData(node.data);
const CANVAS_TEXT_SCENE_KEYS = ["agent.text", "agent.vision", "agent.video"] as const;

function canvasAgentReferenceAsset(node: CanvasNode | undefined) {
  const id = String(node?.data.assetId || "").trim();
  const mediaType = node?.data.mediaType ?? node?.type;
  const status = node?.data.status;
  const ready = !status || status === "success" || status === "idle" && node?.data.source === "asset";
  return node && id && ready && (mediaType === "image" || mediaType === "video" || mediaType === "audio")
    ? { id, mediaType, originalName: node.data.title } : null;
}

export interface CanvasWorkspaceProps {
  backgroundHost?: HTMLElement | null;
  agentControl?: { open: boolean; onOpen: () => void };
  onReadArtifact?: (reference: ArtifactRef) => Promise<{ title: string; text: string }>;
  onAgentSkill?: (draft: CreativeSkillDraft) => void;
  externalRevision?: number;
  agentFocus?: { assetId?: string; nodeId?: string; groupId?: string; nonce: number } | null;
  onAgentReferenceSuggestionsReady?: (getSuggestions: (() => PromptMentionSuggestion[]) | null) => void;
  onAgentReferenceSelectionChange?: (asset: { id: string; mediaType: "image" | "video" | "audio"; originalName: string } | null) => void;
  documentId?: string | null;
  appliedStoryboardGroupId?: string;
  documentAdapter?: BoundV2CanvasDocumentAdapter | null;
  documentScopeKey?: string;
  mediaTransformAdapter?: BoundV2CanvasMediaTransformAdapter | null;
  assetToken?: string | null;
  assetAdapter?: V2AssetWorkspaceAdapter | null;
  assetScopeKey?: string | null;
  taskToken?: string | null;
  taskAdapter?: V2CanvasTaskAdapter | null;
  taskScopeKey?: string | null;
  generationToken?: string | null;
  generationAdapter?: BoundV2CanvasNodeGenerationAdapter | null;
  canCreateAudio?: boolean;
  onOpenProject?: (project: CanvasDocumentRecord) => void;
  onDocumentReady?: (documentId: string) => void;
}

type CanvasContextMenuState = {
  flowPosition: XYPosition;
  viewPosition: XYPosition;
  mode?: "add" | "actions" | "node";
  nodeId?: string;
  nodeIds?: string[];
};

type CanvasConnectionNodeMenuState = CanvasContextMenuState & {
  sourceNodeId: string;
  sourceHandle: string | null;
  sourcePosition: XYPosition;
};

type CanvasAssetSelectorTab = "assets" | "upload";

const contextMenuViewportPadding = 8;
const contextMenuEstimatedWidth = 220;
const contextMenuEstimatedHeight = 350;
const connectionNodeMenuEstimatedHeight = 300;
const connectionNodeMenuAnchorOffsetY = connectionNodeMenuEstimatedHeight / 2;
const panorama720AspectRatio = "2:1";
const panorama720Resolution = "2K";
const defaultVideoAspectRatio = "16:9";
const defaultVideoResolution = "720p";
const defaultVideoDuration = "5";
const canvasUndoHistoryLimit = 80;
const canvasTaskPreviewRecoveryLimit = 6;
const canvasTaskPreviewRecoveryKey = (node: CanvasNode) => JSON.stringify([node.id, node.data.taskId]);
const needsCanvasTaskPreviewRecovery = (node: CanvasNode) =>
  ["image", "video", "audio"].includes(node.data.kind) && node.data.status === "success" &&
  Boolean(String(node.data.taskId || "").trim()) && !String(node.data.mediaUrl || "").trim();
const canvasImageShortcutXOffset = 440;
const canvasImageShortcutYOffset: Record<CanvasImageShortcutActionId, number> = {
  describe: -120,
  "panorama-720": 0,
  "grid-split": 300,
  crop: 90,
  annotate: 300
};

function createCanvasUploadNodeId(): string {
  return `upload-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function getConnectionNodeMenuViewPosition(flowPosition: XYPosition, viewport: Viewport): XYPosition {
  const anchor = getFlowViewportPosition(flowPosition, viewport);

  return {
    x: anchor.x,
    y: anchor.y - connectionNodeMenuAnchorOffsetY
  };
}

function createCanvasQuickNodeId(kind: CanvasNodeKind): string {
  return `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function createCanvasImageGridNodeId(index: number): string {
  return `image-grid-${Date.now().toString(36)}-${index}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeCanvasImageGridCount(value: number): number {
  return Math.max(1, Math.min(6, Math.floor(Number(value) || 1)));
}

function getCanvasImageSourceUrl(data: CanvasNodeData): string {
  return String(data.mediaUrl || data.sourceUrl || data.downloadUrl || "").trim();
}

function getCanvasImageGridCropRegions(rows: number, cols: number): CanvasImageCropRegion[] {
  const normalizedRows = normalizeCanvasImageGridCount(rows);
  const normalizedCols = normalizeCanvasImageGridCount(cols);
  const regions: CanvasImageCropRegion[] = [];

  for (let row = 0; row < normalizedRows; row += 1) {
    for (let col = 0; col < normalizedCols; col += 1) {
      regions.push({
        x: col / normalizedCols,
        y: row / normalizedRows,
        width: 1 / normalizedCols,
        height: 1 / normalizedRows,
        row,
        col,
        rows: normalizedRows,
        cols: normalizedCols
      });
    }
  }

  return regions;
}

function getCanvasImageShortcutTargetPosition(
  sourceNode: CanvasNode,
  actionId: CanvasImageShortcutActionId
): XYPosition {
  return {
    x: sourceNode.position.x + canvasImageShortcutXOffset,
    y: sourceNode.position.y + canvasImageShortcutYOffset[actionId]
  };
}

function getCanvasImageGridOriginPosition(sourceNode: CanvasNode): XYPosition {
  return {
    x: sourceNode.position.x + canvasImageShortcutXOffset,
    y: sourceNode.position.y
  };
}


function resolveCanvasUploadMediaType(file: File): CanvasMediaType {
  const mime = String(file.type || "").toLowerCase();
  if (mime.startsWith("video/")) {
    return "video";
  }
  if (mime.startsWith("audio/")) {
    return "audio";
  }
  return "image";
}


const selectWorkspaceDocument = ({ documentId, loadedDocumentId, saveState, snapshot, setSnapshot, commitSnapshot,
  createNewDocument, renameDocument, saveNow, saveLatest }: UseCanvasDocumentResult) =>
  ({ documentId, loadedDocumentId, documentLoading: saveState === "loading", snapshot, setSnapshot, commitSnapshot, createNewDocument, renameDocument, saveNow, saveLatest });
const sameWorkspaceDocument = (a: ReturnType<typeof selectWorkspaceDocument>, b: ReturnType<typeof selectWorkspaceDocument>) =>
  (Object.keys(a) as Array<keyof typeof a>).every(key => Object.is(a[key], b[key]));

export function CanvasWorkspace({
  backgroundHost,
  agentControl,
  onReadArtifact,
  externalRevision,
  agentFocus,
  onAgentReferenceSelectionChange,
  onAgentReferenceSuggestionsReady,
  onAgentSkill,
  documentId: requestedDocumentId = null,
  appliedStoryboardGroupId,
  documentAdapter = null,
  documentScopeKey,
  mediaTransformAdapter = null,
  assetToken = null,
  assetAdapter = null,
  assetScopeKey = null,
  taskToken = null,
  taskAdapter = null,
  taskScopeKey = null,
  generationToken = null,
  generationAdapter = null,
  canCreateAudio = false,
  onOpenProject,
  onDocumentReady
}: CanvasWorkspaceProps) {
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const generationCatalog = useCatalog("generation");
  const workspaceCopy = catalog.workspace;
  const remoteUnavailableNotice = "请先在模型设置中连接所需服务。";
  const audioPermissionNotice = "当前空间没有编辑画布及生成音频的权限。";
  const workspaceRef = useRef<HTMLElement | null>(null);
  const documentController = useCanvasDocumentController({
    adapter: documentAdapter, documentId: requestedDocumentId, localKey: documentScopeKey,
    initialTitle: workspaceCopy.untitled, onDocumentReady, externalRevision
  });
  const { documentId, loadedDocumentId, documentLoading, snapshot, setSnapshot: setDocumentSnapshot, commitSnapshot,
    createNewDocument, renameDocument, saveNow, saveLatest } = useCanvasDocumentSelector(documentController,
      selectWorkspaceDocument, sameWorkspaceDocument);
  // The initial empty cloud snapshot is a placeholder, not an empty project.
  const documentReady = !documentAdapter || Boolean(documentId && loadedDocumentId === documentId &&
    (!requestedDocumentId || requestedDocumentId === loadedDocumentId));
  const [speechSampleContext, setSpeechSampleContext] = useState<{ nodeId: string; documentId: string | null; scope: string | null } | null>(null);
  const [assetSelectorOpen, setAssetSelectorOpen] = useState(false);
  const [assetSelectorInitialTab, setAssetSelectorInitialTab] = useState<CanvasAssetSelectorTab>("assets");
  const [replaceMediaNodeContext, setReplaceMediaNodeContext] = useState<{
    nodeId: string;
    mediaType: CanvasMediaType;
  } | null>(null);
  const [assetInsertPosition, setAssetInsertPosition] = useState<XYPosition | null>(null);
  const [contextMenu, setContextMenu] = useState<CanvasContextMenuState | null>(null);
  const [subjectNodeId, setSubjectNodeId] = useState<string | null>(null);
  const [nodeRenameDialog, setNodeRenameDialog] = useState<{ nodeId: string; title: string } | null>(null);
  const [connectionNodeMenu, setConnectionNodeMenu] = useState<CanvasConnectionNodeMenuState | null>(null);
  const [canvasViewport, setCanvasViewport] = useState<Viewport>(() => snapshot.viewport);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [groupNameDialog, setGroupNameDialog] = useState<{ title: string; nodeIds: string[] } | null>(null);
  const [imageMarkupNodeId, setImageMarkupNodeId] = useState<string | null>(null);
  const [imageCropNodeId, setImageCropNodeId] = useState<string | null>(null);
  const [videoShortcutSubmitting, setVideoShortcutSubmitting] = useState<{
    nodeId: string;
    action: CanvasVideoShortcutActionId;
  } | null>(null);
  const { actionNotice, blockedBySync, setActionNotice, showTransientNotice, showSyncBlockedNotice, dismissActionNotice } = useCanvasActionNotice(documentController);
  const [localEditorEpoch, setLocalEditorEpoch] = useState(0);
  const capacityScope = useMemo(() => ({ budget: createCanvasCapacityBudget(),
    documentController, assetScopeKey, localEditorEpoch }), [documentController, assetScopeKey, localEditorEpoch]);
  const capacityScopeRef = useRef<typeof capacityScope | null>(capacityScope);
  const [capacityNotice, setCapacityNotice] = useState<typeof capacityScope | null>(null);
  const lastFullCapacityScope = useRef<typeof capacityScope | null>(null);
  useLayoutEffect(() => {
    capacityScopeRef.current = capacityScope;
    return () => { if (capacityScopeRef.current === capacityScope) capacityScopeRef.current = null; };
  }, [capacityScope]);
  useEffect(() => {
    const check = () => {
      if (documentController.getSnapshot().snapshot.nodes.length < CANVAS_NODE_LIMIT) { lastFullCapacityScope.current = null; return; }
      if (lastFullCapacityScope.current === capacityScope) return;
      lastFullCapacityScope.current = capacityScope;
      setCapacityNotice(capacityScope);
    };
    const unsubscribe = documentController.subscribe(check); check();
    return unsubscribe;
  }, [capacityScope, documentController]);
  const canAddCanvasNodes = useCallback((count: number) => {
    if (capacityScopeRef.current !== capacityScope) return false;
    if (capacityScope.budget.canAdd(documentController.getSnapshot().snapshot.nodes.length, count)) return true;
    setCapacityNotice(capacityScope); return false;
  }, [capacityScope, documentController]);
  const admitImageOutputNodes = useCallback((existing: number, added: number) => {
    if (capacityScope.budget.canAdd(existing, added)) return true;
    setCapacityNotice(capacityScope);
    return false;
  }, [capacityScope]);
  const reserveCanvasNodes = useCallback((count: number) => {
    if (capacityScopeRef.current !== capacityScope) return null;
    const id = crypto.randomUUID();
    if (capacityScope.budget.reserve(id, documentController.getSnapshot().snapshot.nodes.length, count)) return id;
    setCapacityNotice(capacityScope); return null;
  }, [capacityScope, documentController]);
  const downloadScope = useMemo(() => ({ documentAdapter, documentId, requestedDocumentId, assetScopeKey, documentScopeKey }),
    [documentAdapter, documentId, requestedDocumentId, assetScopeKey, documentScopeKey]);
  const downloadScopeRef = useRef(downloadScope);
  downloadScopeRef.current = downloadScope;
  const downloadMountedRef = useRef(true);
  useEffect(() => {
    downloadMountedRef.current = true;
    return () => { downloadMountedRef.current = false; };
  }, []);
  const [downloadActivity, setDownloadActivity] = useState<typeof downloadScope | null>(null);
  const [nodeDownloadActivity, setNodeDownloadActivity] = useState<{ scope: typeof downloadScope; nodeId: string } | null>(null);
  const batchDownloading = downloadActivity === downloadScope;
  const [openingProjectId, setOpeningProjectId] = useState<string | null>(null);
  const projectOpenRequestRef = useRef<object | null>(null);
  const locateNodeRef = useRef<((nodeId: string) => void) | null>(null);
  const [projectListOpen, setProjectListOpen] = useState(false);
  const [projectListState, setProjectListState] = useState<CanvasProjectListState>("idle");
  const [projectListItems, setProjectListItems] = useState<CanvasDocumentRecord[]>([]);
  const [projectRenameDialog, setProjectRenameDialog] = useState<CanvasDocumentRecord | null>(null);
  const [projectDeleteDialog, setProjectDeleteDialog] = useState<CanvasDocumentRecord | null>(null);
  const [submittingNodeIds, setSubmittingNodeIds] = useState<Set<string>>(() => new Set());
  const [mediaPreview, setMediaPreview] = useState<CanvasMediaPreviewRequest | null>(null);
  const [directorDeskNodeId, setDirectorDeskNodeId] = useState<string | null>(null);
  const snapshotRef = useRef(snapshot);
  const mentionConnectionOptionsRef = useRef<CanvasMentionConnectionOptions>({});
  const mentionScope = useMemo(() => ({ documentId, requestedDocumentId, loadedDocumentId,
    documentScopeKey, assetScopeKey, selectedNodeId, documentAdapter, assetAdapter, assetToken, generationToken }),
    [documentId, requestedDocumentId, loadedDocumentId, documentScopeKey, assetScopeKey, selectedNodeId, documentAdapter, assetAdapter, assetToken, generationToken]);
  const currentMentionScopeRef = useRef(mentionScope);
  currentMentionScopeRef.current = mentionScope;
  type SubjectMentionRequest = { nodeId: string; scope: typeof mentionScope; prompt: string;
    allowedTypes: CanvasMediaType[]; resolve: (selection: PromptMentionSelection | null) => void };
  const [subjectMentionRequest, setSubjectMentionRequest] = useState<SubjectMentionRequest | null>(null);
  const pendingSubjectMention = useRef<SubjectMentionRequest | null>(null);
  const activeSubjectMention = subjectMentionRequest?.scope === mentionScope ? subjectMentionRequest : null;
  useLayoutEffect(() => () => {
    pendingSubjectMention.current?.resolve(null);
    pendingSubjectMention.current = null;
  }, [mentionScope]);
  const closeSubjectMention = useCallback(() => {
    pendingSubjectMention.current?.resolve(null);
    pendingSubjectMention.current = null;
    setSubjectMentionRequest(null);
  }, []);
  const audioScopeRef = useRef({ documentId, assetScopeKey });
  useLayoutEffect(() => { audioScopeRef.current = { documentId, assetScopeKey }; }, [documentId, assetScopeKey]);
  const imageGridScopeRef = useRef<object | null>(null);
  useLayoutEffect(() => {
    const scope = {};
    imageGridScopeRef.current = scope;
    return () => { if (imageGridScopeRef.current === scope) imageGridScopeRef.current = null; };
  }, [documentId, requestedDocumentId, documentScopeKey, assetScopeKey]);
  const mediaSyncScope = useMemo(() => ({ documentId, requestedDocumentId, loadedDocumentId,
    documentScopeKey, assetScopeKey, taskScopeKey, taskToken, assetAdapter, taskAdapter }),
    [documentId, requestedDocumentId, loadedDocumentId, documentScopeKey, assetScopeKey, taskScopeKey, taskToken, assetAdapter, taskAdapter]);
  const mediaSyncScopeRef = useRef<object | null>(null);
  useLayoutEffect(() => {
    mediaSyncScopeRef.current = mediaSyncScope;
    return () => { if (mediaSyncScopeRef.current === mediaSyncScope) mediaSyncScopeRef.current = null; };
  }, [mediaSyncScope]);
  const taskPreviewRecovery = useMemo(() => ({ scope: mediaSyncScope, attempts: new Map<string, number>() }), [mediaSyncScope]);
  useLayoutEffect(() => {
    const missing = new Set(snapshot.nodes.filter(needsCanvasTaskPreviewRecovery).map(canvasTaskPreviewRecoveryKey));
    for (const key of taskPreviewRecovery.attempts.keys()) if (!missing.has(key)) taskPreviewRecovery.attempts.delete(key);
  }, [snapshot.nodes, taskPreviewRecovery]);
  const selectedNodeIdRef = useRef<string | null>(null);
  const selectedNodeIdsRef = useRef<string[]>([]);
  const [editHistory] = useState(() => createCanvasEditHistory(canvasUndoHistoryLimit));
  const textEditKeyRef = useRef<string | undefined>(undefined);
  const composingTextRef = useRef(false);
  const canvasClipboardRef = useRef<CanvasClipboard | null>(null);
  const refreshedTaskKeysRef = useRef<Set<string>>(new Set());
  const selectionOverrideNodeIdRef = useRef<string | null>(null);
  const panoramaPendingPreviewNodeIdsRef = useRef<Set<string>>(new Set());
  const batchDownloadInFlightRef = useRef<typeof downloadScope | null>(null);
  const setSnapshot = useCallback((snapshotUpdate: SetStateAction<CanvasSnapshot>, promptAlreadyRemappedNodeId?: string,
    changes?: CanvasDocumentChangeSet & { recordHistory?: boolean }) => {
    if (capacityScopeRef.current !== capacityScope) return false;
    let accepted = false;
    commitSnapshot((current) => {
      let next =
        typeof snapshotUpdate === "function"
          ? (snapshotUpdate as (value: CanvasSnapshot) => CanvasSnapshot)(current)
          : snapshotUpdate;
      if (!capacityScope.budget.accepts(current.nodes.length, next.nodes.length)) {
        setCapacityNotice(capacityScope);
        return current;
      }
      accepted = true;
      if (next === current) {
        return current;
      }

      // Reference numbers follow their original media through reorder, edge removal and mode changes.
      next = remapChangedCanvasPromptMentions(current, next, mentionConnectionOptionsRef.current, promptAlreadyRemappedNodeId);
      if (changes?.recordHistory !== false && shouldRecordCanvasHistory(current, next)) {
        editHistory.record(current, next, { key: textEditKeyRef.current, composing: composingTextRef.current });
      }
      snapshotRef.current = next;
      return next;
    }, changes ?? { kind: "content" });
    return accepted;
  }, [capacityScope, commitSnapshot, editHistory]);
  const commitStageSnapshot = useCallback((update: SetStateAction<CanvasSnapshot>, changes?: CanvasDocumentChangeSet) => {
    const count = documentController.getSnapshot().snapshot.nodes.length;
    const accepted = setSnapshot(update, undefined, changes);
    const removed = count - documentController.getSnapshot().snapshot.nodes.length;
    if (accepted && removed > 0) {
      const undo = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘Z" : "Ctrl+Z";
      showTransientNotice(`已从画布移除 ${removed} 个节点，可按 ${undo} 撤销。`);
    }
    return accepted;
  }, [documentController, setSnapshot, showTransientNotice]);
  const activeDirectorDeskNode = useMemo(
    () => getDirectorDeskNode(snapshot, directorDeskNodeId),
    [directorDeskNodeId, snapshot]
  );
  const activeDirectorDeskPanorama = useMemo(
    () => directorDeskNodeId ? getDirectorDeskPanoramaInput(snapshot, directorDeskNodeId) : null,
    [directorDeskNodeId, snapshot]
  );
  const persistDerivedImage = useCallback(async (dataUrl: string, fileName: string) => {
    if (!assetAdapter || !assetToken) throw new Error(remoteUnavailableNotice);
    return persistCanvasDerivedImage(assetToken, dataUrl, fileName, assetAdapter.upload);
  }, [assetAdapter, assetToken, remoteUnavailableNotice]);
  const handleDirectorDeskCaptures = useCallback(
    (nodeId: string, captures: DirectorDeskCapture[]) => {
      if (captures.length === 0) {
        return;
      }
      if (!canAddCanvasNodes(captures.length)) return;
      const outputNodes = captures.map((capture, index) => ({
        capture,
        id: createCanvasQuickNodeId("image"),
        title: capture.fileName.replace(/\.png$/i, "") || catalog.directorDesk.captureTitle(index + 1)
      }));
      setSnapshot((current) => {
        const sourceNode = current.nodes.find((node) => node.id === nodeId && node.data.kind === "director");
        if (!sourceNode) {
          return current;
        }

        let next = current;
        outputNodes.forEach((output, index) => {
          next = addCanvasNode(next, {
            id: output.id,
            kind: "image",
            title: output.title,
            position: {
              x: sourceNode.position.x + 420,
              y: sourceNode.position.y + index * 230
            },
            data: {
              mediaType: "image",
              mediaUrl: "",
              downloadUrl: "",
              source: "upload",
              canvasRole: "reference",
              status: "running",
              progressLabel: workspaceCopy.derivedImageNotices.savingCaptures(captures.length),
              originalName: output.capture.fileName,
              createdFromNodeIds: [nodeId]
            }
          });
        });

        const outputEdges = outputNodes.map((output) => ({
          id: `edge-${nodeId}-source-${output.id}-target`,
          source: nodeId,
          target: output.id,
          sourceHandle: "source",
          targetHandle: "target",
          type: "canvasBezier",
          className: "canvas-edge canvas-edge--reference canvas-edge--bezier",
          data: {
            canvasConnection: true,
            sourceKind: "director" as const,
            targetKind: "image" as const,
            sourceMediaType: "image" as const
          }
        }));

        return {
          ...next,
          nodes: next.nodes.map((node) =>
            node.id === nodeId
              ? {
                  ...node,
                  data: {
                    ...node.data,
                    directorCaptureCount: Number(node.data.directorCaptureCount || 0) + captures.length
                  }
                }
              : node
          ),
          edges: [...next.edges, ...outputEdges],
          updatedAt: new Date().toISOString()
        };
      });
      void (async () => {
        try {
          const persistedCaptures = await Promise.all(
            outputNodes.map((output) =>
              persistDerivedImage(output.capture.dataUrl, output.title)
            )
          );
          setSnapshot((current) =>
            outputNodes.reduce(
              (next, output, index) => updateCanvasNodeData(next, output.id, {
                mediaUrl: persistedCaptures[index].url,
                downloadUrl: persistedCaptures[index].url,
                assetId: persistedCaptures[index].assetId,
                status: "success",
                progressLabel: undefined,
                errorMessage: undefined
              }),
              current
            )
          );
          showTransientNotice(workspaceCopy.derivedImageNotices.savedCaptures(captures.length));
        } catch (error) {
          const errorMessage = normalizeCanvasNoticeErrorMessage(
            error,
            workspaceCopy.assetNotices.uploadFailed,
            catalog
          );
          setSnapshot((current) =>
            outputNodes.reduce(
              (next, output) => updateCanvasNodeData(next, output.id, {
                status: "failed",
                errorMessage,
                progressLabel: undefined
              }),
              current
            )
          );
          setActionNotice(errorMessage);
        }
      })();
    },
    [canAddCanvasNodes, catalog, persistDerivedImage, setSnapshot, workspaceCopy.assetNotices.uploadFailed, workspaceCopy.derivedImageNotices, setActionNotice, showTransientNotice]
  );
  const handleDirectorDeskPanoramaRemoved = useCallback(
    (nodeId: string, input: { edgeId: string; sourceNodeId: string }) => {
      setSnapshot((current) => ({
        ...current,
        edges: current.edges.filter(
          (edge) => edge.id !== input.edgeId && !(edge.source === input.sourceNodeId && edge.target === nodeId)
        ),
        nodes: current.nodes.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                data: {
                  ...node.data,
                  imageUrls: [],
                  image_urls: [],
                  referenceImageUrl: "",
                  reference_image_url: "",
                  referenceAssetIds: [],
                  referenceNodeIds: []
                }
              }
            : node
        ),
        updatedAt: new Date().toISOString()
      }));
    },
    [setSnapshot]
  );
  const getAssetPosition = useCallback(
    (current: CanvasSnapshot) => assetInsertPosition ?? getDefaultNodePosition(current),
    [assetInsertPosition]
  );
  const { addAssetToCanvas } = useCanvasAssetActions({
    setSnapshot,
    getPosition: getAssetPosition,
    catalog
  });
  useLayoutEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);
  useEffect(() => {
    const completedNode = snapshot.nodes.find((node) =>
      panoramaPendingPreviewNodeIdsRef.current.has(node.id) &&
      node.data.panorama720 &&
      node.data.status === "success" &&
      Boolean(String(node.data.mediaUrl || "").trim())
    );
    if (!completedNode) {
      return;
    }
    panoramaPendingPreviewNodeIdsRef.current.delete(completedNode.id);
    setMediaPreview({
      url: resolveRuntimeUrl(String(completedNode.data.mediaUrl || "")),
      downloadUrl: completedNode.data.downloadUrl
        ? resolveRuntimeUrl(String(completedNode.data.downloadUrl))
        : undefined,
      mediaType: "image",
      title: String(completedNode.data.title || catalog.mediaNode.imageTools.panoramaTitle),
      viewMode: "panorama",
      sourceNodeId: completedNode.id
    });
  }, [catalog, snapshot.nodes]);
  useEffect(() => {
    editHistory.clear();
    canvasClipboardRef.current = null;
    setSubjectNodeId(null);
    setNodeRenameDialog(null);
    setContextMenu(null);
    selectedNodeIdRef.current = null;
    selectedNodeIdsRef.current = [];
  }, [documentId, documentScopeKey, documentAdapter, editHistory]);
  const handleSelectedNodeIdChange = useCallback((nextNodeId: string | null) => {
    const overrideNodeId = selectionOverrideNodeIdRef.current;
    if (overrideNodeId && nextNodeId !== overrideNodeId) {
      return;
    }
    selectedNodeIdRef.current = nextNodeId;
    setSelectedNodeId(nextNodeId);
  }, []);
  const handleSelectedNodeIdsChange = useCallback((nextNodeIds: string[]) => {
    selectedNodeIdsRef.current = nextNodeIds;
    setSelectedNodeIds((current) => {
      if (current.length === nextNodeIds.length && current.every((nodeId, index) => nodeId === nextNodeIds[index])) {
        return current;
      }
      return nextNodeIds;
    });
  }, []);
  const clearCanvasSelection = useCallback(() => {
    selectedNodeIdRef.current = null;
    selectedNodeIdsRef.current = [];
    setSelectedNodeId(null);
    setSelectedNodeIds([]);
  }, []);
  const handleCreateGroup = useCallback(() => {
    if (selectedNodeIds.length < 2) {
      return;
    }

    const defaultTitle = workspaceCopy.defaultGroupTitle((snapshot.groups?.length || 0) + 1);
    setGroupNameDialog({
      title: defaultTitle,
      nodeIds: selectedNodeIds
    });
  }, [selectedNodeIds, snapshot.groups?.length, workspaceCopy]);

  const handleCreateGroupSubmit = useCallback((title: string) => {
    if (!groupNameDialog) {
      return;
    }

    const nodeIds = groupNameDialog.nodeIds;
    setSnapshot((current) =>
      createCanvasGroupFromSelection(current, {
        title,
        nodeIds
      })
    );
    setGroupNameDialog(null);
  }, [groupNameDialog, setSnapshot]);
  const handleBatchDownloadNodes = useCallback((nodeIds: string[]) => {
    if (snapshot.nodes.some(node => nodeIds.includes(node.id) && node.data.artifactReference !== undefined)) { setActionNotice(ARTIFACT_REFERENCE_NOTICE); return; }
    if (batchDownloadInFlightRef.current === downloadScope) {
      return;
    }
    if (documentAdapter?.downloadBundle && documentId) {
      const requestedNodeIds = new Set(nodeIds);
      const requestedNodes = snapshot.nodes.filter((node) => requestedNodeIds.has(node.id));
      const durableNodeIds = requestedNodes.filter((node) =>
        (node.data.kind === "text" && Boolean(String(node.data.outputText || "").trim())) ||
        Boolean(String(node.data.assetId || "").trim()) ||
        (Boolean(String(node.data.taskId || "").trim()) && Boolean(String(node.data.mediaId || node.data.media_id || "").trim()))
      ).map((node) => node.id);
      const localOnlyCount = requestedNodes.filter((node) =>
        [node.data.mediaUrl, node.data.sourceUrl, node.data.downloadUrl].some((value) => /^(?:data|blob):/iu.test(String(value || "").trim())) &&
        !durableNodeIds.includes(node.id)
      ).length;
      if (durableNodeIds.length === 0) {
        if (localOnlyCount > 0) setActionNotice(workspaceCopy.batchDownloadNotices.localOnly);
        else showTransientNotice(workspaceCopy.batchDownloadNotices.empty);
        return;
      }
      const isCurrent = () => downloadMountedRef.current && downloadScopeRef.current === downloadScope;
      batchDownloadInFlightRef.current = downloadScope;
      setDownloadActivity(downloadScope);
      setActionNotice(workspaceCopy.batchDownloadNotices.preparing(durableNodeIds.length));
      void documentAdapter.downloadBundle(documentId, durableNodeIds, { isCurrent })
        .then((downloadCount) => {
          if (isCurrent()) {
            if (localOnlyCount > 0) setActionNotice(workspaceCopy.batchDownloadNotices.completedWithLocal(downloadCount, localOnlyCount));
            else showTransientNotice(workspaceCopy.batchDownloadNotices.completed(downloadCount));
          }
        })
        .catch((error) => {
          if (isCurrent()) setActionNotice(normalizeCanvasNoticeErrorMessage(
            error, workspaceCopy.batchDownloadNotices.failed, catalog
          ));
        })
        .finally(() => {
          if (batchDownloadInFlightRef.current === downloadScope) batchDownloadInFlightRef.current = null;
          if (isCurrent()) setDownloadActivity(null);
        });
      return;
    }
    setActionNotice(remoteUnavailableNotice);
  }, [catalog, documentAdapter, documentId, downloadScope, remoteUnavailableNotice, snapshot.nodes,
    workspaceCopy.batchDownloadNotices, setActionNotice, showTransientNotice]);
  const [modelCatalogStatus, setModelCatalogStatus] = useState<ModelSceneCatalogStatus>("loading");
  const imageModelSceneCatalog = useModelSceneCatalog(
    generationAdapter ? generationToken : null,
    [...CANVAS_TEXT_SCENE_KEYS, CANVAS_IMAGE_SCENE_KEY, CANVAS_VIDEO_SCENE_KEY, CANVAS_AUDIO_SCENE_KEY],
    { enabled: Boolean(generationAdapter && generationToken), onStatusChange: setModelCatalogStatus }
  );
  const canvasImageScene = useMemo(
    () => getRuntimeModelScene(imageModelSceneCatalog, CANVAS_IMAGE_SCENE_KEY),
    [imageModelSceneCatalog]
  );
  const canvasAudioScene = useMemo(() => getRuntimeModelScene(imageModelSceneCatalog, CANVAS_AUDIO_SCENE_KEY), [imageModelSceneCatalog]);
  const audioModelOptions = useMemo(() => buildCanvasAudioModelOptions(getModelSceneProviderModelOptions(imageModelSceneCatalog, CANVAS_AUDIO_SCENE_KEY)), [imageModelSceneCatalog]);
  const defaultAudioOption = audioModelOptions.find(option => option.routeKey === canvasAudioScene?.defaultRouteKey) || audioModelOptions[0];
  const defaultAudioRouteKey = defaultAudioOption?.routeKey || "";
  const v2CanvasAudioCatalog = useMemo(() => {
    if (!generationAdapter || !generationToken || !imageModelSceneCatalog) return null;
    try { return readV2CanvasAudioCatalog(imageModelSceneCatalog); } catch { return null; }
  }, [generationAdapter, generationToken, imageModelSceneCatalog]);
  const canvasVideoScene = useMemo(
    () => getRuntimeModelScene(imageModelSceneCatalog, CANVAS_VIDEO_SCENE_KEY),
    [imageModelSceneCatalog]
  );
  const v2CanvasSeedanceCatalog = useMemo(() => {
    if (!generationAdapter || !generationToken || !imageModelSceneCatalog) return null;
    try {
      return readV2CanvasSeedanceCatalog(imageModelSceneCatalog);
    } catch {
      return null;
    }
  }, [generationAdapter, generationToken, imageModelSceneCatalog]);
  const v2CanvasTextCatalog = useMemo(() => {
    if (!generationAdapter || !generationToken || !imageModelSceneCatalog) return null;
    return CANVAS_TEXT_SCENE_KEYS.some(key => imageModelSceneCatalog.scenes[key]?.defaultRouteKey)
      ? imageModelSceneCatalog : null;
  }, [generationAdapter, generationToken, imageModelSceneCatalog]);
  const v2CanvasImageCatalog = useMemo(() => {
    if (!generationAdapter || !generationToken || !imageModelSceneCatalog) return null;
    try {
      return readV2CanvasImageCatalog(imageModelSceneCatalog);
    } catch {
      return null;
    }
  }, [generationAdapter, generationToken, imageModelSceneCatalog]);
  const imageModelOptions = useMemo(
    () => buildCanvasImageModelOptions(
      getModelSceneProviderModelOptions(imageModelSceneCatalog, CANVAS_IMAGE_SCENE_KEY), canvasImageScene?.channelGroups
    ),
    [imageModelSceneCatalog, canvasImageScene]
  );
  const panoramaModelOptions = useMemo(
    () => buildCanvasPanoramaModelOptions(imageModelOptions, 1),
    [imageModelOptions]
  );
  const videoModelOptions = useMemo(
    () => buildCanvasVideoModelOptions(
      getModelSceneProviderModelOptions(imageModelSceneCatalog, CANVAS_VIDEO_SCENE_KEY), canvasVideoScene?.channelGroups
    ),
    [imageModelSceneCatalog, canvasVideoScene]
  );
  const defaultImageRouteKey = useMemo(
    () => {
      const rawDefaultRouteKey = String(
        canvasImageScene?.defaultOption?.routeKey ||
          canvasImageScene?.defaultOption?.bindingId ||
          canvasImageScene?.defaultRouteKey ||
          canvasImageScene?.defaultBindingId ||
          imageModelOptions[0]?.value ||
          ""
      ).trim();
      return (
        findCanvasImageModelOption(imageModelOptions, rawDefaultRouteKey)?.value ||
        imageModelOptions[0]?.value ||
        rawDefaultRouteKey
      );
    },
    [canvasImageScene, imageModelOptions]
  );
  const defaultImageModelOption = useMemo(
    () =>
      findCanvasImageModelOption(imageModelOptions, defaultImageRouteKey) ||
      imageModelOptions[0] ||
      null,
    [defaultImageRouteKey, imageModelOptions]
  );
  const defaultPanoramaRouteKey = useMemo(() => {
    const rawDefaultRouteKey = String(
      canvasImageScene?.defaultRouteKey ||
        panoramaModelOptions[0]?.value ||
        ""
    ).trim();
    return (
      findCanvasImageModelOption(panoramaModelOptions, rawDefaultRouteKey)?.value ||
      panoramaModelOptions[0]?.value || ""
    );
  }, [canvasImageScene, panoramaModelOptions]);
  const defaultPanoramaModelOption = useMemo(
    () =>
      findCanvasImageModelOption(panoramaModelOptions, defaultPanoramaRouteKey) ||
      panoramaModelOptions[0] ||
      null,
    [defaultPanoramaRouteKey, panoramaModelOptions]
  );
  const defaultVideoRouteKey = useMemo(
    () => {
      const rawDefaultRouteKey = String(
        canvasVideoScene?.defaultOption?.routeKey ||
          canvasVideoScene?.defaultOption?.bindingId ||
          canvasVideoScene?.defaultRouteKey ||
          canvasVideoScene?.defaultBindingId ||
          videoModelOptions[0]?.value ||
          ""
      ).trim();
      return (
        findCanvasVideoModelOption(videoModelOptions, rawDefaultRouteKey)?.value ||
        videoModelOptions[0]?.value ||
        rawDefaultRouteKey
      );
    },
    [canvasVideoScene, videoModelOptions]
  );
  const defaultVideoModelOption = useMemo(
    () =>
      findCanvasVideoModelOption(videoModelOptions, defaultVideoRouteKey) ||
      videoModelOptions[0] ||
      null,
    [defaultVideoRouteKey, videoModelOptions]
  );
  const storyboardModels = useMemo(() => storyboardVideoModels(videoModelOptions, canvasVideoScene), [videoModelOptions, canvasVideoScene]);
  const resolveVideoDefaults = useCallback((graph: CanvasSnapshot, node: CanvasNode) =>
    resolveStoryboardVideoNode(graph, node, storyboardModels), [storyboardModels]);
  const initializedHandoff = useRef<string | null>(null);
  useEffect(() => {
    if (!documentReady || !documentId || !appliedStoryboardGroupId || !storyboardModels.length) return;
    const key = JSON.stringify([documentScopeKey, documentId, appliedStoryboardGroupId]);
    if (initializedHandoff.current === key) return;
    const group = snapshotRef.current.groups?.find(item => item.id === appliedStoryboardGroupId);
    if (!group) return;
    const ids = new Set(group.nodeIds);
    const applied = setSnapshot(current => {
      const nodes = current.nodes.map(node => ids.has(node.id) ? resolveVideoDefaults(current, node) : node);
      return nodes.some((node, index) => node !== current.nodes[index]) ? { ...current, nodes } : current;
    }, undefined, { kind: "content", affectedNodeIds: group.nodeIds });
    if (applied) initializedHandoff.current = key;
  }, [documentReady, documentId, documentScopeKey, appliedStoryboardGroupId, snapshot.groups, storyboardModels.length, resolveVideoDefaults, setSnapshot]);
  const getCanvasNodeReferenceImageLimit = useCallback(
    (data: CanvasNodeData | null | undefined) => {
      if (data?.kind === "audio") return 0;
      if (data?.kind === "video") {
        const routeKey = String(data?.routeKey || defaultVideoRouteKey || "").trim();
        const option =
          findCanvasVideoModelOption(videoModelOptions, routeKey) ||
          defaultVideoModelOption;
        if (option?.capabilityProfile) {
          return resolveCanvasVideoReferenceLimit(option, { generationMode: String(data?.generationMode || "") });
        }
        const mediaSlots = resolveCanvasVideoMediaSlots(option, {
          aspectRatio: String(data?.aspectRatio || defaultVideoAspectRatio),
          resolution: String(data?.resolution || defaultVideoResolution),
          duration: String(data?.duration || defaultVideoDuration),
          generationMode: String(data?.generationMode || ""),
          advanced: data?.advanced
        });
        const mediaUrls = getCanvasMediaReferenceUrls(data, mediaSlots);
        const payload = buildCanvasVideoTaskInput(option, {
          prompt: String(data?.prompt || ""),
          aspectRatio: String(data?.aspectRatio || defaultVideoAspectRatio),
          resolution: String(data?.resolution || defaultVideoResolution),
          duration: String(data?.duration || defaultVideoDuration),
          generationMode: String(data?.generationMode || ""),
          advanced: data?.advanced,
          imageUrls: mediaUrls.imageUrls,
          videoUrls: mediaUrls.videoUrls,
          audioUrls: mediaUrls.audioUrls
        });
        return resolveCanvasVideoReferenceLimit(option, payload);
      }
      const panorama720 = Boolean(data?.panorama720);
      const availableOptions = panorama720 ? panoramaModelOptions : imageModelOptions;
      const defaultRouteKey = panorama720 ? defaultPanoramaRouteKey : defaultImageRouteKey;
      const defaultOption = panorama720 ? defaultPanoramaModelOption : defaultImageModelOption;
      const routeKey = String(data?.routeKey || defaultRouteKey || "").trim();
      const option =
        findCanvasImageModelOption(availableOptions, routeKey) ||
        defaultOption;
      return resolveCanvasImageReferenceLimit(option);
    },
    [defaultImageModelOption, defaultImageRouteKey, defaultPanoramaModelOption, defaultPanoramaRouteKey, defaultVideoModelOption, defaultVideoRouteKey, imageModelOptions, panoramaModelOptions, videoModelOptions]
  );
  const getCanvasConnectionTargetOptions = useCallback(
    (node: CanvasNode): CanvasConnectionTargetOptions & { referenceTotalLimit?: number; referenceCapabilityKnown?: boolean } => {
      if (node.data.kind === "image") {
        const choices = node.data.panorama720 ? panoramaModelOptions : imageModelOptions;
        const routeKey = String(node.data.routeKey || (node.data.panorama720 ? defaultPanoramaRouteKey : defaultImageRouteKey) || "").trim();
        return {
          imageReferenceLimit: getCanvasNodeReferenceImageLimit(node.data),
          referenceCapabilityKnown: Boolean(findCanvasImageModelOption(choices, routeKey))
        };
      }

      if (node.data.kind === "video") {
        node = resolveVideoDefaults(snapshotRef.current, node);
        const routeKey = String(node.data.routeKey || defaultVideoRouteKey || "").trim();
        const option =
          findCanvasVideoModelOption(videoModelOptions, routeKey) ||
          defaultVideoModelOption;
        return {
          imageReferenceLimit: getCanvasNodeReferenceImageLimit(node.data),
          referenceCapabilityKnown: Boolean(findCanvasVideoModelOption(videoModelOptions, routeKey)),
          referenceTotalLimit: (resolveCanvasVideoModeParameterProfile(option, String(node.data.generationMode || ""))?.capabilityProfile || option?.capabilityProfile)?.referenceTotalLimit,
          mediaSlots: resolveCanvasVideoMediaSlots(option, {
            aspectRatio: String(node.data.aspectRatio || defaultVideoAspectRatio),
            resolution: String(node.data.resolution || defaultVideoResolution),
            duration: String(node.data.duration || defaultVideoDuration),
            generationMode: String(node.data.generationMode || ""),
            advanced: node.data.advanced,
            multiPrompt: Array.isArray(node.data.multiPrompt) ? node.data.multiPrompt : undefined
          })
        };
      }

      if (node.data.kind === "audio") {
        const option = findCanvasAudioModelOption(audioModelOptions, String(node.data.routeKey || defaultAudioRouteKey));
        return { mediaSlots: resolveCanvasAudioMediaSlots(option || defaultAudioOption), referenceCapabilityKnown: Boolean(option) };
      }
      return {};
    },
    [
      audioModelOptions, defaultAudioOption, defaultAudioRouteKey,
      imageModelOptions, panoramaModelOptions, defaultImageRouteKey, defaultPanoramaRouteKey,
      defaultVideoModelOption,
      defaultVideoRouteKey,
      getCanvasNodeReferenceImageLimit,
      resolveVideoDefaults,
      videoModelOptions
    ]
  );
  const canvasConnectionOptions = useMemo(
    () => ({ getTargetOptions: getCanvasConnectionTargetOptions, includeUnavailable: true, resolveVideoDefaults,
      getTargetVariants: (node: CanvasNode) => {
        if (node.data.kind !== "video" || pendingStoryboardDuration(node) !== undefined) return [];
        return getCanvasVideoConnectionModeVariants(findCanvasVideoModelOption(videoModelOptions,
          String(node.data.routeKey || defaultVideoRouteKey)), node.data);
      },
      onConnectionRejected: setActionNotice }),
    [getCanvasConnectionTargetOptions, resolveVideoDefaults, videoModelOptions, defaultVideoRouteKey, setActionNotice]
  );
  useLayoutEffect(() => { mentionConnectionOptionsRef.current = canvasConnectionOptions; }, [canvasConnectionOptions]);
  useEffect(() => {
    if (!selectedNodeId) return;
    setSnapshot(current => {
      const target = current.nodes.find(node => node.id === selectedNodeId);
      if (!target || target.data.kind !== "video" || isActiveCanvasRemoteTaskNode(target.data)) return current;
      const normalized = normalizeCanvasVideoReferenceMode(current, target, canvasConnectionOptions);
      return normalized === target ? current : { ...current, nodes: current.nodes.map(node => node === target ? normalized : node) };
    }, undefined, { kind: "content", affectedNodeIds: [selectedNodeId] });
  }, [selectedNodeId, snapshot.nodes, canvasConnectionOptions, setSnapshot]);
  const mentionSuggestions = useMemo(() => {
    if (!selectedNodeId) return [];
    const target = snapshot.nodes.find(node => node.id === selectedNodeId);
    if (!target || target.data.artifactReference) return [];
    return getCanvasConnectedMentionSuggestions(snapshot, selectedNodeId, canvasConnectionOptions)
      .map(item => ({ ...item, group: "connected", groupLabel: "已连接" }));
  }, [snapshot, selectedNodeId, canvasConnectionOptions]);
  const getMentionSuggestions = useCallback(() => {
    if (!selectedNodeId) return [];
    const target = snapshot.nodes.find(node => node.id === selectedNodeId);
    if (!target || target.data.artifactReference) return [];
    const items: PromptMentionSuggestion[] = getCanvasMentionSuggestions(snapshot, selectedNodeId, canvasConnectionOptions);
    const options = getCanvasConnectionTargetOptions(target);
    const allowed = target.data.kind === "image" ? Number(options.imageReferenceLimit) > 0
      : options.mediaSlots?.some(slot => Number(slot.limit) > 0) || target.data.kind === "text";
    const unavailable = options.referenceCapabilityKnown === false;
    items.push({ id: "canvas-subject-library", value: "", label: "主体", description: "从主体库选择参考素材",
      group: "subjects", groupLabel: "主体库", action: "subject-library", disabled: unavailable || !allowed,
      disabledReason: unavailable ? "模型信息未加载，暂不能添加引用" : !allowed ? "当前模型或模式不支持主体参考" : undefined });
    return items;
  }, [snapshot, selectedNodeId, canvasConnectionOptions, getCanvasConnectionTargetOptions]);
  const prepareMentionTransaction = (nodeId: string, resolveReference: (current: CanvasSnapshot, options: CanvasMentionConnectionOptions) => CanvasMentionReferenceResult | null): PromptMentionTransaction => ({
    commit: selection => {
      const current = snapshotRef.current;
      if (currentMentionScopeRef.current !== mentionScope || selectedNodeIdRef.current !== nodeId ||
        String(current.nodes.find(node => node.id === nodeId)?.data.prompt || "") !== selection.value) return null;
      const options = mentionConnectionOptionsRef.current;
      const result = resolveReference(current, options);
      if (!result) { setActionNotice("当前模型不支持此参考素材，或参考数量已满。"); return null; }
      const completed = completeCanvasMentionSelection({ snapshot: current, targetNodeId: nodeId, result, selection, connectionOptions: options });
      if (!completed || "error" in completed) return completed;
      if (!setSnapshot(completed.snapshot, nodeId)) return null;
      return completed;
    }
  });
  const handleMentionSelect = (nodeId: string, suggestion: PromptMentionSuggestion): PromptMentionSelection | null | Promise<PromptMentionSelection | null> => {
    const current = snapshotRef.current;
    const target = current.nodes.find(node => node.id === nodeId);
    if (!target || target.data.artifactReference || selectedNodeIdRef.current !== nodeId) return null;
    if (suggestion.action === "subject-library") {
      closeSubjectMention();
      const options = getCanvasConnectionTargetOptions(target);
      if (options.referenceCapabilityKnown === false) return null;
      const allowedTypes: CanvasMediaType[] = target.data.kind === "image" ? ["image"] : target.data.kind === "text" ? ["image", "video"]
        : [...new Set((options.mediaSlots || []).filter(slot => Number(slot.limit) > 0).map(slot => slot.mediaType))];
      if (!allowedTypes.length) return null;
      return new Promise(resolve => {
        const request = { nodeId, scope: mentionScope, prompt: String(target.data.prompt || ""), allowedTypes, resolve };
        pendingSubjectMention.current = request;
        setSubjectMentionRequest(request);
      });
    }
    return prepareMentionTransaction(nodeId, (latest, options) => {
      const selected = getCanvasMentionSuggestions(latest, nodeId, options).find(item => item.id === suggestion.id);
      if (!selected) return null;
      if (!selected.sourceNodeId) return { snapshot: latest, suggestion: selected };
      return applyCanvasMentionReference({ snapshot: latest, targetNodeId: nodeId, sourceNodeId: selected.sourceNodeId, connectionOptions: options });
    });
  };
  const handleSubjectMentionSelect = (selection: SubjectLibrarySelection) => {
    const request = pendingSubjectMention.current;
    const current = snapshotRef.current;
    const target = request && current.nodes.find(node => node.id === request.nodeId);
    if (!request || request.scope !== mentionScope || !target || selectedNodeIdRef.current !== request.nodeId ||
      String(target.data.prompt || "") !== request.prompt || !request.allowedTypes.includes(selection.type)) { closeSubjectMention(); return; }
    pendingSubjectMention.current = null;
    setSubjectMentionRequest(null);
    request.resolve(prepareMentionTransaction(request.nodeId, (latest, options) => {
      const latestTarget = latest.nodes.find(node => node.id === request.nodeId);
      if (!latestTarget) return null;
      return applyCanvasSubjectMentionReference({ snapshot: latest, targetNodeId: request.nodeId, selection,
        sourceNodeId: createCanvasQuickNodeId(selection.type), position: { x: latestTarget.position.x - 440, y: latestTarget.position.y }, connectionOptions: options });
    }));
  };
  const handleCanvasPanoramaCapture = useCallback((sourceNodeId: string, captures: CanvasPanoramaCapture[]) => {
    if (captures.length === 0) {
      return;
    }
    if (!canAddCanvasNodes(captures.length)) return;
    const sourceNode = snapshotRef.current.nodes.find((node) => node.id === sourceNodeId);
    if (!sourceNode) {
      return;
    }
    const sourceTitle = String(sourceNode.data.title || catalog.mediaNode.imageTools.panoramaTitle);
    const outputNodes = captures.map((capture) => ({
      capture,
      id: createCanvasQuickNodeId("image"),
      title: catalog.mediaEditors.workflow.panoramaCaptureTitle(sourceTitle, capture.label)
    }));
    setSnapshot((current) => {
      const currentSourceNode = current.nodes.find((node) => node.id === sourceNodeId);
      if (!currentSourceNode) {
        return current;
      }
      let next = current;
      outputNodes.forEach((output, index) => {
        next = addCanvasNode(next, {
          id: output.id,
          kind: "image",
          title: output.title,
          position: {
            x: currentSourceNode.position.x + canvasImageShortcutXOffset,
            y: currentSourceNode.position.y + index * 250 - ((captures.length - 1) * 125)
          },
          data: {
            mediaType: "image",
            mediaUrl: "",
            downloadUrl: "",
            source: "panorama-capture",
            canvasRole: "reference",
            status: "running",
            progressLabel: workspaceCopy.derivedImageNotices.savingCaptures(captures.length),
            createdFromNodeIds: [sourceNodeId],
            panoramaCaptureYaw: output.capture.yaw,
            panoramaCapturePitch: output.capture.pitch,
            panoramaCaptureFov: output.capture.fov
          }
        });
        next = connectCanvasNodes(next, {
          source: sourceNodeId,
          sourceHandle: "source",
          target: output.id,
          targetHandle: "target"
        }, canvasConnectionOptions);
      });
      return next;
    });
    void (async () => {
      try {
        const persistedCaptures = await Promise.all(
          outputNodes.map((output) =>
            persistDerivedImage(output.capture.dataUrl, output.title)
          )
        );
        setSnapshot((current) =>
          outputNodes.reduce(
            (next, output, index) => updateCanvasNodeData(next, output.id, {
              mediaUrl: persistedCaptures[index].url,
              downloadUrl: persistedCaptures[index].url,
              assetId: persistedCaptures[index].assetId,
              status: "success",
              progressLabel: undefined,
              errorMessage: undefined
            }),
            current
          )
        );
        showTransientNotice(captures.length === 1
          ? catalog.mediaEditors.workflow.capturedCurrent
          : catalog.mediaEditors.workflow.capturedCardinal);
      } catch (error) {
        const errorMessage = normalizeCanvasNoticeErrorMessage(
          error,
          workspaceCopy.assetNotices.uploadFailed,
          catalog
        );
        setSnapshot((current) =>
          outputNodes.reduce(
            (next, output) => updateCanvasNodeData(next, output.id, {
              status: "failed",
              errorMessage,
              progressLabel: undefined
            }),
            current
          )
        );
        setActionNotice(errorMessage);
      }
    })();
  }, [
    canAddCanvasNodes,
    canvasConnectionOptions,
    catalog,
    persistDerivedImage,
    setSnapshot,
    workspaceCopy.assetNotices.uploadFailed,
    workspaceCopy.derivedImageNotices, setActionNotice, showTransientNotice]);
  const creationDefaults = useCreationPreferences();
  const defaultImageParameters = useMemo(
    () => defaultImageModelOption
      ? resolveCanvasImageParameters(defaultImageModelOption)
      : blankNodeDefaults("image", creationDefaults),
    [defaultImageModelOption, creationDefaults]
  );
  const defaultPanoramaParameters = useMemo(() => resolveCanvasPanoramaParameters(
    defaultPanoramaModelOption, { resolution: panorama720Resolution }
  ) || { aspectRatio: panorama720AspectRatio, resolution: panorama720Resolution }, [defaultPanoramaModelOption]);
  const defaultVideoParameters = useMemo(() => {
    const configured = resolveCanvasVideoParameters(defaultVideoModelOption);
    return defaultVideoModelOption ? configured : {
      ...configured, ...blankNodeDefaults("video", creationDefaults), duration: String(creationDefaults.defaultSeconds)
    };
  }, [defaultVideoModelOption, creationDefaults]);
  const localizedPromptComposerConfigs = useMemo(
    () => getCanvasPromptComposerConfigs(catalog),
    [catalog]
  );
  const getPromptComposerConfig = useCallback(
    (kind: CanvasNodeKind, node: CanvasNode): CanvasPromptComposerConfig | null => {
      if (kind === "text") {
        return null;
      }

      const config = localizedPromptComposerConfigs[kind] ?? null;
      if (!config) {
        return null;
      }
      if (kind === "audio") {
        if (!canCreateAudio) return null;
        return { ...config, variant: "audio", modelOptions: audioModelOptions,
          defaultParameters: { routeKey: defaultAudioRouteKey, ...resolveCanvasSpeechValues(defaultAudioOption?.modelCapability) } };
      }
      if (kind !== "image" && kind !== "video") {
        return config;
      }
      if (kind === "video") {
        const effective = resolveVideoDefaults(snapshotRef.current, node);
        const shot = effective !== node ? effective.data : undefined;
        return {
          ...config,
          variant: "video",
          videoModelNotice: canvasVideoScene ? storyboardVideoModelNotice(effective) : undefined,
          defaultParameters: {
            routeKey: shot?.routeKey ?? defaultVideoRouteKey,
            aspectRatio: shot?.aspectRatio ?? defaultVideoParameters.aspectRatio,
            resolution: shot?.resolution ?? defaultVideoParameters.resolution,
            duration: shot?.duration ?? defaultVideoParameters.duration,
            generationMode: shot?.generationMode ?? defaultVideoParameters.generationMode,
            advanced: defaultVideoParameters.advanced
          },
          modelOptions: videoModelOptions
        };
      }
      if (node.data.panorama720) {
        const availableOptions = buildCanvasPanoramaModelOptions(imageModelOptions, getCanvasImageInputs(node.data).count);
        return {
          ...config,
          panorama720: true,
          defaultParameters: {
            routeKey: defaultPanoramaRouteKey,
            aspectRatio: defaultPanoramaParameters.aspectRatio,
            resolution: defaultPanoramaParameters.resolution
          },
          modelOptions: availableOptions
        };
      }
      return {
        ...config,
        defaultParameters: {
          routeKey: defaultImageRouteKey,
          aspectRatio: defaultImageParameters.aspectRatio,
          resolution: defaultImageParameters.resolution
        },
        modelOptions: imageModelOptions
      };
    },
    [
      defaultImageParameters.aspectRatio,
      defaultImageParameters.resolution,
      defaultImageRouteKey,
      defaultPanoramaParameters.aspectRatio,
      defaultPanoramaParameters.resolution,
      defaultPanoramaRouteKey,
      defaultVideoParameters.aspectRatio,
      defaultVideoParameters.advanced,
      defaultVideoParameters.duration,
      defaultVideoParameters.generationMode,
      defaultVideoParameters.resolution,
      defaultVideoRouteKey,
      imageModelOptions,
      localizedPromptComposerConfigs,
      resolveVideoDefaults,
      canvasVideoScene,
      canCreateAudio, audioModelOptions, defaultAudioRouteKey, defaultAudioOption,
      videoModelOptions
    ]
  );

  const getInitialNodeData = useCallback(
    (kind: CanvasNodeKind): Partial<CanvasNodeData> => ({
      mediaType: kind === "image" || kind === "video" || kind === "audio" ? kind : undefined,
      ...(kind === "audio" ? { routeKey: defaultAudioRouteKey, ...resolveCanvasSpeechValues(defaultAudioOption?.modelCapability) } : {}),
      ...(kind === "image"
        ? {
            aspectRatio: defaultImageParameters.aspectRatio,
            resolution: defaultImageParameters.resolution
          }
        : kind === "video"
          ? {
              aspectRatio: defaultVideoParameters.aspectRatio,
              resolution: defaultVideoParameters.resolution,
              duration: defaultVideoParameters.duration,
              generationMode: defaultVideoParameters.generationMode,
              advanced: defaultVideoParameters.advanced
            }
          : {})
    }),
    [
      defaultImageParameters.aspectRatio,
      defaultImageParameters.resolution,
      defaultAudioRouteKey, defaultAudioOption,
      defaultVideoParameters.advanced,
      defaultVideoParameters.aspectRatio,
      defaultVideoParameters.duration,
      defaultVideoParameters.generationMode,
      defaultVideoParameters.resolution
    ]
  );

  const addNode = (kind: CanvasNodeKind, position?: XYPosition) => {
    if (kind === "audio" && !canCreateAudio) { setActionNotice(audioPermissionNotice); return; }
    if (!canAddCanvasNodes(1)) return;
    setContextMenu(null);
    setConnectionNodeMenu(null);
    setSnapshot((current) =>
      addCanvasNode(current, {
        kind,
        title: getNextCanvasNodeTitle(current, kind, catalog),
        position: position ?? getDefaultNodePosition(current),
        data: getInitialNodeData(kind)
      })
    );
  };
  const addConnectedNode = (kind: CanvasNodeKind) => {
    if (kind === "audio" && !canCreateAudio) { setActionNotice(audioPermissionNotice); return; }
    if (!connectionNodeMenu) {
      return;
    }
    if (!canAddCanvasNodes(1)) return;

    const targetNodeId = createCanvasQuickNodeId(kind);
    const connection = {
      source: connectionNodeMenu.sourceNodeId,
      sourceHandle: connectionNodeMenu.sourceHandle || "source",
      target: targetNodeId,
      targetHandle: "target"
    };
    const selectedSourceNodeIds = selectedNodeIdsRef.current;

    setContextMenu(null);
    setConnectionNodeMenu(null);
    const current = snapshotRef.current;
    const withNode = addCanvasNode(current, {
      id: targetNodeId,
      kind,
      title: getNextCanvasNodeTitle(current, kind, catalog),
      position: connectionNodeMenu.flowPosition,
      data: getInitialNodeData(kind)
    });
    const connected = connectCanvasNodesFromSelection(withNode, connection, selectedSourceNodeIds, canvasConnectionOptions);
    // Admission and node creation are one edit. A rejected batch cannot leave an
    // empty target behind or move selection away from the user's source nodes.
    if (connected === withNode || !setSnapshot(connected)) return;
    selectedNodeIdRef.current = targetNodeId;
    selectedNodeIdsRef.current = [targetNodeId];
    setSelectedNodeId(targetNodeId);
    setSelectedNodeIds([targetNodeId]);
  };
  const resolveImageToolSource = useCallback(async (nodeId: string) => {
    const sourceScope = imageGridScopeRef.current;
    const node = snapshotRef.current.nodes.find((item) => item.id === nodeId);
    if (!node) return "";
    const assetId = String(node.data.assetId || "").trim();
    if (!assetAdapter?.view || !assetToken || !assetId) return getCanvasImageSourceUrl(node.data);

    // A displayed R2 image may outlive its signed URL. Renew access before
    // reading pixels, without recording transient URL changes in undo history.
    const url = await assetAdapter.view(assetToken, assetId);
    if (imageGridScopeRef.current !== sourceScope) return "";
    setDocumentSnapshot((current) => {
      if (imageGridScopeRef.current !== sourceScope ||
        !current.nodes.some((item) => item.id === nodeId && item.data.assetId === assetId)) return current;
      return updateCanvasNodeData(current, nodeId, { mediaUrl: url, downloadUrl: url });
    });
    return url;
  }, [assetAdapter, assetToken, setDocumentSnapshot]);
  const openCanvasImageEditor = useCallback(async (nodeId: string, editor: "crop" | "markup") => {
    setContextMenu(null);
    setConnectionNodeMenu(null);
    setSelectedNodeId(nodeId);
    setImageCropNodeId(null);
    setImageMarkupNodeId(null);
    try {
      if (!await resolveImageToolSource(nodeId)) return;
      if (editor === "crop") setImageCropNodeId(nodeId);
      else setImageMarkupNodeId(nodeId);
    } catch (error) {
      setActionNotice(normalizeCanvasNoticeErrorMessage(error,
        "读取画布图片失败，请重试。", catalog));
    }
  }, [catalog, resolveImageToolSource, setActionNotice]);
  const handleCanvasImageShortcutAction = useCallback(
    (sourceNodeId: string, actionId: CanvasImageShortcutActionId) => {
      if (actionId === "annotate") {
        void openCanvasImageEditor(sourceNodeId, "markup");
        return;
      }

      const action = getCanvasImageShortcutAction(actionId);
      if (!action?.targetKind) {
        return;
      }
      const targetKind = action.targetKind;
      if (!canAddCanvasNodes(1)) return;

      const targetNodeId = createCanvasQuickNodeId(targetKind);
      selectionOverrideNodeIdRef.current = targetNodeId;
      setContextMenu(null);
      setConnectionNodeMenu(null);
      setImageMarkupNodeId(null);
      setImageCropNodeId(null);
      setSelectedNodeId(targetNodeId);
      setSnapshot((current) => {
        const sourceNode = current.nodes.find((node) => node.id === sourceNodeId);
        if (!sourceNode) {
          return current;
        }

        const isPanoramaShortcut = actionId === "panorama-720";
        return applyCanvasImageShortcut(current, {
          actionId,
          sourceNodeId,
          targetNodeId,
          targetTitle: isPanoramaShortcut ? catalog.mediaNode.imageTools.panoramaTitle : getNextCanvasNodeTitle(current, targetKind, catalog),
          targetPosition: getCanvasImageShortcutTargetPosition(sourceNode, actionId),
          initialData: {
            ...getInitialNodeData(targetKind),
            ...(isPanoramaShortcut
              ? {
                  panorama720: true,
                  imagePromptShortcutId: "panorama-720",
                  routeKey: defaultPanoramaRouteKey || undefined,
                  aspectRatio: defaultPanoramaParameters.aspectRatio,
                  resolution: defaultPanoramaParameters.resolution
                }
              : {})
          },
          connectionOptions: canvasConnectionOptions,
          catalog
        });
      });
      window.setTimeout(() => {
        if (selectionOverrideNodeIdRef.current === targetNodeId) {
          selectionOverrideNodeIdRef.current = null;
        }
        setSelectedNodeId(targetNodeId);
      }, 0);
    },
    [canAddCanvasNodes, canvasConnectionOptions, catalog, defaultPanoramaParameters.aspectRatio, defaultPanoramaParameters.resolution, defaultPanoramaRouteKey, getInitialNodeData, openCanvasImageEditor, setSnapshot]
  );
  const handleCanvasSkillSelect = useCallback(async (nodeId: string, action: CanvasSkillAction) => {
    if (!onAgentSkill) return;
    if (snapshotRef.current.nodes.some(node => node.id === nodeId && node.data.artifactReference !== undefined)) { setActionNotice(ARTIFACT_REFERENCE_NOTICE); return; }
    try {
      if (!(await saveLatest())) throw new Error("请先保存当前画布，再使用Skill。");
      const draft = buildCanvasSkillDraft(documentController.getSnapshot().snapshot, nodeId, action);
      onAgentSkill(draft);
      showTransientNotice("已带入画布 Agent，核对内容后点击开始创作。");
    } catch (error) { setActionNotice(error instanceof Error ? error.message : "暂时无法带入Skill。"); }
  }, [onAgentSkill, documentController, saveLatest, setActionNotice, showTransientNotice]);
  const saveVideoTransformSource = useCallback(async (sourceNode: CanvasNode) => {
    if (!(await saveLatest())) throw new Error("请先保存画布后再处理视频。");
    const latest = documentController.getNode(sourceNode.id);
    const identity = (data: CanvasNodeData) => JSON.stringify([
      data.kind, data.mediaType || data.kind, data.assetId || "", data.taskId || "", data.mediaId || data.media_id || ""
    ]);
    if (!latest || identity(latest.data) !== identity(sourceNode.data)) {
      throw new Error("视频来源已变化，请重新选择后再处理。");
    }
  }, [documentController, saveLatest]);
  const handleCanvasVideoExtractFramesShortcut = useCallback(
    async (sourceNodeId: string) => {
      if (!mediaTransformAdapter) {
        setActionNotice(remoteUnavailableNotice);
        return;
      }

      const sourceNode = snapshotRef.current.nodes.find((node) => node.id === sourceNodeId);
      const readySource = isDurableCanvasVideoTransformNodeData(sourceNode?.data);
      if (!sourceNode || !readySource || !documentId) {
        setActionNotice(workspaceCopy.videoToolNotices.chooseVideoFrames);
        return;
      }
      const reservation = reserveCanvasNodes(2);
      if (!reservation) return;

      setContextMenu(null);
      setConnectionNodeMenu(null);
      setImageMarkupNodeId(null);
      setImageCropNodeId(null);
      setVideoShortcutSubmitting({ nodeId: sourceNodeId, action: "extract-frames" });
      setActionNotice(workspaceCopy.videoToolNotices.extractingFrames);
      try {
        await saveVideoTransformSource(sourceNode);
        const response = await mediaTransformAdapter.extractFrames({ documentId, sourceNodeId });
        const frames = ((response.frames || []) as CanvasExtractedVideoFrame[])
          .filter((frame) => String(frame.url || frame.mediaUrl || "").trim());
        if (frames.length === 0) {
          throw new Error(workspaceCopy.videoToolNotices.noFrames);
        }

        const resultNodeIds = frames.slice(0, 2).map((frame) =>
          String(frame.nodeId || "").trim() || createCanvasQuickNodeId("image"));
        const nextSnapshot = applyCanvasVideoFrameExtractionResults(snapshotRef.current, {
          sourceNodeId,
          frames,
          catalog,
          durableSource: true,
          idFactory: (index) => resultNodeIds[index] || createCanvasQuickNodeId("image")
        });
        capacityScope.budget.release(reservation);
        if (!setSnapshot(nextSnapshot)) { setActionNotice(CANVAS_CAPACITY_MESSAGE); return; }
        const firstResultNodeId = resultNodeIds.find((id) => nextSnapshot.nodes.some((node) => node.id === id)) || null;
        if (firstResultNodeId) {
          selectionOverrideNodeIdRef.current = firstResultNodeId;
          selectedNodeIdRef.current = firstResultNodeId;
          selectedNodeIdsRef.current = [firstResultNodeId];
          setSelectedNodeId(firstResultNodeId);
          setSelectedNodeIds([firstResultNodeId]);
          window.setTimeout(() => {
            if (selectionOverrideNodeIdRef.current === firstResultNodeId) {
              selectionOverrideNodeIdRef.current = null;
            }
            selectedNodeIdRef.current = firstResultNodeId;
            selectedNodeIdsRef.current = [firstResultNodeId];
            setSelectedNodeId(firstResultNodeId);
            setSelectedNodeIds([firstResultNodeId]);
          }, 0);
        }
        showTransientNotice(workspaceCopy.videoToolNotices.extractedFrames(Math.min(2, frames.length)));
      } catch (error) {
        setActionNotice(normalizeCanvasNoticeErrorMessage(error, workspaceCopy.videoToolNotices.extractFramesFailed, catalog));
      } finally {
        capacityScope.budget.release(reservation);
        setVideoShortcutSubmitting(null);
      }
    },
    [capacityScope, catalog, documentId, mediaTransformAdapter, remoteUnavailableNotice, reserveCanvasNodes, saveVideoTransformSource, setSnapshot,
      workspaceCopy.videoToolNotices, setActionNotice, showTransientNotice]
  );
  const handleCanvasVideoSeparateAudioShortcut = useCallback(
    async (sourceNodeId: string) => {
      if (!mediaTransformAdapter) {
        setActionNotice(remoteUnavailableNotice);
        return;
      }

      const sourceNode = snapshotRef.current.nodes.find((node) => node.id === sourceNodeId);
      const readySource = isDurableCanvasVideoTransformNodeData(sourceNode?.data);
      if (!sourceNode || !readySource || !documentId) {
        setActionNotice(workspaceCopy.videoToolNotices.chooseVideoAudio);
        return;
      }
      const reservation = reserveCanvasNodes(1);
      if (!reservation) return;

      setContextMenu(null);
      setConnectionNodeMenu(null);
      setImageMarkupNodeId(null);
      setImageCropNodeId(null);
      setVideoShortcutSubmitting({ nodeId: sourceNodeId, action: "separate-audio" });
      setActionNotice(workspaceCopy.videoToolNotices.separatingAudio);
      try {
        await saveVideoTransformSource(sourceNode);
        const response = await mediaTransformAdapter.separateAudio({ documentId, sourceNodeId });
        const audio = response.audio as CanvasSeparatedVideoAudio;
        const audioUrl = String(audio?.url || audio?.mediaUrl || "").trim();
        if (!audioUrl) {
          throw new Error(workspaceCopy.videoToolNotices.noAudio);
        }

        const resultNodeId = String(audio?.nodeId || "").trim() || createCanvasQuickNodeId("audio");
        const nextSnapshot = applyCanvasVideoAudioSeparationResult(snapshotRef.current, {
          sourceNodeId,
          audio,
          targetNodeId: resultNodeId,
          catalog,
          durableSource: true
        });
        capacityScope.budget.release(reservation);
        if (!setSnapshot(nextSnapshot)) { setActionNotice(CANVAS_CAPACITY_MESSAGE); return; }
        if (nextSnapshot.nodes.some((node) => node.id === resultNodeId)) {
          selectionOverrideNodeIdRef.current = resultNodeId;
          selectedNodeIdRef.current = resultNodeId;
          selectedNodeIdsRef.current = [resultNodeId];
          setSelectedNodeId(resultNodeId);
          setSelectedNodeIds([resultNodeId]);
          window.setTimeout(() => {
            if (selectionOverrideNodeIdRef.current === resultNodeId) {
              selectionOverrideNodeIdRef.current = null;
            }
            selectedNodeIdRef.current = resultNodeId;
            selectedNodeIdsRef.current = [resultNodeId];
            setSelectedNodeId(resultNodeId);
            setSelectedNodeIds([resultNodeId]);
          }, 0);
        }
        showTransientNotice(workspaceCopy.videoToolNotices.separatedAudio);
      } catch (error) {
        setActionNotice(normalizeCanvasNoticeErrorMessage(error, workspaceCopy.videoToolNotices.separateAudioFailed, catalog));
      } finally {
        capacityScope.budget.release(reservation);
        setVideoShortcutSubmitting(null);
      }
    },
    [capacityScope, catalog, documentId, mediaTransformAdapter, remoteUnavailableNotice, reserveCanvasNodes, saveVideoTransformSource, setSnapshot,
      workspaceCopy.videoToolNotices, setActionNotice, showTransientNotice]
  );
  const handleCanvasImageMarkupCancel = useCallback((nodeId: string) => {
    setImageMarkupNodeId((current) => (current === nodeId ? null : current));
  }, []);
  const handleCanvasImageCropStart = useCallback((nodeId: string) => {
    void openCanvasImageEditor(nodeId, "crop");
  }, [openCanvasImageEditor]);
  const handleCanvasImageCropCancel = useCallback((nodeId: string) => {
    setImageCropNodeId((current) => (current === nodeId ? null : current));
  }, []);
  const handleCanvasImageCropSave = useCallback(
    (
      sourceNodeId: string,
      cropRegion: CanvasImageCropRegion,
      croppedImageUrl?: string,
      imageDimensions?: CanvasImageCropImageDimensions
    ) => {
      if (!canAddCanvasNodes(1)) return;
      const targetNodeId = createCanvasQuickNodeId("image");
      setImageCropNodeId(null);
      const sourceNode = snapshotRef.current.nodes.find((node) => node.id === sourceNodeId);
      if (!sourceNode) {
        return;
      }
      const sourceTitle = String(sourceNode?.data.title || "Image").trim() || "Image";
      const targetTitle = catalog.mediaEditors.workflow.cropTitle(sourceTitle);
      selectionOverrideNodeIdRef.current = targetNodeId;
      setSnapshot((current) => {
        const currentSourceNode = current.nodes.find((node) => node.id === sourceNodeId);
        if (!currentSourceNode) {
          return current;
        }
        return applyCanvasImageCrop(current, {
          sourceNodeId,
          targetNodeId,
          targetTitle,
          targetPosition: getCanvasImageShortcutTargetPosition(currentSourceNode, "crop"),
          cropRegion,
          imageDimensions,
          pendingLabel: workspaceCopy.derivedImageNotices.cropping
        });
      });
      setSelectedNodeId(targetNodeId);
      window.setTimeout(() => {
        if (selectionOverrideNodeIdRef.current === targetNodeId) {
          selectionOverrideNodeIdRef.current = null;
        }
        setSelectedNodeId(targetNodeId);
      }, 0);
      void (async () => {
        try {
          const derived = await persistDerivedImage(croppedImageUrl || "", targetTitle);
          setSnapshot((current) => {
            const currentSourceNode = current.nodes.find((node) => node.id === sourceNodeId);
            if (!currentSourceNode) {
              return current;
            }
            return applyCanvasImageCrop(current, {
              sourceNodeId,
              targetNodeId,
              targetTitle,
              targetPosition: getCanvasImageShortcutTargetPosition(currentSourceNode, "crop"),
              cropRegion,
              croppedImageUrl: derived.url,
              assetId: derived.assetId,
              imageDimensions
            });
          });
          showTransientNotice(workspaceCopy.derivedImageNotices.cropped);
        } catch (error) {
          const errorMessage = normalizeCanvasNoticeErrorMessage(
            error,
            workspaceCopy.assetNotices.uploadFailed,
            catalog
          );
          setSnapshot((current) => updateCanvasNodeData(current, targetNodeId, {
            status: "failed",
            errorMessage,
            progressLabel: undefined
          }));
          setActionNotice(errorMessage);
        }
      })();
    },
    [canAddCanvasNodes, catalog, persistDerivedImage, setSnapshot, workspaceCopy.assetNotices.uploadFailed, workspaceCopy.derivedImageNotices, setActionNotice, showTransientNotice]
  );
  const handleCanvasImageMarkupSave = useCallback(
    (
      sourceNodeId: string,
      strokes: CanvasImageMarkupStroke[],
      annotatedImageUrl?: string,
      imageDimensions?: CanvasImageMarkupImageDimensions,
      rects?: CanvasImageMarkupRect[],
      texts?: CanvasImageMarkupText[]
    ) => {
      if (!canAddCanvasNodes(1)) return;
      const targetNodeId = createCanvasQuickNodeId("image");
      setImageMarkupNodeId(null);
      setImageCropNodeId(null);
      const sourceNode = snapshotRef.current.nodes.find((node) => node.id === sourceNodeId);
      if (!sourceNode) {
        return;
      }
      const sourceTitle = String(sourceNode?.data.title || "Image").trim() || "Image";
      const targetTitle = catalog.mediaEditors.workflow.markupTitle(sourceTitle);
      selectionOverrideNodeIdRef.current = targetNodeId;
      setSnapshot((current) => {
        const currentSourceNode = current.nodes.find((node) => node.id === sourceNodeId);
        if (!currentSourceNode) {
          return current;
        }
        return applyCanvasImageAnnotation(current, {
          sourceNodeId,
          targetNodeId,
          targetTitle,
          targetPosition: getCanvasImageShortcutTargetPosition(currentSourceNode, "annotate"),
          strokes,
          rects,
          texts,
          imageDimensions,
          pendingLabel: workspaceCopy.derivedImageNotices.annotating
        });
      });
      setSelectedNodeId(targetNodeId);
      window.setTimeout(() => {
        if (selectionOverrideNodeIdRef.current === targetNodeId) {
          selectionOverrideNodeIdRef.current = null;
        }
        setSelectedNodeId(targetNodeId);
      }, 0);
      void (async () => {
        try {
          const derived = await persistDerivedImage(annotatedImageUrl || "", targetTitle);
          setSnapshot((current) => {
            const currentSourceNode = current.nodes.find((node) => node.id === sourceNodeId);
            if (!currentSourceNode) {
              return current;
            }
            return applyCanvasImageAnnotation(current, {
              sourceNodeId,
              targetNodeId,
              targetTitle,
              targetPosition: getCanvasImageShortcutTargetPosition(currentSourceNode, "annotate"),
              strokes,
              rects,
              texts,
              annotationUrl: derived.url,
              assetId: derived.assetId,
              imageDimensions
            });
          });
          showTransientNotice(workspaceCopy.derivedImageNotices.annotated);
        } catch (error) {
          const errorMessage = normalizeCanvasNoticeErrorMessage(
            error,
            workspaceCopy.assetNotices.uploadFailed,
            catalog
          );
          setSnapshot((current) => updateCanvasNodeData(current, targetNodeId, {
            status: "failed",
            errorMessage,
            progressLabel: undefined
          }));
          setActionNotice(errorMessage);
        }
      })();
    },
    [canAddCanvasNodes, catalog, persistDerivedImage, setSnapshot, workspaceCopy.assetNotices.uploadFailed, workspaceCopy.derivedImageNotices, setActionNotice, showTransientNotice]
  );
  const handleCanvasImageGridSplit = useCallback(
    (sourceNodeId: string, rows: number, cols: number) => {
      const sourceNode = snapshot.nodes.find((node) => node.id === sourceNodeId);
      if (!sourceNode) {
        return;
      }
      const normalizedRows = normalizeCanvasImageGridCount(rows);
      const normalizedCols = normalizeCanvasImageGridCount(cols);
      const cropRegions = getCanvasImageGridCropRegions(normalizedRows, normalizedCols);
      if (!canAddCanvasNodes(cropRegions.length)) return;
      const tileIds = cropRegions.map((_region, index) => createCanvasImageGridNodeId(index));
      const sourceImageUrl = getCanvasImageSourceUrl(sourceNode.data);
      const sourceTitle = String(sourceNode.data.title || "Image").trim() || "Image";
      const submissionScope = imageGridScopeRef.current;

      setContextMenu(null);
      setConnectionNodeMenu(null);
      setImageMarkupNodeId(null);
      setImageCropNodeId(null);
      if (sourceImageUrl) {
        setSnapshot((current) => {
          const currentSourceNode = current.nodes.find((node) => node.id === sourceNodeId);
          if (!currentSourceNode) {
            return current;
          }
          return applyCanvasImageGridSplit(current, {
            sourceNodeId,
            rows: normalizedRows,
            cols: normalizedCols,
            originPosition: getCanvasImageGridOriginPosition(currentSourceNode),
            idFactory: (index) => tileIds[index] || createCanvasImageGridNodeId(index),
            titleFactory: (_source, row, col) => `${sourceTitle} ${row + 1}-${col + 1}`,
            pendingLabel: workspaceCopy.derivedImageNotices.splitting(cropRegions.length)
          });
        });
        const firstTileId = tileIds[0];
        if (firstTileId) {
          selectionOverrideNodeIdRef.current = firstTileId;
          setSelectedNodeId(firstTileId);
          window.setTimeout(() => {
            if (selectionOverrideNodeIdRef.current === firstTileId) {
              selectionOverrideNodeIdRef.current = null;
            }
            setSelectedNodeId(firstTileId);
          }, 0);
        }
        void (async () => {
          try {
            const freshSourceUrl = await resolveImageToolSource(sourceNodeId);
            if (imageGridScopeRef.current !== submissionScope) return;
            const renderedTiles = await Promise.all(
              cropRegions.map((cropRegion) => renderCanvasImageCropDataUrl(
                freshSourceUrl,
                cropRegion,
                { token: assetToken }
              ))
            );
            if (renderedTiles.some((tile) => !tile?.url)) {
              throw new Error(workspaceCopy.assetNotices.uploadFailed);
            }
            let uploadErrorMessage = "";
            // Complete one Asset at a time so sibling uploads do not contend
            // for the same storage quota transaction. Keep each saved result.
            for (const [index, tile] of renderedTiles.entries()) {
              if (imageGridScopeRef.current !== submissionScope ||
                !snapshotRef.current.nodes.some((node) => node.id === sourceNodeId)) return;
              const tileId = tileIds[index];
              try {
                const persistedTile = await persistDerivedImage(
                  tile?.url || "",
                  `${sourceTitle} ${Math.floor(index / normalizedCols) + 1}-${(index % normalizedCols) + 1}`
                );
                if (imageGridScopeRef.current !== submissionScope) return;
                setSnapshot((current) => {
                  const currentSourceNode = current.nodes.find((node) => node.id === sourceNodeId);
                  if (imageGridScopeRef.current !== submissionScope || !currentSourceNode ||
                    !current.nodes.some((node) => node.id === tileId)) return current;
                  return updateCanvasNodeData(current, tileId, {
                    mediaUrl: persistedTile.url,
                    downloadUrl: persistedTile.url,
                    sourceUrl: getCanvasImageSourceUrl(currentSourceNode.data),
                    assetId: persistedTile.assetId,
                    renderedCropRegion: cropRegions[index],
                    mediaWidth: tile?.width || 0,
                    mediaHeight: tile?.height || 0,
                    status: "success",
                    progressLabel: undefined,
                    errorMessage: undefined
                  });
                });
              } catch (error) {
                if (imageGridScopeRef.current !== submissionScope) return;
                uploadErrorMessage = normalizeCanvasNoticeErrorMessage(
                  error,
                  workspaceCopy.assetNotices.uploadFailed,
                  catalog
                );
                const errorMessage = uploadErrorMessage;
                setSnapshot((current) => {
                  if (imageGridScopeRef.current !== submissionScope ||
                    !current.nodes.some((node) => node.id === sourceNodeId) ||
                    !current.nodes.some((node) => node.id === tileId)) return current;
                  return updateCanvasNodeData(current, tileId, {
                    status: "failed",
                    errorMessage,
                    progressLabel: undefined
                  });
                });
              }
            }
            if (uploadErrorMessage) setActionNotice(uploadErrorMessage);
            else showTransientNotice(workspaceCopy.derivedImageNotices.split(cropRegions.length));
          } catch (error) {
            if (imageGridScopeRef.current !== submissionScope) return;
            const errorMessage = normalizeCanvasNoticeErrorMessage(
              error,
              workspaceCopy.assetNotices.uploadFailed,
              catalog
            );
            setSnapshot((current) =>
              tileIds.reduce(
                (next, tileId) => updateCanvasNodeData(next, tileId, {
                  status: "failed",
                  errorMessage,
                  progressLabel: undefined
                }),
                current
              )
            );
            setActionNotice(errorMessage);
          }
        })();
      }
    },
    [
      canAddCanvasNodes,
      catalog,
      persistDerivedImage,
      resolveImageToolSource,
      setSnapshot,
      snapshot.nodes,
      assetToken,
      workspaceCopy.assetNotices.uploadFailed,
      workspaceCopy.derivedImageNotices, setActionNotice, showTransientNotice]
  );
  const imageShortcutCommands = useCanvasEventHandlers({ onGridSplit: handleCanvasImageGridSplit,
    onAction: handleCanvasImageShortcutAction, onCrop: handleCanvasImageCropStart,
    onCropSave: handleCanvasImageCropSave, onCropCancel: handleCanvasImageCropCancel,
    onMarkupSave: handleCanvasImageMarkupSave, onMarkupCancel: handleCanvasImageMarkupCancel });
  const canvasImageShortcutRuntime = useMemo(
    () => ({ ...imageShortcutCommands, getActions: canvasImageActions,
      isCropActive: (node: CanvasNode) => imageCropNodeId === node.id,
      isMarkupActive: (node: CanvasNode) => imageMarkupNodeId === node.id }),
    [imageShortcutCommands, imageCropNodeId, imageMarkupNodeId]
  );
  const videoShortcutCommands = useCanvasEventHandlers({ onExtractFrames: handleCanvasVideoExtractFramesShortcut,
    onSeparateAudio: handleCanvasVideoSeparateAudioShortcut });
  const canvasVideoShortcutRuntime = useMemo(
    () => ({ ...videoShortcutCommands, canExtractFrames: canvasVideoTransformReady, canSeparateAudio: canvasVideoTransformReady,
      getSubmittingAction: (node: CanvasNode) => videoShortcutSubmitting?.nodeId === node.id ? videoShortcutSubmitting.action : null }),
    [videoShortcutCommands, videoShortcutSubmitting]
  );
  const handleCanvasAudioEditSave = useCallback(async (
    sourceNodeId: string, file: File, details: CanvasAudioEditDetails, mode: CanvasAudioEditMode,
    expectedSource?: { identity: string; scopeKey?: object }
  ) => {
    if (!assetAdapter || !assetToken) throw new Error(remoteUnavailableNotice);
    const sourceScope = imageGridScopeRef.current;
    const sourceNode = snapshotRef.current.nodes.find(node => node.id === sourceNodeId);
    if (!sourceNode || sourceNode.data.kind !== "audio") throw new Error("原音频已不存在，请重新选择。");
    const sourceIdentity = getCanvasAudioSourceIdentity(sourceNode.data);
    if (expectedSource && (expectedSource.identity !== sourceIdentity || expectedSource.scopeKey !== mediaSyncScope)) {
      throw new DOMException("音频编辑上下文已变化，请重新打开编辑器。", "AbortError");
    }
    const isCurrent = () => imageGridScopeRef.current === sourceScope && capacityScopeRef.current === capacityScope &&
      snapshotRef.current.nodes.some(node => node.id === sourceNodeId && node.data.kind === "audio" &&
        getCanvasAudioSourceIdentity(node.data) === sourceIdentity &&
        node.data.status !== "queued" && node.data.status !== "running" && node.data.status !== "failed");
    const reservation = reserveCanvasNodes(1);
    if (!reservation) throw new Error(CANVAS_CAPACITY_MESSAGE);
    try {
      const { persistCanvasDerivedAudio } = await import("./canvasAudioEditing");
      if (!isCurrent()) throw new DOMException("音频编辑上下文已变化", "AbortError");
      const derived = await persistCanvasDerivedAudio(assetToken, file, assetAdapter.upload);
      if (!isCurrent()) throw new DOMException("音频编辑上下文已变化", "AbortError");
      const targetNodeId = createCanvasQuickNodeId("audio");
      const title = mode === "trim" ? `${sourceNode.data.title} 截取` : `${sourceNode.data.title} ${details.speed}×`;
      capacityScope.budget.release(reservation);
      let applied = false;
      const accepted = setSnapshot(current => {
        const next = applyCanvasAudioEdit(current, { sourceNodeId, targetNodeId, title, ...derived,
          durationSeconds: details.durationSeconds, mode, details });
        applied = next !== current;
        return next;
      });
      if (!accepted || !applied) throw new Error("处理后的音频已保存到资产，暂时无法添加到当前画布。");
      selectedNodeIdRef.current = targetNodeId;
      selectedNodeIdsRef.current = [targetNodeId];
      setSelectedNodeId(targetNodeId);
      setSelectedNodeIds([targetNodeId]);
      showTransientNotice(mode === "trim" ? "截取后的音频已保存。" : "变速后的音频已保存。");
    } finally {
      capacityScope.budget.release(reservation);
    }
  }, [assetAdapter, assetToken, capacityScope, mediaSyncScope, remoteUnavailableNotice, reserveCanvasNodes, setSnapshot, showTransientNotice]);
  const resolveCanvasAudioEditSource = useCallback(async (nodeId: string) => {
    const scope = imageGridScopeRef.current;
    const node = snapshotRef.current.nodes.find(item => item.id === nodeId);
    if (!node || node.data.kind !== "audio") throw new Error("原音频已不存在，请重新选择。");
    const assetId = String(node.data.assetId || "").trim();
    const identity = getCanvasAudioSourceIdentity(node.data);
    const url = assetId && assetAdapter?.view && assetToken
      ? await assetAdapter.view(assetToken, assetId)
      : String(node.data.mediaUrl || "");
    if (imageGridScopeRef.current !== scope || !snapshotRef.current.nodes.some(item => item.id === nodeId &&
      getCanvasAudioSourceIdentity(item.data) === identity)) throw new DOMException("音频来源已变化", "AbortError");
    return url;
  }, [assetAdapter, assetToken]);
  const audioShortcutCommands = useCanvasEventHandlers({ onSave: handleCanvasAudioEditSave, resolveSource: resolveCanvasAudioEditSource });
  const canvasAudioShortcutRuntime = useMemo(() => ({ ...audioShortcutCommands, scopeKey: mediaSyncScope }), [audioShortcutCommands, mediaSyncScope]);
  const updateNodeData = (nodeId: string, data: Partial<CanvasNodeData>, textEditKey?: string) => {
    textEditKeyRef.current = textEditKey;
    try {
      setSnapshot(current => {
        if (current.nodes.some(node => node.id === nodeId && node.data.artifactReference !== undefined)) {
          setActionNotice(ARTIFACT_REFERENCE_NOTICE); return current;
        }
        return updateCanvasNodeData(current, nodeId, data, canvasConnectionOptions);
      }, undefined, { kind: "content", affectedNodeIds: [nodeId] });
    } finally { textEditKeyRef.current = undefined; }
  };
  const setNodeSubmitting = (nodeId: string, submitting: boolean) => {
    setSubmittingNodeIds((current) => {
      const next = new Set(current);
      if (submitting) {
        next.add(nodeId);
      } else {
        next.delete(nodeId);
      }
      return next;
    });
  };
  const handleCreateManualTextNode = (sourceNodeId: string) => {
    const sourceNode = snapshotRef.current.nodes.find((item) => item.id === sourceNodeId);
    if (sourceNode?.data.artifactReference !== undefined) { setActionNotice(ARTIFACT_REFERENCE_NOTICE); return; }
    if (!sourceNode || sourceNode.data.kind !== "text") {
      return;
    }

    const targetNodeId = createCanvasQuickNodeId("text");
    const sourceNodeWidth = Math.max(
      Number(sourceNode.measured?.width) || Number(sourceNode.width) || 348,
      348
    );

    setActionNotice("");
    selectedNodeIdRef.current = targetNodeId;
    selectedNodeIdsRef.current = [targetNodeId];
    setSelectedNodeId(targetNodeId);
    setSelectedNodeIds([targetNodeId]);
    setSnapshot((current) => {
      const withManualTextNode = addCanvasNode(current, {
        id: targetNodeId,
        kind: "text",
        title: getNextCanvasNodeTitle(current, "text", catalog),
        position: {
          x: sourceNode.position.x + sourceNodeWidth + 96,
          y: sourceNode.position.y
        },
        data: {
          ...getInitialNodeData("text"),
          source: "manual",
          outputText: "",
          status: "idle"
        }
      });

      return reconcileCanvasGroups({
        ...withManualTextNode,
        nodes: withManualTextNode.nodes
          .filter((node) => node.id !== sourceNodeId)
          .map((node) => ({
            ...node,
            selected: node.id === targetNodeId
          })),
        edges: withManualTextNode.edges.filter(
          (edge) => edge.source !== sourceNodeId && edge.target !== sourceNodeId
        )
      });
    });
  };
  const handleManualTextChange = (nodeId: string, text: string) => {
    const normalizedText = String(text);
    updateNodeData(nodeId, {
      outputText: normalizedText,
      status: normalizedText.trim() ? "success" : "idle",
      source: "manual",
      taskId: undefined,
      model: undefined,
      providerId: undefined,
      credentialLabel: undefined,
      errorMessage: "",
      completedAt: normalizedText.trim() ? new Date().toISOString() : undefined
    }, `text:${nodeId}`);
  };
  const handleTextContentChange = (nodeId: string, text: string) => {
    const node = documentController.getNode(nodeId);
    if (node?.type !== "text" || node.data.kind !== "text" ||
      node.data.status === "running" || node.data.status === "queued" || submittingNodeIds.has(nodeId)) return;
    updateNodeData(nodeId, { outputText: String(text) }, `text:${nodeId}`);
  };
  const handleNodeTitleChange = (nodeId: string, title: string) => {
    const node = documentController.getNode(nodeId);
    if (!node) return;
    const normalizedTitle = Array.from(String(title).trim()).slice(0, 200).join("");
    if (!normalizedTitle || Array.from(normalizedTitle).some(character => {
      const code = character.codePointAt(0)!;
      return code < 32 || code === 127 || code >= 0xD800 && code <= 0xDFFF;
    })) return;
    updateNodeData(nodeId, { title: normalizedTitle, titleEdited: true });
  };
  const handleTextBackgroundChange = (nodeId: string, background: CanvasTextBackground) => {
    if (!CANVAS_TEXT_BACKGROUNDS.includes(background)) return;
    setSnapshot(current => {
      const node = current.nodes.find(item => item.id === nodeId);
      if (node?.type !== "text" || node.data.kind !== "text") return current;
      return updateCanvasNodeData(current, nodeId, { textBackground: background }, canvasConnectionOptions);
    });
  };
  // Preserve server cooldowns, never URLs, across documents. Asset batches
  // and task-specific signatures have separate server counters.
  const previewBudgetRef = useRef<{ key: string; assets: CanvasPreviewScope["budget"]; tasks: CanvasPreviewScope["budget"] } | null>(null);
  const syncCanvasTasks = useCallback(async (
    options: { preserveCompletedMedia?: boolean; nodeId?: string } = {}
  ) => {
    if (!taskAdapter || !taskToken || !taskScopeKey) {
      return false;
    }
    const scope = mediaSyncScope;
    try {
      const currentSnapshot = snapshotRef.current;
      const taskSnapshot = options.nodeId
        ? { ...currentSnapshot, nodes: currentSnapshot.nodes.filter(node => node.id === options.nodeId) }
        : options.preserveCompletedMedia
          ? { ...currentSnapshot, nodes: currentSnapshot.nodes.filter(node => {
            if (isActiveCanvasRemoteTaskNode(node.data)) return true;
            if (!needsCanvasTaskPreviewRecovery(node)) return false;
            const key = canvasTaskPreviewRecoveryKey(node), attempts = taskPreviewRecovery.attempts.get(key) ?? 0;
            // Signing can fail after Task success. Allow six recovery polls;
            // an unavailable/deleted result still has its explicit refresh action.
            if (attempts >= canvasTaskPreviewRecoveryLimit) return false;
            taskPreviewRecovery.attempts.set(key, attempts + 1);
            return true;
          }) }
        : currentSnapshot;
      if (taskSnapshot.nodes.length === 0) return false;
      const owner = previewQueueRef.current;
      const tasks = owner?.scope === scope
        ? await taskAdapter.refresh(taskToken, taskSnapshot, owner.views)
        : await taskAdapter.refresh(taskToken, taskSnapshot);
      if (tasks.length === 0 || !scope || mediaSyncScopeRef.current !== scope) {
        return true;
      }
      setDocumentSnapshot((current) => {
        if (mediaSyncScopeRef.current !== scope) return current;
        // A request started before another generation must not restore the old output.
        const currentById = new Map(current.nodes.map(node => [node.id, node]));
        const unchangedNodes = taskSnapshot.nodes.filter(node => currentById.has(node.id) &&
          currentById.get(node.id)?.data.taskId === node.data.taskId &&
          !(currentById.get(node.id)?.data.status === "queued" && node.data.status !== "queued"));
        const liveTaskIds = new Set(unchangedNodes.map(node => String(node.data.taskId || "")));
        const liveNodeIds = new Set(unchangedNodes.map(node => node.id));
        return applyCanvasTaskUpdates(current, tasks.filter(task => liveTaskIds.has(String(task.taskId || task.id || "")) ||
          liveNodeIds.has(String((task as { canvasNodeId?: string }).canvasNodeId || ""))), {
          ...options, catalog, redactPrivateRouting: true
        });
      });
    } catch {
      // Polling is opportunistic; the next refresh can recover without disrupting canvas edits.
    }
    return true;
  }, [catalog, mediaSyncScope, setDocumentSnapshot, taskAdapter, taskScopeKey, taskToken, taskPreviewRecovery]);
  type PreviewAccess = Pick<V2AssetAccess, "url" | "posterUrl" | "playbackUrl" | "previewVariants" | "previewPending"> & { expiresAt?: string };
  type PreviewResponse = { access: PreviewAccess; type: string; previewPending?: boolean };
  const previewContextRef = useRef({ assetAdapter, assetToken, canvasConnectionOptions, setDocumentSnapshot, canvasViewport, selectedNodeId });
  useLayoutEffect(() => { previewContextRef.current = { assetAdapter, assetToken, canvasConnectionOptions, setDocumentSnapshot, canvasViewport, selectedNodeId }; },
    [assetAdapter, assetToken, canvasConnectionOptions, setDocumentSnapshot, canvasViewport, selectedNodeId]);
  const previewQueueRef = useRef<{ scope: object; views: CanvasPreviewScope; queue: ReturnType<typeof createCanvasAssetPreviewQueue<PreviewResponse>>;
    invalidate: (ids: string[]) => void; updateVisibility: () => void } | null>(null);
  const canReadCanvasAssets = Boolean(assetToken && (assetAdapter?.viewAccess || assetAdapter?.view));
  useLayoutEffect(() => {
    if (!canReadCanvasAssets) return;
    const scope = mediaSyncScope;
    const key = JSON.stringify([scope.documentScopeKey, scope.assetScopeKey]);
    if (previewBudgetRef.current?.key !== key) {
      previewBudgetRef.current = { key, assets: createCanvasPreviewBudget(), tasks: createCanvasPreviewBudget() };
    }
    const { assets: budget, tasks } = previewBudgetRef.current;
    const controller = new AbortController();
    const views = { budget: tasks, signal: controller.signal };
    const isPaused = () => document.visibilityState === "hidden";
    let visible = new Set<string>();
    const isVisible = (id: string) => visible.has(id);
    const cachedAccess = new Map<string, { access: PreviewAccess; type: string; expiresAt: number }>();
    let indexedNodes: CanvasSnapshot["nodes"] | null = null, relevantIds = new Set<string>();
    const isRelevant = (id: string) => {
      if (mediaSyncScopeRef.current !== scope || !previewContextRef.current.assetToken) return false;
      const current = snapshotRef.current;
      if (indexedNodes !== current.nodes) {
        indexedNodes = current.nodes;
        const key = getCanvasReferenceAssetRefreshKey("preview", current);
        relevantIds = new Set(key ? key.slice("preview:".length).split(",") : []);
        for (const node of current.nodes) { const assetId = String(node.data.assetId || "").trim(); if (assetId) relevantIds.add(assetId); }
      }
      return relevantIds.has(id);
    };
    const expiryScheduler = createCanvasPreviewExpiryScheduler({ isRelevant, shouldRefresh: id => !isPaused() && isVisible(id),
      refresh: ids => {
        ids.forEach(id => cachedAccess.delete(id));
        void queue.refresh(ids);
      }
    });
    const acceptBatch = (ready: CanvasPreviewResult<PreviewResponse>[]) => {
      const assets: AssetItem[] = [];
      for (const { id, result: response, background } of ready) {
        const previous = cachedAccess.get(id);
        let access = response.access;
        const reuse = background && previous && previous.expiresAt > Date.now() + 30000;
        if (reuse) {
          // Polling must not reload the large original or an already available
          // thumbnail merely because the server issued a different signature.
          access = { ...access, url: previous.access.url,
            ...(access.posterUrl && previous.access.posterUrl ? { posterUrl: previous.access.posterUrl } : {}),
            ...(access.playbackUrl && previous.access.playbackUrl ? { playbackUrl: previous.access.playbackUrl } : {}),
            ...(access.previewVariants ? { previewVariants: access.previewVariants.map(item => ({ ...item,
              url: previous.access.previewVariants?.find(old => old.width === item.width && old.height === item.height)?.url ?? item.url })) } : {}) };
        }
        const expiresAt = Date.parse(response.access.expiresAt ?? "");
        const effectiveExpiry = reuse ? Math.min(previous.expiresAt, expiresAt) : expiresAt;
        cachedAccess.set(id, { access, type: response.type, expiresAt: effectiveExpiry });
        expiryScheduler.schedule(id, Number.isFinite(effectiveExpiry) ? new Date(effectiveExpiry).toISOString() : undefined);
        assets.push({ id, type: response.type, ...v2AssetPreviewFields(access, response.type) });
      }
      const context = previewContextRef.current;
      context.setDocumentSnapshot(current => {
        if (mediaSyncScopeRef.current !== scope) return current;
        const live = assets.filter(asset => isRelevant(asset.id));
        if (!live.length) return current;
        const changedIds = new Set(live.map(asset => asset.id));
        const referenceAssets = [...cachedAccess].map(([id, entry]) => ({ id, type: entry.type, publicUrl: entry.access.url }));
        let next = applyCanvasAssetReferenceUpdates(current, live, { referenceAssets });
        for (const node of next.nodes) if (changedIds.has(String(node.data.assetId || "").trim()) && ["image", "video", "audio"].includes(node.data.kind)) {
          next = syncCanvasConnectedSourceTargets(next, node.id, { ...context.canvasConnectionOptions, preserveTaskInputs: true });
        }
        return next;
      });
    };
    const previewResponse = (id: string, access: PreviewAccess): PreviewResponse => {
      const node = snapshotRef.current.nodes.find(item => String(item.data.assetId || "").trim() === id);
      const type = String(node?.data.mediaType || node?.data.kind || "image").trim() || "image";
      return { access, type, previewPending: access.previewPending };
    };
    const queue = createCanvasAssetPreviewQueue<PreviewResponse>({ isRelevant, isVisible, isPaused, budget,
      request: async id => {
        const { assetToken: token, assetAdapter: adapter } = previewContextRef.current;
        if (!token || !adapter) throw new Error("Asset preview scope ended");
        const access = adapter.viewAccess ? await adapter.viewAccess(token, id) : { url: await adapter.view!(token, id) };
        return previewResponse(id, access);
      },
      requestBatch: scope.assetAdapter?.viewBatch ? async ids => {
        const { assetToken: token, assetAdapter: adapter } = previewContextRef.current;
        if (!token || !adapter?.viewBatch) throw new Error("Asset preview scope ended");
        const batch = await adapter.viewBatch(token, ids, controller.signal);
        return new Map([...batch].map(([id, access]) => [id, previewResponse(id, access)]));
      } : undefined,
      accept: (id, result, background) => acceptBatch([{ id, result, background }]),
      acceptBatch
    });
    // Measure on resize only. A response can update hundreds of node URLs
    // without changing the viewport or requiring synchronous DOM layout.
    const element = workspaceRef.current;
    let width = element?.clientWidth || window.innerWidth, height = element?.clientHeight || window.innerHeight;
    const updateVisibility = () => {
      const { canvasViewport, selectedNodeId } = previewContextRef.current;
      visible = getCanvasVisiblePreviewIds(snapshotRef.current, canvasViewport, width, height, selectedNodeId);
      for (const id of cachedAccess.keys()) if (!isRelevant(id)) cachedAccess.delete(id);
      expiryScheduler.check();
      queue.prune();
    };
    const resize = () => {
      width = element?.clientWidth || window.innerWidth;
      height = element?.clientHeight || window.innerHeight;
      updateVisibility();
    };
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    if (element && observer) observer.observe(element);
    else window.addEventListener("resize", resize);
    const owned = { scope, views, queue, updateVisibility, invalidate: (ids: string[]) => ids.forEach(id => cachedAccess.delete(id)) };
    previewQueueRef.current = owned;
    window.addEventListener("focus", updateVisibility);
    document.addEventListener("visibilitychange", updateVisibility);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("focus", updateVisibility);
      document.removeEventListener("visibilitychange", updateVisibility);
      controller.abort(); expiryScheduler.dispose(); queue.dispose(); cachedAccess.clear();
      if (previewQueueRef.current === owned) previewQueueRef.current = null;
    };
  }, [mediaSyncScope, canReadCanvasAssets]);
  useLayoutEffect(() => { previewQueueRef.current?.updateVisibility(); },
    [canvasViewport, selectedNodeId, mediaSyncScope, canReadCanvasAssets, snapshot.nodes, snapshot.edges]);
  const syncCanvasReferenceAssets = useCallback((assetIds: string[], force = false) => {
    const owned = previewQueueRef.current;
    if (!owned || owned.scope !== mediaSyncScope) return Promise.resolve();
    if (force) owned.invalidate(assetIds);
    return force ? owned.queue.prioritize(assetIds) : owned.queue.ensure(assetIds);
  }, [mediaSyncScope]);
  const handleRefreshMediaNode = useCallback((nodeId: string) => {
    const node = snapshotRef.current.nodes.find((item) => item.id === nodeId);
    const assetId = String(node?.data.assetId || "").trim();
    const taskId = String(node?.data.taskId || "").trim();
    const work: Promise<unknown>[] = [];
    if (taskAdapter && taskToken && taskId) work.push(syncCanvasTasks({ nodeId }));
    if ((assetAdapter?.viewAccess || assetAdapter?.view) && assetToken && assetId) work.push(syncCanvasReferenceAssets([assetId], true));
    if (work.length) return Promise.allSettled(work).then(() => undefined);
    setActionNotice(remoteUnavailableNotice);
  }, [assetAdapter, assetToken, remoteUnavailableNotice, syncCanvasReferenceAssets, syncCanvasTasks, taskAdapter, taskToken, setActionNotice]);
  const referencePreviewRecoveryRef = useRef({ scope: mediaSyncScope, attempts: new Map<string, number>() });
  const handleRefreshReferencePreview = useCallback((nodeId: string, failedUrl: string) => {
    if (mediaSyncScopeRef.current !== mediaSyncScope || selectedNodeIdRef.current !== nodeId) return;
    const current = snapshotRef.current;
    const matchesUrl = (url: unknown) => typeof url === "string" && Boolean(url) && resolveRuntimeUrl(url) === resolveRuntimeUrl(failedUrl);
    const references = getCanvasMentionSuggestions(current, nodeId, mentionConnectionOptionsRef.current).filter(reference => {
      if (matchesUrl(reference.previewUrl)) return true;
      const source = current.nodes.find(node => node.id === reference.sourceNodeId)?.data;
      return source && [source.downloadUrl, source.thumbnailUrl, source.posterUrl,
        ...(source.previewVariants?.map(variant => variant.url) || [])].some(matchesUrl);
    });
    if (referencePreviewRecoveryRef.current.scope !== mediaSyncScope) {
      referencePreviewRecoveryRef.current = { scope: mediaSyncScope, attempts: new Map() };
    }
    const attempts = referencePreviewRecoveryRef.current.attempts;
    const now = Date.now();
    for (const [key, lastAttempt] of attempts) if (now - lastAttempt >= 30000) attempts.delete(key);
    for (const reference of references) {
      const key = reference.assetId || reference.sourceNodeId;
      if (!key || now - (attempts.get(key) ?? -Infinity) < 30000) continue;
      attempts.set(key, now);
      // One Asset can appear in the stack, several @ tags, and a hover preview.
      // Bound recovery per identity, including newly issued but still broken URLs.
      if (reference.assetId) void syncCanvasReferenceAssets([reference.assetId], true);
      else if (reference.sourceNodeId) void handleRefreshMediaNode(reference.sourceNodeId);
    }
  }, [handleRefreshMediaNode, mediaSyncScope, syncCanvasReferenceAssets]);
  const handleDownloadCanvasNode = useCallback(async (nodeId: string) => {
    const node = snapshotRef.current.nodes.find((item) => item.id === nodeId);
    const assetId = String(node?.data.assetId || "").trim();
    if (node && assetId && assetAdapter && assetToken) {
      await assetAdapter.download(assetToken, {
        id: assetId,
        type: String(node.data.mediaType || node.data.kind || "image"),
        originalName: String(node.data.originalName || node.data.title || "").trim() || null,
        publicUrl: String(node.data.mediaUrl || "").trim() || null,
        source: String(node.data.source || "asset").trim() || "asset"
      });
      return;
    }
    const taskId = String(node?.data.taskId || "").trim();
    if (node && taskId && taskAdapter && taskToken) {
      await taskAdapter.download(taskToken, taskId);
      return;
    }
    throw new Error(remoteUnavailableNotice);
  }, [assetAdapter, assetToken, remoteUnavailableNotice, taskAdapter, taskToken]);
  const handleSubmitNodePrompt = async (
    nodeId: string,
    options: { preserveActionNotice?: boolean } = {}
  ): Promise<boolean> => {
    const currentSnapshot = snapshotRef.current;
    const storedNode = currentSnapshot.nodes.find((item) => item.id === nodeId);
    const node = storedNode ? normalizeCanvasVideoReferenceMode(currentSnapshot, storedNode, canvasConnectionOptions) : undefined;
    const visiblePrompt = String(node?.data.prompt || "").trim();
    const preserveActionNotice = Boolean(options.preserveActionNotice);

    if (!storedNode || !node || !visiblePrompt) {
      return false;
    }
    const originalData = storedNode.data;
    // A temporary queue state and its rollback are not user edits. An undo
    // must never bring back a "queued" node with no submitted Task.
    const updateSubmissionState = (patch: Partial<CanvasNodeData>) => setSnapshot(current => {
      const target = current.nodes.find(item => item.id === nodeId);
      if (!target || target.data.artifactReference || target.data.kind !== originalData.kind) return current;
      return updateCanvasNodeData(current, nodeId, patch, canvasConnectionOptions);
    }, undefined, { kind: "content", affectedNodeIds: [nodeId], recordHistory: false });
    const restoreRejectedGeneration = () => {
      const output = Object.fromEntries(Object.keys(canvasGenerationOutputReset).map(key =>
        [key, originalData[key as keyof CanvasNodeData]])) as Partial<CanvasNodeData>;
      updateSubmissionState({ ...output, ...(originalData.kind === "text" ? {
        outputText: originalData.outputText, sourceMedia: originalData.sourceMedia, sourceMediaNodeIds: originalData.sourceMediaNodeIds
      } : {}), status: originalData.status ?? "idle",
        progress: originalData.progress, errorMessage: originalData.errorMessage ?? "" });
    };
    const saveBeforeGeneration = async () => {
      const requested = canvasGenerationDraftKey(documentController.getSnapshot().snapshot, nodeId);
      const saved = await saveLatest();
      if (capacityScopeRef.current !== capacityScope || documentController.getSnapshot().loadedDocumentId !== documentId) return false;
      const current = documentController.getNode(nodeId);
      if (!current || current.data.kind !== originalData.kind) return false;
      if (saved && requested && requested === canvasGenerationDraftKey(documentController.getSnapshot().snapshot, nodeId)) return true;
      // No quote or generation was attempted. Revert the optimistic output reset
      // only while this node still owns it, keeping newer edits and replacements.
      panoramaPendingPreviewNodeIdsRef.current.delete(nodeId);
      if (originalData.kind === "text" ? current.data.status === "running" && !current.data.outputText
        : current.data.status === "queued" && !current.data.taskId && !current.data.assetId) restoreRejectedGeneration();
      if (saved) setActionNotice("保存期间生成内容已变化，本次生成未提交。请核对提示词和参考素材后再次生成。");
      else showSyncBlockedNotice("本次生成未提交，请在画布同步后再次生成。");
      return false;
    };
    const handleAdmissionRejection = (error: unknown) => {
      const unavailableInput = getRequestErrorCode(error) === "CANVAS_DOCUMENT_REFERENCE_UNAVAILABLE";
      if (!unavailableInput && !["STUDIO_CANCELLED", "STUDIO_UNCONFIGURED"].includes(String(getRequestErrorCode(error)))) return false;
      if (capacityScopeRef.current !== capacityScope || documentController.getSnapshot().documentId !== documentId) return true;
      panoramaPendingPreviewNodeIdsRef.current.delete(nodeId);
      restoreRejectedGeneration();
      if (unavailableInput) setActionNotice("本次生成未提交。请替换或移除当前节点中不可用的参考素材，再次生成。");
      else if (getRequestErrorCode(error) !== "STUDIO_CANCELLED") setActionNotice("请先配置模型服务。");
      return true;
    };
    const inputIds = new Set([nodeId, node.data.promptSourceNodeId, ...(node.data.contextNodeIds ?? []), ...(node.data.referenceNodeIds ?? []),
      ...(node.data.contextItems?.map(item => item.nodeId) ?? []), ...currentSnapshot.edges.filter(edge => edge.target === nodeId).map(edge => edge.source)]);
    if (currentSnapshot.nodes.some(item => inputIds.has(item.id) && item.data.artifactReference !== undefined)) {
      setActionNotice(ARTIFACT_REFERENCE_NOTICE); return false;
    }
    if (node.data.kind === "audio" && !canCreateAudio) { setActionNotice(audioPermissionNotice); return false; }
    if (isActiveCanvasRemoteTaskNode(node.data)) {
      return false;
    }
    if (node.data.kind === "video") {
      const mismatch = storyboardVideoModelNotice(node);
      if (mismatch) {
        setActionNotice(canvasVideoScene ? mismatch : "正在等待画布视频模型目录，请稍后重试。");
        return false;
      }
      const admission = admitCanvasConnectionSelection(currentSnapshot, node, [], canvasConnectionOptions);
      if ("error" in admission) { setActionNotice(admission.error); return false; }
    }
    if (node !== storedNode) updateNodeData(nodeId, node.data);

    const useV2VideoGeneration = Boolean(
      node.data.kind === "video" && generationAdapter && generationToken && documentId
    );
    const useV2TextGeneration = Boolean(
      node.data.kind === "text" && generationAdapter && generationToken && documentId
    );
    const useV2ImageGeneration = Boolean(
      node.data.kind === "image" && generationAdapter && generationToken && documentId
    );
    const useV2AudioGeneration = Boolean(node.data.kind === "audio" && generationAdapter && generationToken && documentId && v2CanvasAudioCatalog);
    if (!useV2VideoGeneration && !useV2TextGeneration && !useV2ImageGeneration && !useV2AudioGeneration) {
      const message = remoteUnavailableNotice;
      setActionNotice(message);
      updateSubmissionState({
        status: "failed",
        errorMessage: message
      });
      return false;
    }

    if (useV2AudioGeneration && generationAdapter && documentId && v2CanvasAudioCatalog) {
      const option = findCanvasAudioModelOption(audioModelOptions, node.data.routeKey || defaultAudioRouteKey) || defaultAudioOption;
      const routeKey = resolveCanvasAudioRouteKey(option);
      const parameters = resolveCanvasSpeechValues(option?.modelCapability, node.data);
      const submissionScope = audioScopeRef.current;
      const submissionKey = `${documentId}:${nodeId}`;
      setNodeSubmitting(submissionKey, true);
      if (!preserveActionNotice) setActionNotice("");
      updateSubmissionState({ ...canvasGenerationOutputReset, ...parameters, routeKey, status: "queued", progress: 0,
        mediaType: "audio", errorMessage: "" });
      try {
        if (!await saveBeforeGeneration()) return false;
        if (audioScopeRef.current !== submissionScope) return false;
        const item = await generationAdapter.submitAudio({ documentId, nodeId, catalog: v2CanvasAudioCatalog, routeKey, ...parameters });
        if (audioScopeRef.current !== submissionScope) return true;
        updateSubmissionState({ taskId: item.taskId, routeKey: item.routeKey, status: item.status, mediaId: item.result?.mediaId,
          media_id: item.result?.mediaId, assetId: item.result?.assetId, errorMessage: "", providerId: undefined, credentialLabel: undefined, model: undefined });
        void syncCanvasTasks();
        return true;
      } catch (error) {
        if (audioScopeRef.current !== submissionScope) return false;
        if (handleAdmissionRejection(error)) return false;
        const message = normalizeCanvasNoticeErrorMessage(error, catalog.generationNotices.failed.audio, catalog);
        setActionNotice(message); updateSubmissionState({ status: "failed", errorMessage: message }); return false;
      } finally { setNodeSubmitting(submissionKey, false); }
    }

    if (node.data.kind === "image") {
      const isPanorama720 = Boolean(node.data.panorama720);
      const { count: referenceCount } = getCanvasImageInputs(node.data);
      const availableImageModelOptions = isPanorama720
        ? buildCanvasPanoramaModelOptions(imageModelOptions, referenceCount)
        : imageModelOptions;
      const fallbackImageRouteKey = isPanorama720 ? defaultPanoramaRouteKey : defaultImageRouteKey;
      const fallbackImageModelOption = isPanorama720 ? defaultPanoramaModelOption : defaultImageModelOption;
      const imageRouteKey = String(node.data.routeKey || fallbackImageRouteKey || "").trim();
      if (isPanorama720 && isCanvasPanoramaModelSelectionUnavailable(availableImageModelOptions, node.data.routeKey)) {
        setActionNotice("原模型已下架或不再支持当前全景设置，请重新选择模型。");
        return false;
      }
      const selectedImageProduct =
        findCanvasImageModelOption(availableImageModelOptions, imageRouteKey) ||
        (isPanorama720 ? availableImageModelOptions[0] : fallbackImageModelOption);
      if (isPanorama720 && !selectedImageProduct) {
        setActionNotice("暂无支持当前参考图和全景画幅的模型，需要 2:1 或 21:9 宽幅兼容能力。");
        return false;
      }
      const hasReferenceImages = referenceCount > 0;
      const imageModelOption = resolveCanvasImageModeParameterProfile(selectedImageProduct, { hasReferenceImages });
      const resolvedImageRouteKey = resolveCanvasImageRouteKey(imageModelOption, { hasReferenceImages }) || imageRouteKey;
      const narrativeSubjectImage = node.data.source === "narrative-subject";
      const imageParameters = isPanorama720
        ? resolveCanvasPanoramaParameters(imageModelOption, { resolution: String(node.data.resolution || panorama720Resolution) })
        : narrativeSubjectImage
          ? resolveCanvasImageParametersForAspectRatio(imageModelOption, "16:9", String(node.data.resolution || defaultImageParameters.resolution || "").trim())
          : resolveCanvasImageParameters(imageModelOption, {
              aspectRatio: String(node.data.aspectRatio || defaultImageParameters.aspectRatio || "").trim(),
              resolution: String(node.data.resolution || defaultImageParameters.resolution || "").trim()
            });
      const panoramaImageValues = isPanorama720 && imageModelOption?.modelCapability?.schema.inputContractVersion === "image.v2"
        ? resolveCanvasPanoramaImageValues(resolveDynamicImageCapabilityProfile(imageModelOption.modelCapability), node.data) : undefined;
      if (!imageParameters || isPanorama720 && panoramaImageValues === null) {
        setActionNotice("该模型无法使用当前全景画幅，请重新选择模型。");
        return false;
      }
      if (narrativeSubjectImage && imageParameters.aspectRatio !== "16:9") {
        setActionNotice("该图片模型不支持 16:9 主体图，请选择支持 16:9 的模型。");
        return false;
      }
      const standardProfile = canvasStandardImageProfile(imageModelOption?.modelCapability);
      const output = standardProfile && canvasStandardImageOutput(standardProfile, node.data);
      if (output?.outputCount && !canAddCanvasNodes(output.outputCount - 1)) return false;
      if (!preserveActionNotice) {
        setActionNotice("");
      }
      setNodeSubmitting(nodeId, true);
      if (isPanorama720) {
        panoramaPendingPreviewNodeIdsRef.current.add(nodeId);
      }
      updateSubmissionState({
        ...canvasGenerationOutputReset,
        status: "queued",
        progress: 0,
        mediaType: "image",
        mediaUrl: "",
        sourceUrl: undefined,
        downloadUrl: undefined,
        mediaId: undefined,
        media_id: undefined,
        assetId: undefined,
        errorMessage: "",
        routeKey: selectedImageProduct?.value || undefined,
        aspectRatio: imageParameters.aspectRatio,
        resolution: imageParameters.resolution,
        ...(panoramaImageValues ? canvasImageValuesPatch(panoramaImageValues) : {}),
        imagePromptShortcutId: null,
        imageStoryboardStyleId: "auto",
        imageStylePresetId: null
      });
      if (useV2ImageGeneration && generationAdapter && documentId) {
        const scope = mediaSyncScope;
        return (async () => {
          if (!await saveBeforeGeneration() || mediaSyncScopeRef.current !== scope) return false;
          if (!imageModelSceneCatalog) throw new Error(catalog.generationNotices.failed.image);
          const imageCatalog = readV2CanvasImageCatalog(imageModelSceneCatalog, resolvedImageRouteKey);
          const imageValues = "width" in imageCatalog.capabilityProfile
            ? panoramaImageValues || canvasImageValues(imageCatalog.capabilityProfile, node.data) : undefined;
          if (narrativeSubjectImage && imageValues && imageValues.width * 9 !== imageValues.height * 16) {
            throw new Error("主体图必须使用 16:9 横版尺寸，请调整当前模型的宽高参数。");
          }
          const item = await generationAdapter.submitImage({
            documentId,
            nodeId,
            catalog: imageCatalog,
            aspectRatio: imageParameters.aspectRatio,
            resolution: imageParameters.resolution,
            ...(imageValues ? { imageValues } : {}),
            ...(output && (output.outputCount || output.quality || output.background) ? { outputSettings: { imageCount: output.outputCount, imageQuality: output.quality,
              imageTransparentBackground: output.background === "transparent" } } : {})
          });
          if (mediaSyncScopeRef.current !== scope) return true;
          updateSubmissionState({
            taskId: item.taskId,
            routeKey: item.routeKey,
            resolution: item.resolution,
            aspectRatio: item.ratio,
            status: item.status,
            mediaUrl: "",
            sourceUrl: undefined,
            downloadUrl: undefined,
            mediaId: item.result?.mediaId,
            media_id: item.result?.mediaId,
            assetId: item.result?.assetId,
            errorMessage: "",
            providerId: undefined,
            credentialLabel: undefined,
            model: undefined,
          });
          if (item.result?.additionalImages?.length) {
            setDocumentSnapshot(current => mediaSyncScopeRef.current === scope
              ? applyCompletedCanvasGenerationResults(current, [item], admitImageOutputNodes) : current);
          }
          if (!preserveActionNotice) setActionNotice("");
          void syncCanvasTasks();
          return true;
        })()
          .catch(error => {
            if (mediaSyncScopeRef.current !== scope) return false;
            if (handleAdmissionRejection(error)) return false;
            const message = error instanceof Error && error.message === "主体图必须使用 16:9 横版尺寸，请调整当前模型的宽高参数。"
              ? error.message : normalizeCanvasNoticeErrorMessage(
                error, catalog.generationNotices.failed.image, catalog, { publicGenerationOnly: true }
              );
            setActionNotice(message);
            updateSubmissionState({
              status: "failed",
              errorMessage: message,
              providerId: undefined,
              credentialLabel: undefined,
              model: undefined
            });
            return false;
          })
          .finally(() => setNodeSubmitting(nodeId, false));
      }
    }

    if (node.data.kind === "video") {
      const videoRouteKey = String(node.data.routeKey || defaultVideoRouteKey || "").trim();
      const videoModelOption =
        findCanvasVideoModelOption(videoModelOptions, videoRouteKey) ||
        defaultVideoModelOption;
      const mediaSlots = resolveCanvasVideoMediaSlots(videoModelOption, {
        aspectRatio: String(node.data.aspectRatio || defaultVideoParameters.aspectRatio || "").trim(),
        resolution: String(node.data.resolution || defaultVideoParameters.resolution || "").trim(),
        duration: String(node.data.duration || defaultVideoParameters.duration || "").trim(),
        generationMode: String(node.data.generationMode || defaultVideoParameters.generationMode || "").trim(),
        advanced: node.data.advanced || defaultVideoParameters.advanced,
        multiPrompt: Array.isArray(node.data.multiPrompt) ? node.data.multiPrompt : defaultVideoParameters.multiPrompt
      });
      const isAvatarModel = videoModelOption?.tool === "avatar";
      const referenceMediaUrls = getCanvasMediaReferenceUrls(node.data, mediaSlots);
      const videoModelOrProfile = videoModelOption?.modelProfile || videoModelOption?.model;
      if (requiresSeedanceReferenceDurationCheck(videoModelOrProfile)) {
        const referenceVideoDurationError = await validateSeedanceReferenceVideoDurations({
          payload: { reference_video_urls: referenceMediaUrls.videoUrls },
          targetTool: String(videoModelOption?.tool || ""),
          modelOrProfile: videoModelOrProfile
        });
        if (referenceVideoDurationError) {
          setActionNotice(referenceVideoDurationError);
          updateSubmissionState({
            errorMessage: referenceVideoDurationError
          });
          return false;
        }
      }
      const resolvedVideoRouteKey =
        resolveCanvasVideoRouteKey(videoModelOption, {
          hasReferenceImages: referenceMediaUrls.imageUrls.length > 0,
          generationMode: String(node.data.generationMode || defaultVideoParameters.generationMode || "").trim()
        }) || videoRouteKey;
      const videoParameters = resolveCanvasVideoParameters(videoModelOption, {
        aspectRatio: String(node.data.aspectRatio || defaultVideoParameters.aspectRatio || "").trim(),
        resolution: String(node.data.resolution || defaultVideoParameters.resolution || "").trim(),
        duration: String(node.data.duration || defaultVideoParameters.duration || "").trim(),
        generationMode: String(node.data.generationMode || defaultVideoParameters.generationMode || "").trim(),
        advanced: node.data.advanced || defaultVideoParameters.advanced,
        multiPrompt: Array.isArray(node.data.multiPrompt) ? node.data.multiPrompt : defaultVideoParameters.multiPrompt
      });
      if (!preserveActionNotice) {
        setActionNotice("");
      }
      setNodeSubmitting(nodeId, true);
      updateSubmissionState({
        ...canvasGenerationOutputReset,
        status: "queued",
        progress: 0,
        mediaType: "video",
        mediaUrl: "",
        errorMessage: "",
        routeKey: videoRouteKey || undefined,
        aspectRatio: videoParameters.aspectRatio,
        resolution: videoParameters.resolution,
        ...(!isAvatarModel ? { duration: videoParameters.duration } : {}),
        generationMode: videoParameters.generationMode,
        advanced: videoParameters.advanced,
        multiPrompt: videoParameters.multiPrompt,
        ...(referenceMediaUrls.imageUrls.length > 0 ? { imageUrls: referenceMediaUrls.imageUrls } : {})
      });
      if (useV2VideoGeneration && generationAdapter && documentId) {
        return (async () => {
          if (!await saveBeforeGeneration()) return false;
          if (!v2CanvasSeedanceCatalog) throw new Error(catalog.generationNotices.failed.video);
          const v2RouteKey = v2CanvasSeedanceCatalog.choices.some(
            (choice) => choice.routeKey === resolvedVideoRouteKey
          ) ? resolvedVideoRouteKey : v2CanvasSeedanceCatalog.defaultRouteKey;
          const v2Choice = v2CanvasSeedanceCatalog.choices.find(
            (choice) => choice.routeKey === v2RouteKey
          );
          if (!v2Choice) throw new Error(catalog.generationNotices.failed.video);
          const item = await generationAdapter.submitVideo({
            documentId,
            nodeId,
            catalog: v2CanvasSeedanceCatalog,
            routeKey: v2RouteKey,
            duration: Number(videoParameters.duration),
            resolution: videoParameters.resolution,
            ratio: videoParameters.aspectRatio,
            referenceMode: resolveV2CanvasSeedanceReferenceMode({
              catalog: v2CanvasSeedanceCatalog, routeKey: v2RouteKey,
              generationMode: videoParameters.generationMode,
              referenceImageCount: referenceMediaUrls.imageUrls.length,
              referenceVideoCount: getCanvasVideoReferences(node.data, mediaSlots, referenceMediaUrls.videoUrls).length,
              referenceAudioCount: referenceMediaUrls.audioUrls.length
            }),
            ...resolveConfiguredVideoBooleans(v2Choice.capabilityProfile)
          });
          updateSubmissionState({
            taskId: item.taskId,
            routeKey: item.routeKey,
            duration: String(item.duration),
            resolution: item.resolution,
            aspectRatio: item.ratio,
            status: item.status,
            errorMessage: "",
            providerId: undefined,
            credentialLabel: undefined,
            model: undefined,
            ...(item.result ? {
              mediaId: item.result.mediaId,
              media_id: item.result.mediaId,
              assetId: item.result.assetId
            } : {})
          });
          void syncCanvasTasks();
          return true;
        })()
          .catch((error) => {
            if (handleAdmissionRejection(error)) return false;
            const message = normalizeCanvasNoticeErrorMessage(
              error,
              catalog.generationNotices.failed.video,
              catalog,
              { publicGenerationOnly: true }
            );
            setActionNotice(message);
            updateSubmissionState({ status: "failed", errorMessage: message });
            return false;
          })
          .finally(() => setNodeSubmitting(nodeId, false));
      }
    }

    const textReservation = useV2TextGeneration ? reserveCanvasNodes(1) : null;
    if (useV2TextGeneration && !textReservation) return false;
    const sourceMedia = getCanvasTextSourceMedia(currentSnapshot, nodeId);
    if (!preserveActionNotice) {
      setActionNotice("");
    }
    setNodeSubmitting(nodeId, true);
    updateSubmissionState({
      status: "running",
      outputText: "",
      errorMessage: "",
      providerId: undefined,
      credentialLabel: undefined,
      model: undefined,
      ...(sourceMedia.length > 0
        ? {
            sourceMedia,
            sourceMediaNodeIds: sourceMedia.map((item) => item.nodeId)
          }
        : {})
    });
    if (useV2TextGeneration && generationAdapter && documentId) {
      return (async () => {
        if (!await saveBeforeGeneration()) return false;
        const counts = getCanvasTextReferenceCounts(snapshotRef.current, nodeId);
        if (counts.referenceVideoCount && !v2CanvasTextCatalog?.scenes["agent.video"]?.defaultRouteKey)
          throw new Error("请在「模型设置 → 默认模型」中选择视频理解模型，再分析视频。");
        if (!v2CanvasTextCatalog) throw new Error(catalog.generationNotices.failed.text);
        const item = await generationAdapter.submitText({
          documentId,
          nodeId,
          catalog: readV2CanvasTextCatalog(v2CanvasTextCatalog, counts),
          ...counts
        });
        if (item.kind !== "text" || item.status !== "success" || !item.result) {
          throw new Error(catalog.generationNotices.failed.text);
        }
        const resultNodeId = item.result.nodeId;
        const nextSnapshot = applyCanvasTextGenerationResult(snapshotRef.current, {
          sourceNodeId: nodeId,
          text: item.result.text,
          taskId: item.taskId,
          sourceMedia,
          idFactory: () => resultNodeId,
          completedAt: item.updatedAt,
          catalog
        });
        if (textReservation) capacityScope.budget.release(textReservation);
        if (!setSnapshot(nextSnapshot)) { setActionNotice(CANVAS_CAPACITY_MESSAGE); return false; }
        if (!preserveActionNotice && nextSnapshot.nodes.some((candidate) => candidate.id === resultNodeId)) {
          selectionOverrideNodeIdRef.current = resultNodeId;
          selectedNodeIdRef.current = resultNodeId;
          selectedNodeIdsRef.current = [resultNodeId];
          setSelectedNodeId(resultNodeId);
          setSelectedNodeIds([resultNodeId]);
        }
        if (!preserveActionNotice) setActionNotice("");
        return true;
      })()
        .catch(error => {
          if (handleAdmissionRejection(error)) return false;
          const message = normalizeCanvasNoticeErrorMessage(
            error, catalog.generationNotices.failed.text, catalog, { publicGenerationOnly: true }
          );
          setActionNotice(message);
          updateSubmissionState({
            status: "failed",
            errorMessage: message,
            providerId: undefined,
            credentialLabel: undefined,
            model: undefined
          });
          return false;
        })
        .finally(() => { if (textReservation) capacityScope.budget.release(textReservation); setNodeSubmitting(nodeId, false); });
    }
    return false;
  };
  const handleRunGroup = async (groupId: string) => {
    const currentSnapshot = snapshotRef.current;
    const group = (currentSnapshot.groups || []).find((item) => item.id === groupId);
    if (!group) {
      return;
    }
    if (currentSnapshot.nodes.some(node => node.data.artifactReference !== undefined && (group.nodeIds.includes(node.id) ||
      currentSnapshot.edges.some(edge => edge.source === node.id && group.nodeIds.includes(edge.target))))) { setActionNotice(ARTIFACT_REFERENCE_NOTICE); return; }
    if (!generationAdapter || !generationToken) {
      setActionNotice(remoteUnavailableNotice);
      return;
    }

    const syncReadyTextSources = (sourceSnapshot: CanvasSnapshot) => {
      let nextSnapshot = sourceSnapshot;
      for (const nodeId of group.nodeIds) {
        const node = nextSnapshot.nodes.find((item) => item.id === nodeId);
        if (node?.data.kind === "text" && String(node.data.outputText || "").trim()) {
          nextSnapshot = syncCanvasConnectedSourceTargets(nextSnapshot, node.id, canvasConnectionOptions);
        }
      }
      return nextSnapshot;
    };

    const runSnapshot = syncReadyTextSources(currentSnapshot);
    if (runSnapshot !== currentSnapshot) {
      setSnapshot(runSnapshot);
    }

    let submittedAnyNode = false;
    const nodeIds = getCanvasGroupRunNodeIds(runSnapshot, groupId);
    if (nodeIds.length === 0) {
      showTransientNotice(catalog.generationNotices.emptyGroup);
      return;
    }
    const textResultsToAdd = nodeIds.filter(id => runSnapshot.nodes.some(node => node.id === id && node.data.kind === "text")).length;
    if (textResultsToAdd && !canAddCanvasNodes(textResultsToAdd)) return;
    const runningNotice = setActionNotice(catalog.generationNotices.runningGroup(group.title));
    for (const nodeId of nodeIds) {
      const submitted = await handleSubmitNodePrompt(nodeId, { preserveActionNotice: true });
      if (!submitted) {
        dismissActionNotice(runningNotice);
        return;
      }
      submittedAnyNode = true;
    }
    if (!submittedAnyNode) {
      showTransientNotice(catalog.generationNotices.emptyGroup);
      return;
    }
    showTransientNotice(catalog.generationNotices.completedGroup(group.title));
  };
  const openAssetSelector = (
    initialTab: CanvasAssetSelectorTab = "assets",
    insertPosition: XYPosition | null = null
  ) => {
    if (!canAddCanvasNodes(1)) return;
    if (!assetAdapter || !assetToken) {
      setActionNotice(remoteUnavailableNotice);
      return;
    }
    setContextMenu(null);
    setConnectionNodeMenu(null);
    setReplaceMediaNodeContext(null);
    setSpeechSampleContext(null);
    setAssetInsertPosition(insertPosition);
    setAssetSelectorInitialTab(initialTab);
    setAssetSelectorOpen(true);
  };
  const openMediaReplacementSelector = useCallback((nodeId: string, mediaType: CanvasMediaType) => {
    if (!assetAdapter || !assetToken) {
      setActionNotice(remoteUnavailableNotice);
      return;
    }
    setContextMenu(null);
    setConnectionNodeMenu(null);
    setAssetInsertPosition(null);
    setSpeechSampleContext(null);
    setReplaceMediaNodeContext({ nodeId, mediaType });
    setAssetSelectorInitialTab("upload");
    setAssetSelectorOpen(true);
  }, [assetAdapter, assetToken, remoteUnavailableNotice, setActionNotice]);
  const openSpeechSampleSelector = (nodeId: string) => {
    if (!canCreateAudio || !assetAdapter || !assetToken) { setActionNotice(audioPermissionNotice); return; }
    setReplaceMediaNodeContext(null); setAssetInsertPosition(null);
    setSpeechSampleContext({ nodeId, documentId, scope: assetScopeKey });
    setAssetSelectorInitialTab("assets"); setAssetSelectorOpen(true);
  };
  const pendingLocalUploadIds = useRef(new Set<string>());
  useLayoutEffect(() => {
    const pending = pendingLocalUploadIds.current;
    return () => pending.clear();
  }, [capacityScope, requestedDocumentId]);
  const closeAssetSelector = () => {
    if (pendingLocalUploadIds.current.size > 0) {
      const interruptedIds = [...pendingLocalUploadIds.current];
      pendingLocalUploadIds.current.clear();
      setSnapshot(current => {
        let next = current;
        for (const nodeId of interruptedIds) {
          if (current.nodes.some(node => node.id === nodeId && node.data.status === "running")) {
            next = updateCanvasNodeData(next, nodeId, { status: "idle", progress: undefined });
          }
        }
        return next;
      });
      setActionNotice(catalog.mediaNode.status.uploadUnconfirmed);
    }
    setSpeechSampleContext(null);
    setAssetSelectorOpen(false);
    setAssetInsertPosition(null);
    setReplaceMediaNodeContext(null);
  };
  const admitCanvasUploadBatch = useCallback((files: readonly File[], batchId: string) => {
    if (replaceMediaNodeContext || speechSampleContext) return true;
    if (capacityScopeRef.current !== capacityScope) return false;
    if (capacityScope.budget.reserve(batchId, documentController.getSnapshot().snapshot.nodes.length, files.length)) return true;
    setCapacityNotice(capacityScope); return false;
  }, [capacityScope, documentController, replaceMediaNodeContext, speechSampleContext]);
  const releaseCanvasUploadBatch = useCallback((batchId: string) => capacityScope.budget.release(batchId), [capacityScope]);
  const handleCanvasUploadStart = useCallback((file: File, context: { index: number; total: number; batchId?: string }) => {
    if (replaceMediaNodeContext && context.index === 0) {
      const mediaType = resolveCanvasUploadMediaType(file);
      setSnapshot((current) =>
        updateCanvasNodeData(current, replaceMediaNodeContext.nodeId, {
          mediaType,
          canvasRole: "reference",
          source: "upload",
          originalName: file.name,
          size: file.size,
          status: "running",
          progress: 10,
          mediaUrl: "",
          downloadUrl: "",
          sourceUrl: "",
          errorMessage: ""
        })
      );
      setActionNotice(workspaceCopy.assetNotices.replacing);
      return replaceMediaNodeContext.nodeId;
    }

    if (context.batchId) {
      if (capacityScopeRef.current !== capacityScope || !capacityScope.budget.consume(context.batchId)) throw new Error(CANVAS_CAPACITY_MESSAGE);
    } else if (!canAddCanvasNodes(Math.max(1, context.total - context.index))) throw new Error(CANVAS_CAPACITY_MESSAGE);

    const nodeId = createCanvasUploadNodeId();
    const mediaType = resolveCanvasUploadMediaType(file);
    const offset = Math.max(0, Number(context.index) || 0) * 36;
    const accepted = setSnapshot((current) =>
      addCanvasNode(current, {
        id: nodeId,
        kind: mediaType,
        title: file.name || getCanvasNodeBaseTitle(mediaType, catalog),
        position: assetInsertPosition
          ? { x: assetInsertPosition.x + offset, y: assetInsertPosition.y + offset }
          : getDefaultNodePosition(current),
        data: {
          mediaType,
          canvasRole: "reference",
          source: "upload",
          originalName: file.name,
          size: file.size,
          status: "running",
          errorMessage: ""
        }
      })
    );
    if (!accepted) throw new Error(CANVAS_CAPACITY_MESSAGE);
    pendingLocalUploadIds.current.add(nodeId);
    setActionNotice(workspaceCopy.assetNotices.uploading);
    return nodeId;
  }, [assetInsertPosition, canAddCanvasNodes, capacityScope, catalog, replaceMediaNodeContext, setSnapshot, workspaceCopy.assetNotices, setActionNotice]);
  const handleCanvasUploadComplete = useCallback((nodeId: string, asset: CanvasAssetSelection) => {
    pendingLocalUploadIds.current.delete(nodeId);
    if (replaceMediaNodeContext?.nodeId === nodeId) {
      setSnapshot((current) => replaceCanvasMediaNodeWithAsset(current, nodeId, {
        ...asset,
        source: "upload"
      }, catalog));
      showTransientNotice(workspaceCopy.assetNotices.replaced);
      return;
    }

    const input = buildCanvasNodeInputFromAsset({
      ...asset,
      source: "upload"
    }, catalog);
    const accepted = setSnapshot((current) =>
      updateCanvasNodeData(current, nodeId, {
        title: current.nodes.find(node => node.id === nodeId && node.data.titleEdited === true)?.data.title ?? input.title,
        ...input.data,
        status: input.data?.mediaUrl ? "success" : "idle",
        progress: input.data?.mediaUrl ? 100 : undefined,
        errorMessage: ""
      })
    );
    if (!accepted) return;
    // Persist the confirmed Asset independently of signed preview hydration.
    if (input.data?.assetId) {
      void saveNow();
      if (!input.data.mediaUrl) void syncCanvasReferenceAssets([input.data.assetId], true);
    }
    showTransientNotice(workspaceCopy.assetNotices.added);
  }, [catalog, replaceMediaNodeContext, saveNow, setSnapshot, syncCanvasReferenceAssets, workspaceCopy.assetNotices, showTransientNotice]);
  const handleCanvasUploadError = useCallback((nodeId: string, message: string) => {
    pendingLocalUploadIds.current.delete(nodeId);
    const errorMessage = normalizeCanvasNoticeErrorMessage(message, workspaceCopy.assetNotices.uploadFailed, catalog);
    setSnapshot((current) =>
      updateCanvasNodeData(current, nodeId, {
        status: "failed",
        progress: undefined,
        errorMessage
      })
    );
    setActionNotice(errorMessage);
  }, [catalog, setSnapshot, workspaceCopy.assetNotices, setActionNotice]);
  const removeReferenceImageFromNode = (nodeId: string, imageUrl?: string) => {
    setSnapshot((current) => removeCanvasReferenceImage(current, nodeId, imageUrl));
  };
  const reorderReferenceImagesForNode = (nodeId: string, orderedUrls: string[]) => {
    setSnapshot((current) => reorderCanvasReferenceImages(current, nodeId, orderedUrls));
  };
  const removeReferenceMediaFromNode = (nodeId: string, slot: CanvasVideoMediaSlot, mediaUrl?: string) => {
    setSnapshot((current) => {
      const node = current.nodes.find((item) => item.id === nodeId);
      if (!node) {
        return current;
      }
      const mediaSlots = node.data.kind === "audio" ? resolveCanvasAudioMediaSlots(findCanvasAudioModelOption(audioModelOptions, node.data.routeKey) || defaultAudioOption) : resolveCanvasVideoMediaSlots(
        findCanvasVideoModelOption(videoModelOptions,
          String(node.data.routeKey || defaultVideoRouteKey || "").trim()) ||
          defaultVideoModelOption,
        {
          aspectRatio: String(node.data.aspectRatio || defaultVideoAspectRatio),
          resolution: String(node.data.resolution || defaultVideoResolution),
          duration: String(node.data.duration || defaultVideoDuration),
          generationMode: String(node.data.generationMode || ""),
          advanced: node.data.advanced
        }
      );

      return removeCanvasReferenceMedia(current, nodeId, slot, mediaSlots, mediaUrl);
    });
  };
  const reorderReferenceMediaForNode = (
    nodeId: string,
    slot: CanvasVideoMediaSlot,
    orderedUrls: string[]
  ) => {
    setSnapshot((current) => {
      const node = current.nodes.find((item) => item.id === nodeId);
      if (!node) {
        return current;
      }
      const mediaSlots = node.data.kind === "audio" ? resolveCanvasAudioMediaSlots(findCanvasAudioModelOption(audioModelOptions, node.data.routeKey) || defaultAudioOption) : resolveCanvasVideoMediaSlots(
        findCanvasVideoModelOption(videoModelOptions,
          String(node.data.routeKey || defaultVideoRouteKey || "").trim()) ||
          defaultVideoModelOption,
        {
          aspectRatio: String(node.data.aspectRatio || defaultVideoAspectRatio),
          resolution: String(node.data.resolution || defaultVideoResolution),
          duration: String(node.data.duration || defaultVideoDuration),
          generationMode: String(node.data.generationMode || ""),
          advanced: node.data.advanced
        }
      );

      return reorderCanvasReferenceMedia(current, nodeId, slot, mediaSlots, orderedUrls);
    });
  };
  const handleSelectAsset = (asset: CanvasAssetSelection) => {
    if (speechSampleContext) {
      const { nodeId, documentId: sampleDocumentId, scope } = speechSampleContext;
      if (!canCreateAudio || documentId !== sampleDocumentId || scope !== assetScopeKey || asset.type !== "audio") { closeAssetSelector(); return; }
      const assetId = String(asset.assetId || asset.id || ""), url = String(asset.url || asset.publicUrl || "");
      if (!/^[0-9a-f-]{36}$/u.test(assetId) || !url) { setActionNotice(workspaceCopy.assetNotices.uploadFailed); return; }
      setSnapshot(current => {
        const node = current.nodes.find(item => item.id === nodeId);
        if (!node || node.data.kind !== "audio") return current;
        return updateCanvasNodeData(current, nodeId, {
          referenceMediaUrlsBySlot: { ...node.data.referenceMediaUrlsBySlot, [CANVAS_AUDIO_SPEAKER_SLOT_KEY]: [url] },
          referenceMediaOriginalUrlsBySlot: { ...node.data.referenceMediaOriginalUrlsBySlot, [CANVAS_AUDIO_SPEAKER_SLOT_KEY]: [url] },
          referenceMediaAssetIdsBySlot: { ...node.data.referenceMediaAssetIdsBySlot, [CANVAS_AUDIO_SPEAKER_SLOT_KEY]: [assetId] },
          referenceMediaNodeIdsBySlot: { ...node.data.referenceMediaNodeIdsBySlot, [CANVAS_AUDIO_SPEAKER_SLOT_KEY]: [] }
        });
      });
      closeAssetSelector(); return;
    }
    if (replaceMediaNodeContext) {
      setSnapshot((current) => replaceCanvasMediaNodeWithAsset(current, replaceMediaNodeContext.nodeId, asset, catalog));
      closeAssetSelector();
      showTransientNotice(workspaceCopy.assetNotices.replaced);
      return;
    }

    if (!canAddCanvasNodes(1)) return;
    addAssetToCanvas(asset);
    closeAssetSelector();
  };
  const openContextMenu = useCallback((request: CanvasContextMenuRequest) => {
    const bounds = workspaceRef.current?.getBoundingClientRect();
    const rawX = bounds ? request.screenPosition.x - bounds.left : request.screenPosition.x;
    const rawY = bounds ? request.screenPosition.y - bounds.top : request.screenPosition.y;
    const viewPosition = request.mode !== "node" && bounds && bounds.width > 0 && bounds.height > 0
      ? {
          x: Math.min(
            Math.max(contextMenuViewportPadding, rawX),
            Math.max(contextMenuViewportPadding, bounds.width - contextMenuEstimatedWidth)
          ),
          y: Math.min(
            Math.max(contextMenuViewportPadding, rawY),
            Math.max(contextMenuViewportPadding, bounds.height - contextMenuEstimatedHeight)
          )
        }
      : { x: rawX, y: rawY };

    setConnectionNodeMenu(null);
    setContextMenu({
      flowPosition: request.flowPosition,
      viewPosition,
      mode: request.mode ?? "actions",
      nodeId: request.nodeId,
      nodeIds: request.nodeIds
    });
  }, []);
  const openConnectionNodeMenu = useCallback((request: CanvasConnectionNodeMenuRequest) => {
    const bounds = workspaceRef.current?.getBoundingClientRect();
    const rawX = bounds ? request.screenPosition.x - bounds.left : request.screenPosition.x;
    const rawY = bounds ? request.screenPosition.y - bounds.top : request.screenPosition.y;
    const viewPosition = {
      x: rawX,
      y: rawY - connectionNodeMenuAnchorOffsetY
    };

    setContextMenu(null);
    setConnectionNodeMenu({
      sourceNodeId: request.sourceNodeId,
      sourceHandle: request.sourceHandle || null,
      sourcePosition: request.sourcePosition,
      flowPosition: request.flowPosition,
      viewPosition
    });
  }, []);
  const handleCanvasViewportChange = useCallback((viewport: Viewport) => {
    setCanvasViewport((current) =>
      current.x === viewport.x && current.y === viewport.y && current.zoom === viewport.zoom
        ? current
        : viewport
    );
  }, []);
  const connectionNodeMenuViewPosition = connectionNodeMenu
    ? getConnectionNodeMenuViewPosition(connectionNodeMenu.flowPosition, canvasViewport)
    : null;
  const closeCanvasOverlays = useCallback(() => {
    setContextMenu(null);
    setConnectionNodeMenu(null);
  }, []);
  const closeMediaPreview = useCallback(() => setMediaPreview(null), []);
  const handleCanvasUndo = useCallback(() => {
    if (capacityScopeRef.current !== capacityScope) return false;
    const current = documentController.getSnapshot().snapshot;
    let rejectedByCapacity = false;
    const previous = editHistory.undo(current, (candidate, historical, edited) => {
      if (!capacityScope.budget.accepts(current.nodes.length, candidate.nodes.length)) {
        rejectedByCapacity = true;
        setCapacityNotice(capacityScope);
        return false;
      }
      const next = rebaseCanvasHistoryPromptMentions(current, candidate, historical, edited, mentionConnectionOptionsRef.current);
      setDocumentSnapshot(next);
      return documentController.getSnapshot().snapshot === next ? next : false;
    }, mentionConnectionOptionsRef.current);
    if (!previous) {
      return rejectedByCapacity;
    }

    snapshotRef.current = documentController.getSnapshot().snapshot;
    clearCanvasSelection();
    showTransientNotice(workspaceCopy.editNotices.undone);
    return true;
  }, [capacityScope, clearCanvasSelection, setDocumentSnapshot, workspaceCopy.editNotices, editHistory, documentController, showTransientNotice]);
  const handleCopySelectedCanvasNodes = useCallback(() => {
    const currentSelectedNodeIds = selectedNodeIdsRef.current;
    const currentSelectedNodeId = selectedNodeIdRef.current;
    const nodeIds = currentSelectedNodeIds.length > 0
      ? currentSelectedNodeIds
      : currentSelectedNodeId
        ? [currentSelectedNodeId]
        : [];
    if (snapshotRef.current.nodes.some(node => nodeIds.includes(node.id) && node.data.artifactReference !== undefined)) {
      canvasClipboardRef.current = null; setActionNotice(ARTIFACT_REFERENCE_NOTICE); return true;
    }
    const clipboard = copyCanvasSelection(snapshotRef.current, nodeIds);
    if (!clipboard) {
      return false;
    }
    canvasClipboardRef.current = clipboard;
    showTransientNotice(workspaceCopy.editNotices.copied(clipboard.nodes.length));
    return true;
  }, [workspaceCopy.editNotices, setActionNotice, showTransientNotice]);
  const handleCanvasRedo = useCallback(() => {
    if (capacityScopeRef.current !== capacityScope) return false;
    const current = documentController.getSnapshot().snapshot;
    const next = editHistory.redo(current, (candidate, historical, edited) => {
      if (!capacityScope.budget.accepts(current.nodes.length, candidate.nodes.length)) {
        setCapacityNotice(capacityScope); return false;
      }
      const remapped = rebaseCanvasHistoryPromptMentions(current, candidate, historical, edited, mentionConnectionOptionsRef.current);
      setDocumentSnapshot(remapped);
      return documentController.getSnapshot().snapshot === remapped ? remapped : false;
    }, mentionConnectionOptionsRef.current);
    if (!next) return false;
    snapshotRef.current = documentController.getSnapshot().snapshot;
    clearCanvasSelection();
    showTransientNotice("已重做画布操作。");
    return true;
  }, [capacityScope, clearCanvasSelection, setDocumentSnapshot, editHistory, documentController, showTransientNotice]);
  const handlePasteCanvasNodes = useCallback((position?: XYPosition) => {
    const clipboard = canvasClipboardRef.current;
    if (clipboard?.nodes.some(node => node.data.artifactReference !== undefined)) {
      canvasClipboardRef.current = null; setActionNotice(ARTIFACT_REFERENCE_NOTICE); return true;
    }
    if (!clipboard) {
      return false;
    }
    if (!canAddCanvasNodes(clipboard.nodes.length)) return true;

    const result = pasteCanvasClipboard(snapshotRef.current, clipboard, { position });
    if (result.pastedNodeIds.length === 0) {
      return false;
    }

    if (!setSnapshot(result.snapshot)) return true;
    canvasClipboardRef.current = result.clipboard;
    selectedNodeIdsRef.current = result.pastedNodeIds;
    selectedNodeIdRef.current = result.pastedNodeIds.length === 1 ? result.pastedNodeIds[0] : null;
    setSelectedNodeIds(result.pastedNodeIds);
    setSelectedNodeId(result.pastedNodeIds.length === 1 ? result.pastedNodeIds[0] : null);
    showTransientNotice(workspaceCopy.editNotices.pasted(result.pastedNodeIds.length));
    return true;
  }, [canAddCanvasNodes, setSnapshot, workspaceCopy.editNotices, setActionNotice, showTransientNotice]);
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || isCanvasShortcutTextTarget(event.target)) {
        return;
      }
      if (
        mediaPreview ||
        groupNameDialog ||
        nodeRenameDialog ||
        subjectNodeId ||
        projectRenameDialog ||
        projectDeleteDialog ||
        assetSelectorOpen ||
        activeSubjectMention ||
        projectListOpen
      ) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === "z" && event.shiftKey) {
        if (handleCanvasRedo()) event.preventDefault();
        return;
      }
      if (key === "z" && !event.shiftKey) {
        if (handleCanvasUndo()) {
          event.preventDefault();
        }
        return;
      }

      if (key === "c" && !event.shiftKey) {
        if (handleCopySelectedCanvasNodes()) {
          event.preventDefault();
        }
        return;
      }

      if (key === "v" && !event.shiftKey) {
        if (handlePasteCanvasNodes()) {
          event.preventDefault();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    assetSelectorOpen,
    activeSubjectMention,
    groupNameDialog,
    nodeRenameDialog,
    subjectNodeId,
    handleCanvasUndo,
    handleCanvasRedo,
    handleCopySelectedCanvasNodes,
    handlePasteCanvasNodes,
    mediaPreview,
    projectDeleteDialog,
    projectListOpen,
    projectRenameDialog
  ]);
  useEffect(() => {
    if (!mediaPreview) {
      return undefined;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) {
        closeMediaPreview();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeMediaPreview, mediaPreview]);
  const loadProjectList = useCallback(async () => {
    if (!documentAdapter) {
      setActionNotice(remoteUnavailableNotice);
      setProjectListState("idle");
      return false;
    }

    setProjectListState("loading");
    try {
      const response = await documentAdapter.list();
      setProjectListItems(response.items);
      setProjectListState("loaded");
      return true;
    } catch {
      setProjectListState("error");
      setActionNotice(workspaceCopy.projectNotices.listFailed);
      return false;
    }
  }, [documentAdapter, remoteUnavailableNotice, workspaceCopy.projectNotices, setActionNotice]);
  const handleToggleProjectList = () => {
    setContextMenu(null);
    if (projectOpenRequestRef.current) setActionNotice("");
    projectOpenRequestRef.current = null;
    setOpeningProjectId(null);
    setProjectRenameDialog(null);
    setProjectDeleteDialog(null);

    if (!documentAdapter) {
      setProjectListOpen(false);
      setActionNotice(remoteUnavailableNotice);
      return;
    }

    if (projectListOpen) {
      setProjectListOpen(false);
      return;
    }

    setProjectListOpen(true);
    void loadProjectList();
  };
  const handleOpenProject = (project: CanvasDocumentRecord) => {
    closeAssetSelector();
    setProjectListOpen(false);
    setContextMenu(null);
    setProjectRenameDialog(null);
    setProjectDeleteDialog(null);
    clearCanvasSelection();
    setOpeningProjectId(project.id);
    setActionNotice(project.id === loadedDocumentId ? "" : workspaceCopy.projectNotices.opening(project.title || workspaceCopy.untitled));
    if (!onOpenProject) {
      onDocumentReady?.(project.id);
      return;
    }
    const request = {};
    projectOpenRequestRef.current = request;
    const isCurrent = () => capacityScopeRef.current === capacityScope && projectOpenRequestRef.current === request;
    const failed = () => {
      if (!isCurrent()) return;
      projectOpenRequestRef.current = null;
      setOpeningProjectId(null);
      if (documentController.getSnapshot().error) showSyncBlockedNotice("暂未切换项目。");
      else setActionNotice(workspaceCopy.projectNotices.openFailed);
    };
    void (async () => {
      try {
        // A different project route can unmount this editor and cancel its
        // autosave timers. Save through the current controller before leaving.
        if (!await saveLatest(isCurrent)) { failed(); return; }
        if (!isCurrent()) return;
        projectOpenRequestRef.current = null;
        onOpenProject(project);
      } catch { failed(); }
    })();
  };
  const handleProjectRenameSubmit = (nextTitle: string) => {
    const project = projectRenameDialog;
    const normalizedTitle = nextTitle.trim() || workspaceCopy.untitled;
    setProjectRenameDialog(null);

    if (!project) {
      return;
    }
    if (!documentAdapter) {
      setActionNotice(remoteUnavailableNotice);
      return;
    }

    setActionNotice(workspaceCopy.projectNotices.renaming(project.title || workspaceCopy.untitled));
    const renameRequest = project.id === documentId
      ? renameDocument(normalizedTitle)
      : documentAdapter.update(project.id, { title: normalizedTitle }).then(() => true);

    void renameRequest.then((renamed) => {
      if (!renamed) {
        if (project.id === documentId && documentController.getSnapshot().error) showSyncBlockedNotice("项目名称尚未同步。");
        else setActionNotice(workspaceCopy.projectNotices.renameFailed);
        return;
      }

      setProjectListItems((items) =>
        items.map((item) => item.id === project.id ? { ...item, title: normalizedTitle } : item)
      );
      showTransientNotice(workspaceCopy.projectNotices.renameSuccess);
    }).catch(() => {
      setActionNotice(workspaceCopy.projectNotices.renameFailed);
    });
  };
  const handleProjectDeleteConfirm = () => {
    const project = projectDeleteDialog;
    setProjectDeleteDialog(null);

    if (!project) {
      return;
    }
    if (!documentAdapter) {
      setActionNotice(remoteUnavailableNotice);
      return;
    }

    setActionNotice(workspaceCopy.projectNotices.deleting(project.title || workspaceCopy.untitled));
    const deleteRequest = documentAdapter.delete(project.id);
    void deleteRequest
      .then(async () => {
        setProjectListItems((items) => items.filter((item) => item.id !== project.id));
        if (project.id === documentId) {
          setProjectListOpen(false);
          clearCanvasSelection();
          const created = await createNewDocument({ deletedDocumentId: project.id });
          if (created) showTransientNotice(workspaceCopy.projectNotices.deletedWithNew);
          else setActionNotice(workspaceCopy.projectNotices.deletedNeedsProject);
          return;
        }

        showTransientNotice(workspaceCopy.projectNotices.deleted);
      })
      .catch(() => {
        setActionNotice(workspaceCopy.projectNotices.deleteFailed);
      });
  };
  const handleNewProject = () => {
    closeAssetSelector();
    setContextMenu(null);
    setProjectListOpen(false);
    setProjectRenameDialog(null);
    setProjectDeleteDialog(null);
    setOpeningProjectId(null);
    clearCanvasSelection();

    setActionNotice(workspaceCopy.projectNotices.creating);
    void createNewDocument().then((created) => {
      if (created) {
        setLocalEditorEpoch(epoch => epoch + 1);
        showTransientNotice(workspaceCopy.projectNotices.created);
      } else if (documentController.getSnapshot().error) showSyncBlockedNotice("暂未新建项目。");
      else setActionNotice(workspaceCopy.projectNotices.createFailed);
    });
  };
  const handleTitleCommit = (nextTitle: string) => {
    setOpeningProjectId(null);
    setActionNotice(workspaceCopy.projectNotices.savingName);
    void renameDocument(nextTitle).then((renamed) => {
      if (renamed) showTransientNotice(workspaceCopy.projectNotices.renameSuccess);
      else if (documentController.getSnapshot().error) showSyncBlockedNotice("项目名称尚未同步。");
      else setActionNotice(workspaceCopy.projectNotices.saveNameFailed);
    });
  };
  const activeCanvasTaskNodeIds = useMemo(
    () => new Set(
      snapshot.nodes
        .filter((node) => isActiveCanvasRemoteTaskNode(node.data))
        .map((node) => node.id)
    ),
    [snapshot.nodes]
  );
  const canvasTaskPollingKey = snapshot.nodes.flatMap(node => {
    const active = isActiveCanvasRemoteTaskNode(node.data);
    if (!active && (!needsCanvasTaskPreviewRecovery(node) ||
      (taskPreviewRecovery.attempts.get(canvasTaskPreviewRecoveryKey(node)) ?? 0) >= canvasTaskPreviewRecoveryLimit)) return [];
    return [JSON.stringify([node.id, node.data.taskId, active ? "active" : "preview"])];
  }).sort().join(",");
  const hasCanvasTasksToPoll = Boolean(canvasTaskPollingKey);
  const taskSyncEnabled = Boolean(taskAdapter && taskToken && taskScopeKey);
  const mediaDocumentReady = !documentAdapter || (loadedDocumentId === documentId &&
    (!requestedDocumentId || requestedDocumentId === loadedDocumentId));
  const generationResultRecoveryRef = useRef<ReturnType<typeof createCanvasGenerationResultRecovery> | null>(null);
  useLayoutEffect(() => {
    if (!mediaDocumentReady || !generationAdapter || !documentId) return;
    const scope = mediaSyncScope;
    const recovery = createCanvasGenerationResultRecovery({
      readSnapshot: () => snapshotRef.current,
      read: () => generationAdapter.listCurrent(documentId),
      accept: items => setDocumentSnapshot(current => mediaSyncScopeRef.current !== scope ? current :
        applyCompletedCanvasGenerationResults(current, items.filter(item => item.documentId === documentId), admitImageOutputNodes))
    });
    generationResultRecoveryRef.current = recovery;
    return () => {
      recovery.dispose();
      if (generationResultRecoveryRef.current === recovery) generationResultRecoveryRef.current = null;
    };
  }, [admitImageOutputNodes, documentId, generationAdapter, mediaDocumentReady, mediaSyncScope, setDocumentSnapshot]);
  useLayoutEffect(() => { generationResultRecoveryRef.current?.ensure(); },
    [snapshot.nodes, generationAdapter, mediaDocumentReady, mediaSyncScope]);
  const canvasRemoteTaskRefreshKey = getCanvasRemoteTaskRefreshKey(
    taskScopeKey,
    snapshot
  );
  const canvasReferenceAssetRefreshKey = getCanvasReferenceAssetRefreshKey(documentId, snapshot);
  useEffect(() => {
    // Opening a saved document strips transient URLs, even if its IDs were seen before.
    refreshedTaskKeysRef.current.clear();
  }, [mediaSyncScope]);
  useEffect(() => {
    if (!mediaDocumentReady || !taskSyncEnabled || !canvasRemoteTaskRefreshKey) {
      return;
    }
    if (refreshedTaskKeysRef.current.has(canvasRemoteTaskRefreshKey)) {
      return;
    }
    refreshedTaskKeysRef.current.add(canvasRemoteTaskRefreshKey);
    void syncCanvasTasks();
  }, [canvasRemoteTaskRefreshKey, mediaDocumentReady, syncCanvasTasks, taskSyncEnabled]);
  useEffect(() => {
    const canRefreshAssets = Boolean((assetAdapter?.viewAccess || assetAdapter?.view) && assetToken);
    if (!mediaDocumentReady || !canRefreshAssets || !documentId || !canvasReferenceAssetRefreshKey) {
      return;
    }
    const assetIds = canvasReferenceAssetRefreshKey
      .split(":")
      .slice(1)
      .join(":")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean);
    void syncCanvasReferenceAssets(assetIds);
  }, [assetAdapter, assetToken, canvasReferenceAssetRefreshKey, documentId, mediaDocumentReady, syncCanvasReferenceAssets]);
  useEffect(() => {
    if (!hasCanvasTasksToPoll) {
      return;
    }
    void syncCanvasTasks({ preserveCompletedMedia: true });
  }, [hasCanvasTasksToPoll, syncCanvasTasks]);
  useEffect(() => {
    if (!hasCanvasTasksToPoll || !taskSyncEnabled) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      void syncCanvasTasks({ preserveCompletedMedia: true }).then(refreshed => {
        if (!refreshed) window.clearInterval(timer);
      });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [canvasTaskPollingKey, hasCanvasTasksToPoll, syncCanvasTasks, taskSyncEnabled]);
  useEffect(() => {
    if (!generationAdapter || !documentId || loadedDocumentId !== documentId) return undefined;
    let cancelled = false;
    const requestedNodes = new Map(snapshotRef.current.nodes.map(node => [node.id, node]));
    void generationAdapter.listCurrent(documentId)
      .then((items) => {
        if (cancelled) return;
        setDocumentSnapshot((current) => {
          if (capacityScopeRef.current !== capacityScope) return current;
          const currentById = new Map(current.nodes.map(node => [node.id, node]));
          const unchangedItems = items.filter(item => {
            const requested = requestedNodes.get(item.nodeId), latest = currentById.get(item.nodeId);
            return requested && latest && requested.data.taskId === latest.data.taskId && requested.data.status === latest.data.status;
          });
          const next = applyCurrentCanvasNodeGenerations(current, unchangedItems,
            catalog.generationNotices.failed.video, catalog.generationNotices.failed.text,
            catalog.generationNotices.failed.image, catalog.generationNotices.failed.audio, admitImageOutputNodes);
          if (!capacityScope.budget.accepts(current.nodes.length, next.nodes.length)) {
            // This only defers local Task-result projection. Durable server
            // results and complete remote document snapshots are never trimmed.
            setCapacityNotice(capacityScope); return current;
          }
          return next;
        });
        window.setTimeout(() => { void syncCanvasTasks(); }, 0);
      })
      .catch(() => {
        // Exact current recovery is retried on the next Document load.
      });
    return () => { cancelled = true; };
  }, [admitImageOutputNodes, capacityScope, catalog.generationNotices.failed.audio, catalog.generationNotices.failed.image, catalog.generationNotices.failed.text,
    catalog.generationNotices.failed.video, documentId, loadedDocumentId, generationAdapter, setDocumentSnapshot, syncCanvasTasks]);
  const connectionMenuSourceNode = connectionNodeMenu
    ? snapshot.nodes.find((node) => node.id === connectionNodeMenu.sourceNodeId) || null
    : null;
  const previewAsset = useMemo<AssetItem | null>(() => {
    if (!mediaPreview?.sourceNodeId) return null;
    const node = snapshot.nodes.find((item) => item.id === mediaPreview.sourceNodeId);
    const assetId = String(node?.data.assetId || "").trim();
    if (!node || !assetId) return null;
    return {
      id: assetId,
      type: String(node.data.mediaType || node.data.kind || mediaPreview.mediaType),
      originalName: String(node.data.originalName || node.data.title || mediaPreview.title || "").trim() || null,
      publicUrl: String(node.data.mediaUrl || mediaPreview.url || "").trim() || null,
      source: String(node.data.source || "asset").trim() || "asset"
    };
  }, [mediaPreview, snapshot.nodes]);
  const previewTaskId = useMemo(() => {
    if (!mediaPreview?.sourceNodeId) return "";
    const node = snapshot.nodes.find((item) => item.id === mediaPreview.sourceNodeId);
    return String(node?.data.taskId || "").trim();
  }, [mediaPreview, snapshot.nodes]);

  const readTextArtifact = useCallback(async (nodeId: string) => {
    if (!documentId || documentId !== requestedDocumentId || !onReadArtifact) throw new Error("项目仍在切换");
    const node = snapshot.nodes.find(item => item.id === nodeId);
    const reference = node && readCanvasArtifactReference(node.data);
    if (!reference) throw new Error("文稿引用暂不可用");
    return onReadArtifact({ artifactId: reference.artifactId, revisionId: reference.revisionId });
  }, [documentId, requestedDocumentId, onReadArtifact, snapshot]);

  useEffect(() => {
    if (!onAgentReferenceSuggestionsReady) return;
    const ready = documentId && documentId === requestedDocumentId && loadedDocumentId === documentId;
    let current = true;
    onAgentReferenceSuggestionsReady(ready ? () => {
      if (!current) return [];
      const seen = new Set<string>();
      return snapshotRef.current.nodes.flatMap(node => {
        const asset = canvasAgentReferenceAsset(node);
        if (!asset || seen.has(asset.id)) return [];
        seen.add(asset.id);
        return [{ id: asset.id, value: "", label: asset.originalName, mediaType: asset.mediaType,
          previewUrl: getCanvasConnectionMediaUrl(node), description: "画布素材" }];
      });
    } : null);
    return () => { current = false; onAgentReferenceSuggestionsReady(null); };
  }, [documentId, loadedDocumentId, requestedDocumentId, onAgentReferenceSuggestionsReady]);

  const lastAgentReferenceSelection = useRef<{ documentId: string; nodeId: string; assetId: string } | null>(null);
  useEffect(() => {
    const previous = lastAgentReferenceSelection.current;
    if (!previous) return;
    if (previous.documentId !== documentId || loadedDocumentId !== documentId || documentId !== requestedDocumentId) {
      lastAgentReferenceSelection.current = null;
      return;
    }
    if (canvasAgentReferenceAsset(snapshot.nodes.find(node => node.id === previous.nodeId))?.id !== previous.assetId) {
      lastAgentReferenceSelection.current = null;
      onAgentReferenceSelectionChange?.(null);
    }
  }, [documentId, loadedDocumentId, requestedDocumentId, snapshot.nodes, onAgentReferenceSelectionChange]);
  const handleAgentReferenceSelectionChange = useCallback((nodeId: string | null) => {
    if (!onAgentReferenceSelectionChange || !documentId || documentId !== requestedDocumentId || loadedDocumentId !== documentId) return;
    const asset = canvasAgentReferenceAsset(snapshot.nodes.find(item => item.id === nodeId));
    lastAgentReferenceSelection.current = asset && nodeId ? { documentId, nodeId, assetId: asset.id } : null;
    onAgentReferenceSelectionChange(asset);
  }, [documentId, loadedDocumentId, requestedDocumentId, onAgentReferenceSelectionChange, snapshot.nodes]);

  // Events read the latest committed document; selectors retain explicit render dependencies.
  const promptCommands = useCanvasEventHandlers({
    onMentionSelect: handleMentionSelect,
    onReadArtifact: readTextArtifact,
    onArtifactReferenceBlocked: () => setActionNotice(ARTIFACT_REFERENCE_NOTICE),
    onSelectSpeechSample: openSpeechSampleSelector,
    beforeCreateSpeechVoice: saveLatest,
    onSkillSelect: handleCanvasSkillSelect,
    onPromptChange: (nodeId: string, prompt: string) => {
      if (pendingSubjectMention.current?.nodeId === nodeId) closeSubjectMention();
      const node = documentController.getNode(nodeId);
      if (node?.data.artifactReference !== undefined) { setActionNotice(ARTIFACT_REFERENCE_NOTICE); return; }
      const hasGeneratedResult = Boolean(String(node?.data.outputText || "").trim() || String(node?.data.mediaUrl || "").trim());
      const shouldResetFailedDraft = String(node?.data.status || "").trim() === "failed" && !hasGeneratedResult;
      updateNodeData(nodeId, { prompt, promptSourceNodeId: undefined, errorMessage: "",
        ...(shouldResetFailedDraft ? { taskId: undefined, status: "idle", progress: undefined } : {}) }, `prompt:${nodeId}`);
    },
    onManualTextChange: handleManualTextChange,
    onTextContentChange: handleTextContentChange,
    onTextBackgroundChange: handleTextBackgroundChange,
    onNodeTitleChange: handleNodeTitleChange,
    onParameterChange: (nodeId: string, patch: Partial<CanvasPromptComposerParameters>) => {
      const current = snapshotRef.current;
      const node = current.nodes.find(item => item.id === nodeId);
      if (node?.data.kind === "video") {
        const prepared = normalizeCanvasVideoReferenceMode(current, node, canvasConnectionOptions);
        const candidate = { ...prepared, data: { ...prepared.data, ...patch } };
        const admission = admitCanvasConnectionSelection(current, candidate, [], canvasConnectionOptions);
        if ("error" in admission) { setActionNotice(admission.error); return; }
        const data = admission.target.data;
        // The product picker uses group keys; saved Canvas nodes use concrete public routes.
        const selected = (patch.routeKey || patch.generationMode) && findCanvasVideoModelOption(videoModelOptions, data.routeKey);
        const modeRoute = selected && data.generationMode && selected.videoModeRouteKeys?.[data.generationMode];
        updateNodeData(nodeId, modeRoute?.startsWith("msr_") ? { ...data, routeKey: modeRoute } : data);
      } else updateNodeData(nodeId, node?.data.source === "narrative-subject" ? { ...patch, aspectRatio: "16:9" } : patch);
    },
    onPromptSubmit: handleSubmitNodePrompt,
    onManualTextCreate: handleCreateManualTextNode,
    onReferenceImageRemove: removeReferenceImageFromNode,
    onReferenceImageReorder: reorderReferenceImagesForNode,
    onReferenceMediaRemove: removeReferenceMediaFromNode,
    onReferenceMediaReorder: reorderReferenceMediaForNode,
    onPreviewMedia: (request: CanvasMediaPreviewRequest) => setMediaPreview({ ...request,
      url: resolveRuntimeUrl(request.url), downloadUrl: request.downloadUrl ? resolveRuntimeUrl(request.downloadUrl) : undefined })
  });
  const referenceSelectionEnabled = Boolean(onAgentReferenceSelectionChange);
  const artifactReadingEnabled = Boolean(onReadArtifact);
  const skillSelectionEnabled = Boolean(onAgentSkill);
  const getRuntimePromptConfig = useCallback((kind: CanvasNodeKind, node: CanvasNode) =>
    node.data.artifactReference !== undefined || referenceSelectionEnabled && node.id.startsWith("agent-analysis:")
      ? null : getPromptComposerConfig(kind, node), [getPromptComposerConfig, referenceSelectionEnabled]);
  const canSubmitVideo = Boolean(generationAdapter && generationToken && v2CanvasSeedanceCatalog);
  const canSubmitText = Boolean(generationAdapter && generationToken && v2CanvasTextCatalog);
  const canSubmitImage = Boolean(generationAdapter && generationToken && v2CanvasImageCatalog);
  const canSubmitAudio = canCreateAudio && Boolean(generationAdapter && generationToken && v2CanvasAudioCatalog);
  const canSubmitPrompt = useCallback((kind: CanvasNodeKind) =>
    kind === "video" ? canSubmitVideo : kind === "text" ? canSubmitText : kind === "image" ? canSubmitImage : kind === "audio" && canSubmitAudio,
  [canSubmitVideo, canSubmitText, canSubmitImage, canSubmitAudio]);
  const isNodeSubmitting = useCallback((nodeId: string) => submittingNodeIds.has(nodeId) ||
    submittingNodeIds.has(`${documentId}:${nodeId}`) || activeCanvasTaskNodeIds.has(nodeId),
  [submittingNodeIds, documentId, activeCanvasTaskNodeIds]);
  const mentionScopeKey = JSON.stringify([documentScopeKey, assetScopeKey, documentId, selectedNodeId]);
  const promptToken = generationAdapter ? generationToken : null;
  const promptModelCatalogEnabled = Boolean(generationAdapter && generationToken);
  const speechScopeKey = `${assetScopeKey || "personal"}:${documentId || "draft"}`;
  const v2ImagePromptOnly = Boolean(v2CanvasImageCatalog);
  const canvasPromptEditor = useMemo<CanvasPromptEditor>(() => ({
    ...promptCommands,
    onRefreshReferencePreview: handleRefreshReferencePreview,
    mentionSuggestions, getMentionSuggestions, mentionScopeKey,
    onReadArtifact: artifactReadingEnabled ? promptCommands.onReadArtifact : undefined,
    onSelectSpeechSample: canCreateAudio ? promptCommands.onSelectSpeechSample : undefined,
    beforeCreateSpeechVoice: canCreateAudio ? promptCommands.beforeCreateSpeechVoice : undefined,
    onSkillSelect: skillSelectionEnabled ? promptCommands.onSkillSelect : undefined,
    token: promptToken, modelCatalogEnabled: promptModelCatalogEnabled, modelCatalogStatus,
    v2ImagePromptOnly, speechScopeKey, selectedNodeId, getConfig: getRuntimePromptConfig,
    canSubmit: canSubmitPrompt, isSubmitting: isNodeSubmitting
  }), [promptCommands, handleRefreshReferencePreview, mentionSuggestions, getMentionSuggestions, mentionScopeKey, artifactReadingEnabled, canCreateAudio, skillSelectionEnabled,
    promptToken, promptModelCatalogEnabled, modelCatalogStatus,
    v2ImagePromptOnly, speechScopeKey, selectedNodeId, getRuntimePromptConfig, canSubmitPrompt, isNodeSubmitting,
    generationToken]);

  const contextNodeIds = contextMenu?.mode === "node" ? contextMenu.nodeIds ?? (contextMenu.nodeId ? [contextMenu.nodeId] : []) : [];
  const contextNodes = snapshot.nodes.filter(node => contextNodeIds.includes(node.id));
  const contextNode = contextNodes.length === 1 ? contextNodes[0] : null;
  const contextCanEdit = contextNodes.length > 0 && contextNodes.every(node => node.data.artifactReference === undefined);
  const contextMediaType = contextNode?.data.mediaType ?? contextNode?.data.kind;
  const contextIsMedia = contextMediaType === "image" || contextMediaType === "video" || contextMediaType === "audio";
  const contextBusy = contextNode?.data.status === "running" || contextNode?.data.status === "queued";
  const contextMediaUrl = contextIsMedia && contextNode ? String(contextNode.data.mediaUrl || "").trim() : "";
  const contextDownloadUrl = contextNode ? String(contextNode.data.downloadUrl || contextNode.data.sourceUrl || contextMediaUrl).trim() : "";
  const contextHasDurableIdentity = Boolean(contextNode?.data.assetId || contextNode?.data.taskId);
  const contextDurableDownload = Boolean(contextNode && (
    contextNode.data.assetId && assetAdapter && assetToken || contextNode.data.taskId && taskAdapter && taskToken
  ));
  const contextCanDownload = contextIsMedia && contextCanEdit && !contextBusy && Boolean(
    contextDurableDownload || !contextHasDurableIdentity && contextDownloadUrl
  );
  const contextText = contextNode?.data.kind === "text" && contextCanEdit && !contextBusy && contextNode.data.status !== "failed"
    ? typeof contextNode.data.outputText === "string" ? contextNode.data.outputText : String(contextNode.data.prompt || "") : "";
  const copyContextNodes = () => {
    const clipboard = copyCanvasSelection(snapshotRef.current, contextNodeIds);
    if (!clipboard) return;
    canvasClipboardRef.current = clipboard;
    showTransientNotice(workspaceCopy.editNotices.copied(clipboard.nodes.length));
  };
  const duplicateContextNodes = () => {
    const clipboard = copyCanvasSelection(snapshotRef.current, contextNodeIds);
    if (!clipboard || !canAddCanvasNodes(clipboard.nodes.length)) return;
    const result = pasteCanvasClipboard(snapshotRef.current, clipboard, { preserveIncomingEdges: true });
    if (!setSnapshot(result.snapshot)) return;
    handleSelectedNodeIdsChange(result.pastedNodeIds);
    handleSelectedNodeIdChange(result.pastedNodeIds.length === 1 ? result.pastedNodeIds[0] : null);
    showTransientNotice(workspaceCopy.editNotices.pasted(result.pastedNodeIds.length));
  };
  const deleteContextNodes = () => {
    if (!contextCanEdit) return;
    commitStageSnapshot(current => applyCanvasNodeChanges(current, contextNodeIds.map(id => ({ type: "remove", id }))),
      { kind: "content", affectedNodeIds: contextNodeIds });
    clearCanvasSelection();
  };
  const downloadContextNode = async () => {
    if (!contextNode || !contextCanDownload || nodeDownloadActivity?.scope === downloadScope && nodeDownloadActivity.nodeId === contextNode.id) return;
    const activity = { scope: downloadScope, nodeId: contextNode.id };
    setNodeDownloadActivity(activity);
    try {
      if (contextDurableDownload) await handleDownloadCanvasNode(contextNode.id);
      else if (contextIsMedia) await downloadCanvasMediaFile({ url: contextDownloadUrl, title: contextNode.data.title,
        mediaType: contextMediaType, token: assetToken });
    } catch (error) {
      if (downloadMountedRef.current && downloadScopeRef.current === downloadScope) {
        setActionNotice(normalizeCanvasNoticeErrorMessage(error, "下载素材失败，请稍后重试。", catalog));
      }
    } finally {
      if (downloadMountedRef.current) setNodeDownloadActivity(current => current === activity ? null : current);
    }
  };
  const copyContextText = async () => {
    try {
      await navigator.clipboard.writeText(contextText);
      if (downloadMountedRef.current && downloadScopeRef.current === downloadScope) showTransientNotice("已复制文本。");
    } catch {
      if (downloadMountedRef.current && downloadScopeRef.current === downloadScope) setActionNotice("复制文本失败，请选中文本后重试。");
    }
  };
  const subjectNode = subjectNodeId ? snapshot.nodes.find(node => node.id === subjectNodeId) : null;
  const subjectMediaType = subjectNode?.data.mediaType ?? subjectNode?.data.kind;

  return (
    <section className="canvas-workspace" data-agent-control={Boolean(agentControl)} aria-label={workspaceCopy.ariaLabel} ref={workspaceRef}
      onFocusCapture={event => {
        // Focus changes decoration only; text edits must not rerender the workspace.
        const target = event.target;
        if (event.currentTarget.contains(target) && target.matches('input, textarea, [contenteditable="true"]')) {
          event.currentTarget.dataset.textEditing = "true";
        } else {
          delete event.currentTarget.dataset.textEditing;
        }
      }}
      onBlurCapture={() => editHistory.endGroup()}
      onPasteCapture={() => editHistory.endGroup()}
      onCompositionStartCapture={() => { composingTextRef.current = true; }}
      onCompositionEndCapture={() => { composingTextRef.current = false; editHistory.endComposition(); }}
      onPointerDownCapture={event => { if (!isCanvasShortcutTextTarget(event.target)) editHistory.endGroup(); }}>
      {documentAdapter && <CanvasLeaveTransition key={`leave:${documentScopeKey}:${documentId ?? "draft"}`} controller={documentController} />}
      <CanvasDocumentStatus key={`${documentScopeKey}:${documentId ?? "draft"}`} controller={documentController} cloudSyncEnabled={Boolean(documentAdapter)}
        projectListOpen={projectListOpen} openingProjectId={openingProjectId}
        onLocateNode={id => locateNodeRef.current?.(id)}
        onReplaceMedia={assetAdapter && assetToken && generationCatalog ? openMediaReplacementSelector : undefined}
        openingProjectTitle={projectListItems.find(project => project.id === openingProjectId)?.title}
        actionNotice={actionNotice} blockedBySync={blockedBySync} onDismissActionNotice={() => { dismissActionNotice(); setOpeningProjectId(null); }}
        onTitleCommit={handleTitleCommit} onToggleProjectList={handleToggleProjectList} onNewProject={handleNewProject} />
      {capacityNotice === capacityScope ? <CanvasAlertDialog title="画布节点数量已达上限" message={CANVAS_CAPACITY_MESSAGE}
          onClose={() => setCapacityNotice(null)} /> : null}
      {projectListOpen ? (
        <CanvasProjectList
          activeProjectId={documentId}
          state={projectListState}
          items={projectListItems}
          onRefresh={loadProjectList}
          onOpenProject={handleOpenProject}
          onRenameProject={setProjectRenameDialog}
          onDeleteProject={setProjectDeleteDialog}
        />
      ) : null}
      {projectRenameDialog ? (
        <CanvasGroupNameDialog
          title={workspaceCopy.renameProject}
          fieldLabel={workspaceCopy.projectName}
          initialValue={projectRenameDialog.title || workspaceCopy.untitled}
          onSubmit={handleProjectRenameSubmit}
          onCancel={() => setProjectRenameDialog(null)}
        />
      ) : null}
      {projectDeleteDialog ? (
        <CanvasProjectDeleteDialog
          project={projectDeleteDialog}
          onCancel={() => setProjectDeleteDialog(null)}
          onConfirm={handleProjectDeleteConfirm}
        />
      ) : null}
      <Suspense fallback={<WorkspaceLoading kind="canvas" layout="stage" label={workspaceCopy.stageLoading} />}>
        {documentReady ? <CanvasStage
          key={`${documentScopeKey}:${documentId ?? "draft"}`}
          backgroundHost={backgroundHost}
          agentFocus={agentFocus}
          locateNodeRef={locateNodeRef}
          fitAgentContent={externalRevision !== undefined}
          snapshot={snapshot}
          promptEditor={canvasPromptEditor}
          onSnapshotChange={commitStageSnapshot}
          connectionOptions={canvasConnectionOptions}
          onCloseContextMenu={closeCanvasOverlays}
          onOpenContextMenu={openContextMenu}
          onAddNode={addNode}
          onOpenConnectionNodeMenu={openConnectionNodeMenu}
          connectionPreview={connectionNodeMenu ? {
            sourceNodeId: connectionNodeMenu.sourceNodeId,
            sourcePosition: connectionNodeMenu.sourcePosition,
            targetPosition: connectionNodeMenu.flowPosition
          } : null}
          onViewportChange={handleCanvasViewportChange}
          onSelectedNodeIdChange={handleSelectedNodeIdChange}
          onAgentReferenceSelectionChange={onAgentReferenceSelectionChange ? handleAgentReferenceSelectionChange : undefined}
          selectedNodeIds={selectedNodeIds}
          onSelectedNodeIdsChange={handleSelectedNodeIdsChange}
          onCreateGroup={handleCreateGroup}
          onGroupRun={handleRunGroup}
          onBatchDownloadNodes={handleBatchDownloadNodes}
          batchDownloading={batchDownloading}
          onReplaceMediaNode={openMediaReplacementSelector}
          onRefreshMediaNode={handleRefreshMediaNode}
          onDownloadMediaNode={assetAdapter || taskAdapter ? handleDownloadCanvasNode : undefined}
          imageShortcuts={canvasImageShortcutRuntime}
          videoShortcuts={canvasVideoShortcutRuntime}
          audioShortcuts={assetAdapter && assetToken ? canvasAudioShortcutRuntime : null}
          onPreviewMedia={promptCommands.onPreviewMedia}
          onPanoramaCapture={handleCanvasPanoramaCapture}
          onOpenDirectorDesk={setDirectorDeskNodeId}
        /> : documentLoading ? <WorkspaceLoading kind="canvas" layout="stage" label={workspaceCopy.stageLoading} />
          : <div className="canvas-stage-loading" />}
      </Suspense>
      {groupNameDialog ? (
        <CanvasGroupNameDialog
          title={workspaceCopy.nameGroup}
          initialValue={groupNameDialog.title}
          confirmLabel={workspaceCopy.create}
          onSubmit={handleCreateGroupSubmit}
          onCancel={() => setGroupNameDialog(null)}
        />
      ) : null}
      {nodeRenameDialog ? <CanvasGroupNameDialog title="重命名节点" fieldLabel="节点名称"
        initialValue={nodeRenameDialog.title}
        onSubmit={title => { handleNodeTitleChange(nodeRenameDialog.nodeId, title); setNodeRenameDialog(null); }}
        onCancel={() => setNodeRenameDialog(null)} /> : null}
      <CanvasToolRail
        agentControl={agentControl}
        onAddNode={(kind) => addNode(kind)}
        onUpload={() => openAssetSelector("upload")}
      />
      {contextMenu ? (
        contextMenu.mode === "node" ? contextNodes.length > 0 ? <CanvasNodeContextMenu
          key={`${contextMenu.nodeId}:${contextMenu.viewPosition.x}:${contextMenu.viewPosition.y}`}
          position={contextMenu.viewPosition}
          title={contextNode?.data.title || "节点"} selectedCount={contextNodes.length}
          canEdit={contextCanEdit} canPaste={Boolean(canvasClipboardRef.current?.nodes.length)}
          onClose={closeCanvasOverlays}
          onCopy={copyContextNodes} onDuplicate={duplicateContextNodes} onDelete={deleteContextNodes}
          onRename={contextNode ? () => setNodeRenameDialog({ nodeId: contextNode.id, title: contextNode.data.title }) : undefined}
          onPaste={() => { handlePasteCanvasNodes(contextMenu.flowPosition); }}
          onPreview={contextNode && contextIsMedia && contextMediaUrl && !contextBusy ? () => promptCommands.onPreviewMedia({
            url: contextMediaUrl, mediaType: contextMediaType, title: contextNode.data.title, sourceNodeId: contextNode.id,
            downloadUrl: contextHasDurableIdentity ? undefined : contextDownloadUrl || undefined,
            ...(contextMediaType === "image" ? { cropRegion: contextNode.data.cropRegion as CanvasMediaPreviewRequest["cropRegion"],
              ...(contextNode.data.panorama720 ? { viewMode: "panorama" as const } : {}) } : {})
          }) : undefined}
          onDownload={contextCanDownload ? () => { void downloadContextNode(); } : undefined}
          downloading={batchDownloading || nodeDownloadActivity?.scope === downloadScope && nodeDownloadActivity.nodeId === contextNode?.id}
          onCopyText={contextText.trim() ? () => { void copyContextText(); } : undefined}
          onReplace={contextNode && contextIsMedia && contextCanEdit && !contextBusy && assetAdapter && assetToken
            ? () => openMediaReplacementSelector(contextNode.id, contextMediaType) : undefined}
          onAddSubject={contextNode?.data.assetId && contextIsMedia && contextCanEdit && !contextBusy
            ? () => setSubjectNodeId(contextNode.id) : undefined}
          onCreateGroup={contextNodes.length > 1 && contextCanEdit ? () => setGroupNameDialog({
            title: workspaceCopy.defaultGroupTitle((snapshot.groups?.length || 0) + 1), nodeIds: contextNodeIds
          }) : undefined}
          onBatchDownload={contextNodes.length > 1 && contextCanEdit && documentAdapter?.downloadBundle && documentId
            ? () => handleBatchDownloadNodes(contextNodeIds) : undefined}
        /> : null : contextMenu.mode === "add" ? <CanvasAddNodeMenu
          position={contextMenu.viewPosition}
          onAddNode={(kind) => addNode(kind, contextMenu.flowPosition)}
          onUpload={() => openAssetSelector("upload", contextMenu.flowPosition)}
          onClose={closeCanvasOverlays}
        /> : <CanvasContextMenu
          key={`${contextMenu.viewPosition.x}:${contextMenu.viewPosition.y}`}
          position={contextMenu.viewPosition}
          onAddNode={(kind) => addNode(kind, contextMenu.flowPosition)}
          onUpload={() => openAssetSelector("upload", contextMenu.flowPosition)}
          onClose={closeCanvasOverlays}
          canPaste={Boolean(canvasClipboardRef.current?.nodes.length)} canUndo={editHistory.size > 0} canRedo={editHistory.redoSize > 0}
          onPaste={() => { handlePasteCanvasNodes(contextMenu.flowPosition); closeCanvasOverlays(); }}
          onUndo={() => { handleCanvasUndo(); closeCanvasOverlays(); }}
          onRedo={() => { handleCanvasRedo(); closeCanvasOverlays(); }}
          onArrange={() => commitStageSnapshot(current => arrangeCanvasSnapshot(current),
            { kind: "layout", affectedNodeIds: snapshot.nodes.map(node => node.id) })}
        />
      ) : null}
      {subjectNode?.data.assetId && (subjectMediaType === "image" || subjectMediaType === "video" || subjectMediaType === "audio")
        ? <Suspense fallback={null}><AddSubjectDialog asset={{ assetId: subjectNode.data.assetId, name: subjectNode.data.title,
          mediaKind: subjectMediaType, previewUrl: resolveRuntimeUrl(String(subjectNode.data.mediaUrl || "")) || undefined }}
          onClose={() => setSubjectNodeId(null)} /></Suspense> : null}
      {connectionNodeMenu ? (
        <CanvasConnectionNodeMenu
          position={connectionNodeMenuViewPosition ?? connectionNodeMenu.viewPosition}
          sourceKind={connectionMenuSourceNode?.data.kind}
          onAddNode={addConnectedNode}
        />
      ) : null}
      {activeSubjectMention ? <Suspense fallback={null}>
        <CanvasSubjectMentionDialog key={`${documentScopeKey}:${documentId}:${activeSubjectMention.nodeId}`}
          allowedTypes={activeSubjectMention.allowedTypes} onSelect={handleSubjectMentionSelect} onClose={closeSubjectMention} />
      </Suspense> : null}
      {assetSelectorOpen && generationCatalog && assetAdapter && assetToken ? (
        <Suspense fallback={null}>
          <AssetSelector
            key={`${documentScopeKey}:${requestedDocumentId ?? "draft"}:${localEditorEpoch}:${assetScopeKey || "personal"}`}
            open={assetSelectorOpen}
            onClose={closeAssetSelector}
            onSelect={handleSelectAsset}
            token={assetToken}
            type={speechSampleContext ? "audio" : replaceMediaNodeContext?.mediaType || "all"}
            initialTab={assetSelectorInitialTab}
            persistUploadToLibrary
            deferUploadPreview={!speechSampleContext && !replaceMediaNodeContext && Boolean(assetAdapter.viewAccess || assetAdapter.view) && Boolean(documentId)}
            fetchAssetListWithToken={assetAdapter?.list}
            uploadAssetWithToken={assetAdapter?.upload}
            touchAssetWithToken={keepV2AssetSelectionReadOnly}
            taskFeedEnabled={false}
            enableSubjects={!speechSampleContext}
            maxAudioFileSizeBytes={speechSampleContext ? 10 * 1024 * 1024 : undefined}
            assetCacheKey={assetScopeKey ? `canvas:${assetScopeKey}` : undefined}
            allowMultiUpload={!replaceMediaNodeContext && !speechSampleContext}
            maxUploadCount={replaceMediaNodeContext || speechSampleContext ? 1 : null}
            canSelectAssets={assets => Boolean(replaceMediaNodeContext || speechSampleContext) || canAddCanvasNodes(assets.length)}
            onBeforeUploadBatch={admitCanvasUploadBatch}
            onUploadBatchEnd={releaseCanvasUploadBatch}
            copy={generationCatalog.assetSelector}
            onUploadStart={speechSampleContext ? undefined : handleCanvasUploadStart}
            onUploadComplete={speechSampleContext ? undefined : handleCanvasUploadComplete}
            onUploadError={speechSampleContext ? undefined : handleCanvasUploadError}
          />
        </Suspense>
      ) : null}
      {mediaPreview ? (
        <Suspense fallback={null}>
          <CanvasMediaPreviewDialog
            preview={mediaPreview}
            token={assetToken}
            onDownload={mediaPreview.sourceNodeId && (
              (assetAdapter && assetToken && previewAsset) ||
              (taskAdapter && taskToken && previewTaskId)
            )
              ? () => handleDownloadCanvasNode(mediaPreview.sourceNodeId as string)
              : undefined}
            onClose={closeMediaPreview}
            onPanoramaCapture={handleCanvasPanoramaCapture}
          />
        </Suspense>
      ) : null}
      {activeDirectorDeskNode ? (
        <Suspense fallback={null}>
          <CanvasDirectorDeskDialog
            key={activeDirectorDeskNode.id} documentId={documentId || ""} nodeId={activeDirectorDeskNode.id} saveFirst={saveLatest}
            instanceId={`${documentId || "draft"}:${activeDirectorDeskNode.id}`}
            project={activeDirectorDeskNode.data.directorProject}
            panorama={activeDirectorDeskPanorama}
            onCaptures={(captures) => handleDirectorDeskCaptures(activeDirectorDeskNode.id, captures)}
            onProjectChange={(project) => {
              setSnapshot((current) => updateCanvasNodeData(current, activeDirectorDeskNode.id, { directorProject: project }));
            }}
            onPanoramaRemoved={(input) => handleDirectorDeskPanoramaRemoved(activeDirectorDeskNode.id, input)}
            onClose={() => setDirectorDeskNodeId(null)}
          />
        </Suspense>
      ) : null}
    </section>
  );
}
