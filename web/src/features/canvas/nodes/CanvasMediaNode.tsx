import { localizeTaskFailureMessage, taskFailureMessage } from "../../tasks/task-failure";
import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type SyntheticEvent
} from "react";
import { CANVAS_MEDIA_FRAME_WIDTHS, getCanvasVisualMediaFrameSize, readCanvasMeasuredMediaGeometry,
  rememberCanvasMeasuredMediaGeometry, resolveCanvasMediaGeometryIdentity, resolveStoredCanvasMediaDimensions,
  type CanvasMeasuredMediaGeometry } from "../canvasMediaGeometry";
import {
  ChevronDown,
  Camera,
  Crop,
  Download,
  ExternalLink,
  FileText,
  Grid3X3,
  Grid2X2,
  Image,
  Library,
  Music,
  Orbit,
  Pause,
  Paintbrush,
  Play,
  Scissors,
  Gauge,
  Upload,
  Video,
  type LucideIcon
} from "lucide-react";
import { NodeToolbar, Position, useStoreApi, useUpdateNodeInternals, type NodeProps } from "@xyflow/react";
import { CanvasNodeHandle } from "../components/CanvasNodeHandle";
import { scheduleCanvasNodeInternals } from "../canvasNodeInternalsBatch";
import { selectCanvasMediaPreview } from "../canvasMediaPreview";
import { observeCanvasMediaVisibility } from "../canvasMediaVisibility";
import { useCanvasVideoPreview } from "../hooks/useCanvasVideoPreview";
import { CanvasVideoControls } from "../components/CanvasVideoControls";
import { CanvasAudioEditorPopover } from "../components/CanvasAudioEditorPopover";
import { resolveRuntimeUrl } from "../../../lib/runtime";
import { CanvasNodePromptAnchor } from "../components/CanvasPromptComposerAnchor";
import { CanvasNodeTitle } from "../components/CanvasNodeTitle";
import type { CanvasPanoramaCapture } from "../components/CanvasPanoramaViewer";
import { downloadCanvasMediaFile } from "../canvasDownloads";
import type {
  CanvasImageCropImageDimensions,
  CanvasImageMarkupImageDimensions,
  CanvasImageMarkupPoint,
  CanvasImageMarkupRect,
  CanvasImageMarkupStroke,
  CanvasImageMarkupText,
  CanvasImageShortcutAction,
  CanvasImageShortcutActionId
} from "../canvasImageShortcuts";
import type { CanvasImageCropRegion } from "../canvasImageCrop";
import type { CanvasVideoShortcutActionId } from "../canvasVideoShortcuts";
import { getCanvasAudioSourceIdentity, type CanvasAudioEditMode, type CanvasAudioShortcutRuntime } from "../canvasAudioShortcuts";
import type { CanvasMediaType, CanvasNode } from "../types";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";

const CanvasImageCropEditor = lazy(() =>
  import("../components/CanvasImageCropEditor").then((module) => ({ default: module.CanvasImageCropEditor }))
);
const CanvasAudioEditor = lazy(() =>
  import("../components/CanvasAudioEditor").then((module) => ({ default: module.CanvasAudioEditor }))
);
const CanvasImageMarkupEditor = lazy(() =>
  import("../components/CanvasImageMarkupEditor").then((module) => ({ default: module.CanvasImageMarkupEditor }))
);
const CanvasPanoramaViewer = lazy(() =>
  import("../components/CanvasPanoramaViewer").then((module) => ({ default: module.CanvasPanoramaViewer }))
);
const AddSubjectDialog = lazy(() => import("../../subjects/AddSubjectDialog")
  .then((module) => ({ default: module.AddSubjectDialog })));

function CanvasImageEditorLoading() {
  return (
    <div className="canvas-node__editor-loading" role="status" aria-label="Loading image editor">
      <span />
    </div>
  );
}

const mediaIcon = {
  image: Image,
  video: Video,
  audio: Music
};

const imageShortcutIcon: Record<CanvasImageShortcutActionId, LucideIcon> = {
  describe: FileText,
  "panorama-720": Orbit,
  "grid-split": Grid3X3,
  crop: Crop,
  annotate: Paintbrush
};

const canvasImageGridSplitOptions = [
  { rows: 2, cols: 2 },
  { rows: 3, cols: 3 },
  { rows: 4, cols: 4 }
];

const CANVAS_AUDIO_WAVEFORM_BAR_COUNT = 48;

const fallbackAudioWaveformBars = Array.from({ length: CANVAS_AUDIO_WAVEFORM_BAR_COUNT }, () => 18);

function buildCanvasAudioWaveformBars(audioBuffer: AudioBuffer): number[] {
  if (audioBuffer.length <= 0 || audioBuffer.numberOfChannels <= 0) {
    return fallbackAudioWaveformBars;
  }

  const channelData = Array.from({ length: audioBuffer.numberOfChannels }, (_, channelIndex) =>
    audioBuffer.getChannelData(channelIndex)
  );
  const rawPeaks = Array.from({ length: CANVAS_AUDIO_WAVEFORM_BAR_COUNT }, (_, barIndex) => {
    const start = Math.floor((barIndex / CANVAS_AUDIO_WAVEFORM_BAR_COUNT) * audioBuffer.length);
    const end = Math.max(start + 1, Math.floor(((barIndex + 1) / CANVAS_AUDIO_WAVEFORM_BAR_COUNT) * audioBuffer.length));
    const sampleStep = Math.max(1, Math.floor((end - start) / 120));
    let peak = 0;

    for (let sampleIndex = start; sampleIndex < end; sampleIndex += sampleStep) {
      for (const channel of channelData) {
        peak = Math.max(peak, Math.abs(channel[sampleIndex] || 0));
      }
    }

    return peak;
  });
  const maxPeak = Math.max(...rawPeaks, 0.001);

  return rawPeaks.map((peak) => Math.max(8, Math.round((peak / maxPeak) * 100)));
}

function formatCanvasAudioTime(seconds?: number): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    return "--:--";
  }

  const totalSeconds = Math.floor(seconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const remainingSeconds = totalSeconds % 60;
  const paddedMinutes = String(minutes).padStart(2, "0");
  const paddedSeconds = String(remainingSeconds).padStart(2, "0");

  return hours > 0
    ? `${hours}:${paddedMinutes}:${paddedSeconds}`
    : `${paddedMinutes}:${paddedSeconds}`;
}

function resolveCanvasMediaUrl(value: string): string {
  const raw = String(value || "").trim();
  return raw.startsWith("/") ? raw : resolveRuntimeUrl(raw);
}

function isReferenceOnlyCanvasMediaNode(data: CanvasNode["data"]) {
  const source = String(data.source || "").trim();
  // Earlier director exports were mislabeled as generated outputs. Display
  // those saved captures as references without rewriting their saved content
  // or hiding a prompt/task the user has since created from the image.
  if (data.kind === "image" && source === "director-desk" &&
      !String(data.prompt || "").trim() && !String(data.taskId || "").trim()) {
    return true;
  }
  const canvasRole = String(data.canvasRole || "").trim();
  if (canvasRole === "reference") {
    if (data.kind === "image" && data.source === "narrative-subject" && String(data.prompt || "").trim()) {
      return false;
    }
    return true;
  }
  if (canvasRole === "task" || canvasRole === "output") return false;

  if (source === "upload" || source === "asset") {
    return true;
  }

  const mediaUrl = String(data.mediaUrl || "").trim();
  const prompt = String(data.prompt || "").trim();
  const taskId = String(data.taskId || "").trim();
  const routeKey = String(data.routeKey || "").trim();
  const model = String(data.model || "").trim();
  const hasTaskIdentity = Boolean(prompt || taskId || routeKey || model || source === "generated" || source === "canvas");

  return Boolean(mediaUrl && !hasTaskIdentity);
}

function isReplaceableCanvasMediaNode(data: CanvasNode["data"]) {
  const source = String(data.source || "").trim();
  if (source === "upload" || source === "asset") {
    return true;
  }
  if (source) {
    return false;
  }

  const canvasRole = String(data.canvasRole || "").trim();
  const mediaUrl = String(data.mediaUrl || "").trim();
  if (canvasRole !== "reference" || !mediaUrl) {
    return false;
  }

  const prompt = String(data.prompt || "").trim();
  const taskId = String(data.taskId || "").trim();
  const routeKey = String(data.routeKey || "").trim();
  const model = String(data.model || "").trim();

  return !(prompt || taskId || routeKey || model);
}

function readPositiveMediaNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function readCropNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function clampMarkupCoordinate(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return 0;
  }
  return Math.min(1, Math.max(0, parsed));
}

function normalizeMarkupStrokes(value: unknown): CanvasImageMarkupStroke[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((stroke) => {
      if (!stroke || typeof stroke !== "object" || Array.isArray(stroke)) {
        return null;
      }

      const record = stroke as Record<string, unknown>;
      const points = Array.isArray(record.points)
        ? record.points
            .map((point) => {
              if (!point || typeof point !== "object" || Array.isArray(point)) {
                return null;
              }
              const pointRecord = point as Record<string, unknown>;
              return {
                x: clampMarkupCoordinate(pointRecord.x),
                y: clampMarkupCoordinate(pointRecord.y)
              };
            })
            .filter((point): point is CanvasImageMarkupPoint => Boolean(point))
        : [];

      return {
        id: String(record.id || `stroke-${points.length}`),
        color: String(record.color || "#ff2d2d"),
        size: readPositiveMediaNumber(record.size) || 18,
        points
      };
    })
    .filter((stroke): stroke is CanvasImageMarkupStroke => Boolean(stroke && stroke.points.length > 0));
}

function normalizeMarkupRects(value: unknown): CanvasImageMarkupRect[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((rect) => {
      if (!rect || typeof rect !== "object" || Array.isArray(rect)) {
        return null;
      }
      const record = rect as Record<string, unknown>;
      const width = clampMarkupCoordinate(record.width);
      const height = clampMarkupCoordinate(record.height);
      if (width <= 0 || height <= 0) {
        return null;
      }

      return {
        id: String(record.id || `rect-${width}-${height}`),
        color: String(record.color || "#ff2d2d"),
        size: readPositiveMediaNumber(record.size) || 18,
        x: clampMarkupCoordinate(record.x),
        y: clampMarkupCoordinate(record.y),
        width,
        height
      };
    })
    .filter((rect): rect is CanvasImageMarkupRect => Boolean(rect));
}

function normalizeMarkupTexts(value: unknown): CanvasImageMarkupText[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        return null;
      }
      const record = item as Record<string, unknown>;
      const text = String(record.text || "").trim();
      if (!text) {
        return null;
      }

      return {
        id: String(record.id || `text-${text}`),
        color: String(record.color || "#ff2d2d"),
        size: readPositiveMediaNumber(record.size) || 18,
        x: clampMarkupCoordinate(record.x),
        y: clampMarkupCoordinate(record.y),
        text
      };
    })
    .filter((item): item is CanvasImageMarkupText => Boolean(item));
}

function getMarkupStrokePath(points: CanvasImageMarkupPoint[]) {
  return points
    .map((point, index) => {
      const x = Math.round(clampMarkupCoordinate(point.x) * 1000);
      const y = Math.round(clampMarkupCoordinate(point.y) * 1000);
      return `${index === 0 ? "M" : "L"} ${x} ${y}`;
    })
    .join(" ");
}

function CanvasImageAnnotationPreview({
  sourceUrl,
  strokes,
  rects,
  texts,
  onImageLoad,
  onImageError
}: {
  sourceUrl: string;
  strokes: CanvasImageMarkupStroke[];
  rects: CanvasImageMarkupRect[];
  texts: CanvasImageMarkupText[];
  onImageLoad: (event: SyntheticEvent<HTMLImageElement>) => void;
  onImageError: () => void;
}) {
  return (
    <div className="canvas-node__annotation-preview">
      <img src={sourceUrl} alt="" loading="lazy" decoding="async" draggable={false} onLoad={onImageLoad} onError={onImageError} />
      <svg
        className="canvas-node__annotation-overlay"
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {strokes.map((stroke) => (
          <path
            key={stroke.id}
            d={getMarkupStrokePath(stroke.points)}
            fill="none"
            stroke={stroke.color}
            strokeWidth={stroke.size}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.88"
          />
        ))}
        {rects.map((rect) => (
          <rect
            key={rect.id}
            x={Math.round(clampMarkupCoordinate(rect.x) * 1000)}
            y={Math.round(clampMarkupCoordinate(rect.y) * 1000)}
            width={Math.round(clampMarkupCoordinate(rect.width) * 1000)}
            height={Math.round(clampMarkupCoordinate(rect.height) * 1000)}
            fill="none"
            stroke={rect.color}
            strokeWidth={rect.size}
            opacity="0.9"
          />
        ))}
        {texts.map((item) => (
          <text
            key={item.id}
            x={Math.round(clampMarkupCoordinate(item.x) * 1000)}
            y={Math.round(clampMarkupCoordinate(item.y) * 1000)}
            fill={item.color}
            fontSize={Math.max(12, item.size * 2)}
            fontWeight="700"
            dominantBaseline="middle"
          >
            {item.text}
          </text>
        ))}
      </svg>
    </div>
  );
}

function resolveCanvasMediaCropRegion(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const region = value as Record<string, unknown>;
  const x = Math.min(1, Math.max(0, readCropNumber(region.x)));
  const y = Math.min(1, Math.max(0, readCropNumber(region.y)));
  const width = Math.min(1, Math.max(0.01, readCropNumber(region.width)));
  const height = Math.min(1, Math.max(0.01, readCropNumber(region.height)));

  return { x, y, width, height };
}

function resolveStoredMediaDimensions(data: CanvasNode["data"]): { width: number; height: number } {
  return resolveStoredCanvasMediaDimensions(data);
}

function resolveCanvasMediaFrame(
  mediaType: CanvasMediaType,
  dimensions: { width: number; height: number }
): {
  articleStyle: CSSProperties;
  mediaStyle?: CSSProperties;
  isPortrait: boolean;
} {
  if (mediaType === "audio") {
    return {
      articleStyle: {
        "--canvas-media-width": `${CANVAS_MEDIA_FRAME_WIDTHS.audio}px`
      } as CSSProperties,
      isPortrait: false
    };
  }

  const hasDimensions = dimensions.width > 0 && dimensions.height > 0;
  const isPortrait = hasDimensions && dimensions.height > dimensions.width;
  const displayWidth = getCanvasVisualMediaFrameSize(dimensions).width;

  const articleStyle = {
    "--canvas-media-width": `${displayWidth}px`,
    ...(hasDimensions
      ? {
          "--canvas-media-aspect-ratio": `${dimensions.width} / ${dimensions.height}`
        }
      : {})
  } as CSSProperties;

  return {
    articleStyle,
    mediaStyle: hasDimensions
      ? ({
          aspectRatio: `${dimensions.width} / ${dimensions.height}`
        } as CSSProperties)
      : undefined,
    isPortrait
  };
}

type CanvasMediaPreviewRuntime = {
  onPreview?: (request: {
    url: string;
    downloadUrl?: string;
    mediaType: CanvasMediaType;
    title: string;
    cropRegion?: CanvasImageCropRegion;
    viewMode?: "standard" | "panorama";
    panoramaCaptureMode?: "current" | "cardinal";
    sourceNodeId?: string;
  }) => void;
  onDownload?: (nodeId: string) => Promise<void>;
};

type CanvasMediaReplaceRuntime = {
  onReplace?: (nodeId: string, mediaType: CanvasMediaType) => void;
};

type CanvasMediaRefreshRuntime = {
  onRefresh?: (nodeId: string) => void | Promise<void>;
};

type CanvasImageShortcutRuntime = {
  selected?: boolean;
  actions?: CanvasImageShortcutAction[];
  onAction?: (nodeId: string, actionId: CanvasImageShortcutActionId) => void;
  onCrop?: (nodeId: string) => void;
  onGridSplit?: (nodeId: string, rows: number, cols: number) => void;
};

type CanvasPanoramaRuntime = {
  onCapture?: (sourceNodeId: string, captures: CanvasPanoramaCapture[]) => void;
};

type CanvasVideoShortcutRuntime = {
  selected?: boolean;
  canExtractFrames?: boolean;
  canSeparateAudio?: boolean;
  onExtractFrames?: (nodeId: string) => void;
  onSeparateAudio?: (nodeId: string) => void;
  submittingAction?: CanvasVideoShortcutActionId | null;
};

type CanvasImageMarkupRuntime = {
  active?: boolean;
  onSave?: (
    nodeId: string,
    strokes: CanvasImageMarkupStroke[],
    annotatedImageUrl?: string,
    imageDimensions?: CanvasImageMarkupImageDimensions,
    rects?: CanvasImageMarkupRect[],
    texts?: CanvasImageMarkupText[]
  ) => void;
  onCancel?: (nodeId: string) => void;
};

type CanvasImageCropRuntime = {
  active?: boolean;
  onSave?: (
    nodeId: string,
    cropRegion: CanvasImageCropRegion,
    croppedImageUrl?: string,
    imageDimensions?: CanvasImageCropImageDimensions
  ) => void;
  onCancel?: (nodeId: string) => void;
};

export const CanvasMediaNode = memo(function CanvasMediaNode({ id, data, selected, dragging }: NodeProps<CanvasNode>) {
  const updateNodeInternals = useUpdateNodeInternals();
  const flowStore = useStoreApi();
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const copy = catalog.mediaNode;
  const [subjectDialogAssetId, setSubjectDialogAssetId] = useState("");
  const mediaType = data.mediaType || (data.kind === "video" || data.kind === "audio" ? data.kind : "image");
  const Icon = mediaIcon[mediaType];
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioEditor, setAudioEditor] = useState<{
    mode: CanvasAudioEditMode; identity: string; scopeKey?: object; url?: string; error?: string;
  } | null>(null);
  const stackRef = useRef<HTMLDivElement | null>(null);
  const [visiblePanoramaUrl, setVisiblePanoramaUrl] = useState("");
  const [failedPreviews, setFailedPreviews] = useState<{ source: string; urls: string[] }>({ source: "", urls: [] });
  const [measuredPreview, setMeasuredPreview] = useState({ url: "", width: 0, height: 0 });
  const waveformRef = useRef<HTMLSpanElement | null>(null);
  const [playingAudioUrl, setPlayingAudioUrl] = useState("");
  const [audioTiming, setAudioTiming] = useState<{
    url: string;
    currentTime: number;
    duration?: number;
  }>({
    url: "",
    currentTime: 0
  });
  const [decodedAudioWaveform, setDecodedAudioWaveform] = useState<{
    url: string;
    bars: number[];
    duration?: number;
  }>({
    url: "",
    bars: []
  });
  const [gridSplitMenuOpen, setGridSplitMenuOpen] = useState(false);
  const [loadedMediaDimensions, setLoadedMediaDimensions] = useState<CanvasMeasuredMediaGeometry | null>(null);
  const [failedMediaUrl, setFailedMediaUrl] = useState("");
  const automaticRefreshUsed = useRef(false);
  const [refreshingPreview, setRefreshingPreview] = useState(false);
  const [downloadingMediaUrl, setDownloadingMediaUrl] = useState("");
  const [panoramaCaptureRequest, setPanoramaCaptureRequest] = useState<{
    id: number;
    sourceUrl: string;
    mode: "current" | "cardinal";
  } | null>(null);
  const promptPreview = String(data.prompt || "").trim();
  const status = String(data.status || "").trim();
  const source = String(data.source || "").trim();
  const rawErrorMessage = String(data.errorMessage || "").trim() ||
    (status === "failed" ? taskFailureMessage(undefined) : "");
  const errorMessage = localizeTaskFailureMessage(rawErrorMessage) || rawErrorMessage;
  const isBusy = status === "queued" || status === "running";
  const isFailed = status === "failed";
  const isUploadNode = source === "upload";
  const isReferenceOnlyNode = isReferenceOnlyCanvasMediaNode(data);
  const mediaUrl = String(data.mediaUrl || "").trim();
  const downloadUrl = String(data.downloadUrl || data.sourceUrl || data.mediaUrl || "").trim();
  const runtimeMediaUrl = resolveCanvasMediaUrl(mediaUrl);
  const geometryIdentity = useMemo(() => resolveCanvasMediaGeometryIdentity({ kind: data.kind, mediaType: data.mediaType,
    assetId: data.assetId, mediaId: data.mediaId, media_id: data.media_id, cropRegion: data.cropRegion, renderedCropRegion: data.renderedCropRegion,
    annotationStrokes: data.annotationStrokes, annotationRects: data.annotationRects, annotationTexts: data.annotationTexts }, runtimeMediaUrl),
    [data.assetId, data.mediaId, data.media_id, data.mediaType, data.kind, data.cropRegion, data.renderedCropRegion,
      data.annotationStrokes, data.annotationRects, data.annotationTexts, runtimeMediaUrl]);
  const measuredMediaGeometry = loadedMediaDimensions?.identity === geometryIdentity.key
    ? loadedMediaDimensions : readCanvasMeasuredMediaGeometry(geometryIdentity);
  const runtimePlaybackUrl = mediaType === "video" && data.playbackSourceUrl === mediaUrl && data.playbackUrl
    ? resolveCanvasMediaUrl(data.playbackUrl) : "";
  const runtimeDownloadUrl = resolveCanvasMediaUrl(downloadUrl);
  const mediaLoadFailed = Boolean(runtimeMediaUrl && failedMediaUrl === runtimeMediaUrl);
  const mediaId = String(data.mediaId || data.media_id || "").trim();
  const assetId = String(data.assetId || "").trim();
  const canAddSubject = Boolean(assetId);
  const addSubjectLabel = "添加到主体库";
  const taskId = String(data.taskId || "").trim();
  // The cloud snapshot keeps provenance and durable IDs, not in-flight upload state.
  const uploadUnconfirmed = isUploadNode && !isBusy && !assetId && !taskId && !mediaUrl;
  const previewRuntime = data.__mediaPreview as CanvasMediaPreviewRuntime | undefined;
  const panoramaRuntime = data.__panorama as CanvasPanoramaRuntime | undefined;
  const mediaReplaceRuntime = data.__mediaReplace as CanvasMediaReplaceRuntime | undefined;
  const mediaRefreshRuntime = data.__mediaRefresh as CanvasMediaRefreshRuntime | undefined;
  useEffect(() => { automaticRefreshUsed.current = false; }, [assetId, taskId, mediaId, mediaType]);
  const imageShortcutRuntime = data.__imageShortcuts as CanvasImageShortcutRuntime | undefined;
  const videoShortcutRuntime = data.__videoShortcuts as CanvasVideoShortcutRuntime | undefined;
  const audioShortcutRuntime = data.__audioShortcuts as CanvasAudioShortcutRuntime | undefined;
  const promptEditorRuntime = data.__promptEditor as { token?: string | null } | undefined;
  const imageMarkupRuntime = data.__imageMarkup as CanvasImageMarkupRuntime | undefined;
  const imageCropRuntime = data.__imageCrop as CanvasImageCropRuntime | undefined;
  const rawProgress = Number(data.progress);
  const progress = Number.isFinite(rawProgress)
    ? Math.min(100, Math.max(0, Math.round(rawProgress)))
    : undefined;
  const explicitProgressLabel = String(data.progressLabel || "").trim();
  const hasMediaActions = Boolean(mediaUrl);
  const isAudioNode = mediaType === "audio";
  const isImageNode = mediaType === "image";
  const isPanoramaImageNode = Boolean(isImageNode && data.panorama720);
  const isPanoramaCapturePreviewLoading = Boolean(
    isImageNode &&
      source === "panorama-capture" &&
      status === "success" &&
      runtimeMediaUrl &&
      !mediaLoadFailed &&
      !measuredMediaGeometry
  );
  const isMediaPending = isBusy || isPanoramaCapturePreviewLoading;
  const hasResultMedia = Boolean(mediaUrl);
  const isAudioPlaying = Boolean(runtimeMediaUrl) && playingAudioUrl === runtimeMediaUrl;
  const currentAudioTiming = audioTiming.url === runtimeMediaUrl ? audioTiming : null;
  const audioDuration = readPositiveMediaNumber(currentAudioTiming?.duration) ||
    (decodedAudioWaveform.url === runtimeMediaUrl ? readPositiveMediaNumber(decodedAudioWaveform.duration) : 0) ||
    readPositiveMediaNumber(data.durationSeconds);
  const audioCurrentLabel = formatCanvasAudioTime(currentAudioTiming?.currentTime ?? 0);
  const audioDurationLabel = formatCanvasAudioTime(audioDuration || undefined);
  const audioProgressPercent =
    audioDuration > 0
      ? Math.min(100, Math.max(0, ((currentAudioTiming?.currentTime ?? 0) / audioDuration) * 100))
      : 0;
  const audioWaveformBars =
    decodedAudioWaveform.url === runtimeMediaUrl && decodedAudioWaveform.bars.length > 0
      ? decodedAudioWaveform.bars
      : fallbackAudioWaveformBars;
  const audioWaveformStyle = {
    "--canvas-audio-progress": `${audioProgressPercent.toFixed(2)}%`
  } as CSSProperties;
  const previewTitle = String(data.title || "").trim();
  const modelLabel = String(data.model || "").trim();
  const shouldUseGenericMediaTitle = data.titleEdited !== true && (source === "generated" || (modelLabel && previewTitle === modelLabel));
  const mediaTitle = shouldUseGenericMediaTitle ? mediaType : previewTitle || mediaType;
  const showPreviewAction = hasMediaActions && !isAudioNode;
  const v2AssetDownload = assetId || taskId ? previewRuntime?.onDownload : undefined;
  const downloadIdentity = v2AssetDownload ? `v2:${assetId || taskId}` : runtimeDownloadUrl;
  const isDownloadingMedia = Boolean(downloadIdentity && downloadingMediaUrl === downloadIdentity);
  const isImageMarkupActive = Boolean(imageMarkupRuntime?.active && isImageNode && runtimeMediaUrl);
  const isImageCropActive = Boolean(imageCropRuntime?.active && isImageNode && runtimeMediaUrl);
  const canReplaceMedia = Boolean(
    isAudioNode && mediaReplaceRuntime?.onReplace &&
      isReplaceableCanvasMediaNode(data) &&
      !isImageMarkupActive &&
      !isImageCropActive &&
      !isBusy
  );
  const imageShortcutSelected = Boolean(imageShortcutRuntime?.selected);
  const imageShortcutActions =
    imageShortcutSelected && isImageNode && hasMediaActions && !isImageMarkupActive && !isImageCropActive
      ? (imageShortcutRuntime?.actions || []).filter((action) => action.id !== "describe")
      : [];
  const canUseVideoFrameExtraction = Boolean(videoShortcutRuntime?.canExtractFrames && videoShortcutRuntime.onExtractFrames);
  const canUseVideoAudioSeparation = Boolean(videoShortcutRuntime?.canSeparateAudio && videoShortcutRuntime.onSeparateAudio);
  const showVideoShortcutActions = Boolean(
      videoShortcutRuntime?.selected &&
      mediaType === "video" &&
      (hasMediaActions || canUseVideoFrameExtraction) &&
      !isBusy &&
      (canUseVideoFrameExtraction || canUseVideoAudioSeparation)
  );
  const storedMediaDimensions = resolveStoredMediaDimensions(data);
  const cropRegion = resolveCanvasMediaCropRegion(data.cropRegion);
  const annotationStrokes = normalizeMarkupStrokes(data.annotationStrokes);
  const annotationRects = normalizeMarkupRects(data.annotationRects);
  const annotationTexts = normalizeMarkupTexts(data.annotationTexts);
  const annotationSourceUrl = String(data.sourceUrl || "").trim();
  const runtimeAnnotationSourceUrl = resolveCanvasMediaUrl(annotationSourceUrl);
  const shouldRenderAnnotationPreview =
    source === "annotation" &&
    !assetId &&
    Boolean(runtimeAnnotationSourceUrl) &&
    (annotationStrokes.length > 0 || annotationRects.length > 0 || annotationTexts.length > 0);
  const cropImageStyle = cropRegion
    ? ({
        width: `${100 / cropRegion.width}%`,
        height: `${100 / cropRegion.height}%`,
        transform: `translate(-${cropRegion.x * 100}%, -${cropRegion.y * 100}%)`
      } as CSSProperties)
    : undefined;
  const activeMediaDimensions =
    measuredMediaGeometry?.source === "original" || (!storedMediaDimensions.width && !storedMediaDimensions.height && measuredMediaGeometry)
      ? measuredMediaGeometry
      : storedMediaDimensions;
  const mediaFrame = resolveCanvasMediaFrame(mediaType, activeMediaDimensions);
  const viewportZoom = readPositiveMediaNumber(data.__viewportZoom) || 1;
  const framePixels = getCanvasVisualMediaFrameSize(activeMediaDimensions);
  const display = selectCanvasMediaPreview(data, { ...framePixels, zoom: viewportZoom,
    pixelRatio: typeof window === "undefined" ? 1 : window.devicePixelRatio || 1,
    allowImageThumbnail: !isPanoramaImageNode && !isImageMarkupActive && !isImageCropActive && !cropRegion && !shouldRenderAnnotationPreview,
    failedUrls: failedPreviews.source === runtimeMediaUrl ? failedPreviews.urls : [], measured: measuredPreview });
  const displayImageUrl = resolveCanvasMediaUrl(display.imageUrl);
  const posterUrl = resolveCanvasMediaUrl(display.posterUrl);
  // Retained/offscreen cards keep their frame, but must not allocate a WebGL
  // renderer or request the panorama original until visible or explicitly used.
  const attachPanorama = typeof IntersectionObserver === "undefined" || visiblePanoramaUrl === runtimeMediaUrl || selected || panoramaCaptureRequest?.sourceUrl === runtimeMediaUrl;
  useEffect(() => {
    const element = stackRef.current;
    if (!isPanoramaImageNode || !runtimeMediaUrl || !element || attachPanorama) return;
    return observeCanvasMediaVisibility(element, () => setVisiblePanoramaUrl(runtimeMediaUrl));
  }, [attachPanorama, isPanoramaImageNode, runtimeMediaUrl]);
  const isPortraitMedia = mediaFrame.isPortrait;
  const updateLoadedMediaDimensions = (width: number, height: number, source: CanvasMeasuredMediaGeometry["source"] = "original") => {
    if (!width || !height) {
      return;
    }
    if (source === "preview" && measuredMediaGeometry?.source === "original") return;
    const geometry = { identity: geometryIdentity.key, width, height, source };
    rememberCanvasMeasuredMediaGeometry(geometryIdentity, geometry);
    setLoadedMediaDimensions(current => current?.identity === geometry.identity && current.width === width && current.height === height && current.source === source
      ? current : geometry);
  };
  const handleVideoLoadedMetadata = (video: HTMLVideoElement) => {
    setFailedMediaUrl("");
    automaticRefreshUsed.current = false;
    updateLoadedMediaDimensions(
      readPositiveMediaNumber(video.videoWidth),
      readPositiveMediaNumber(video.videoHeight)
    );
  };
  const handleImageLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const image = event.currentTarget;
    setFailedMediaUrl("");
    automaticRefreshUsed.current = false;
    updateLoadedMediaDimensions(
      readPositiveMediaNumber(image.naturalWidth) * (cropRegion?.width || 1),
      readPositiveMediaNumber(image.naturalHeight) * (cropRegion?.height || 1)
    );
  };
  const handlePreviewLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const image = event.currentTarget, url = mediaType === "video" ? display.posterUrl : display.imageUrl;
    const thumbnail = typeof data.thumbnailUrl === "string" ? data.thumbnailUrl.trim() : "";
    const explicitPoster = typeof data.posterUrl === "string" ? data.posterUrl.trim() : "";
    // Only an unknown-size thumbnail consumes measured dimensions in preview
    // selection. Known variants, explicit posters and original aliases do not.
    const needsMeasurement = url === thumbnail && thumbnail !== mediaUrl &&
      [data.thumbnailWidth, data.thumbnailHeight].some(value => typeof value !== "number" || !Number.isFinite(value) || value <= 0) &&
      !(mediaType === "video" && url === explicitPoster);
    if (needsMeasurement) {
      const width = readPositiveMediaNumber(image.naturalWidth), height = readPositiveMediaNumber(image.naturalHeight);
      setMeasuredPreview(current => current.url === url && current.width === width && current.height === height ? current : { url, width, height });
    }
    if (resolveCanvasMediaUrl(url) === runtimeMediaUrl) handleImageLoad(event);
    else if (!storedMediaDimensions.width && !storedMediaDimensions.height && !measuredMediaGeometry) {
      updateLoadedMediaDimensions(readPositiveMediaNumber(image.naturalWidth), readPositiveMediaNumber(image.naturalHeight), "preview");
    }
  };
  const refreshPreview = useCallback(async () => {
    setRefreshingPreview(true);
    try {
      await mediaRefreshRuntime?.onRefresh?.(id);
    } catch {
      // Keep the failed preview visible with an explicit retry action.
    } finally {
      setRefreshingPreview(false);
    }
  }, [id, mediaRefreshRuntime]);
  const handleMediaLoadError = useCallback(() => {
    if (!runtimeMediaUrl) {
      return;
    }
    setFailedMediaUrl(runtimeMediaUrl);
    if (!automaticRefreshUsed.current) {
      automaticRefreshUsed.current = true;
      void refreshPreview();
    }
  }, [refreshPreview, runtimeMediaUrl]);
  const handlePreviewError = (event: SyntheticEvent<HTMLImageElement>) => {
    const url = event.currentTarget.getAttribute("src") || "";
    if (url && url !== runtimeMediaUrl) {
      const failed = mediaType === "video" ? display.posterUrl : display.imageUrl;
      setFailedPreviews(current => ({ source: runtimeMediaUrl,
        urls: [...new Set([...(current.source === runtimeMediaUrl ? current.urls : []), failed])].slice(-16) }));
    } else handleMediaLoadError();
  };
  const videoPreview = useCanvasVideoPreview({
    enabled: mediaType === "video" && Boolean(runtimeMediaUrl) && !isBusy && !mediaLoadFailed && !(isFailed && errorMessage),
    src: runtimePlaybackUrl || runtimeMediaUrl,
    fallbackSrc: runtimePlaybackUrl && runtimePlaybackUrl !== runtimeMediaUrl ? runtimeMediaUrl : undefined,
    poster: posterUrl,
    dragging,
    selected,
    viewportZoom,
    visibilityRef: stackRef,
    onLoadedMetadata: handleVideoLoadedMetadata,
    onError: handleMediaLoadError
  });
  const openMediaPreview = () => {
    const previewCropRegion = isImageNode && cropRegion ? cropRegion : undefined;
    previewRuntime?.onPreview?.({
      url: runtimeMediaUrl,
      downloadUrl: v2AssetDownload ? undefined : runtimeDownloadUrl || undefined,
      mediaType,
      title: mediaTitle,
      sourceNodeId: id,
      ...(previewCropRegion ? { cropRegion: previewCropRegion } : {})
    });
  };
  const openPanoramaPreview = (
    event: MouseEvent<HTMLButtonElement>,
    panoramaCaptureMode?: "current" | "cardinal"
  ) => {
    event.preventDefault();
    event.stopPropagation();
    previewRuntime?.onPreview?.({
      url: runtimeMediaUrl,
      downloadUrl: runtimeDownloadUrl || undefined,
      mediaType: "image",
      title: mediaTitle,
      viewMode: "panorama",
      sourceNodeId: id,
      ...(panoramaCaptureMode ? { panoramaCaptureMode } : {})
    });
  };
  const requestPanoramaCapture = (
    event: MouseEvent<HTMLButtonElement>,
    mode: "current" | "cardinal"
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setPanoramaCaptureRequest((current) => ({ id: (current?.id || 0) + 1, sourceUrl: runtimeMediaUrl, mode }));
  };
  const handlePanoramaCapture = (captures: CanvasPanoramaCapture[]) => {
    panoramaRuntime?.onCapture?.(id, captures);
  };
  const handleDownloadMedia = useCallback((event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if ((!runtimeDownloadUrl && !v2AssetDownload) || !downloadIdentity || isDownloadingMedia) {
      return;
    }

    setDownloadingMediaUrl(downloadIdentity);
    const download = v2AssetDownload
      ? v2AssetDownload(id)
      : downloadCanvasMediaFile({
          url: runtimeDownloadUrl,
          title: mediaTitle,
          mediaType,
          token: promptEditorRuntime?.token ?? null
        });
    void download
      .catch((error) => {
        console.error(error);
      })
      .finally(() => {
        setDownloadingMediaUrl("");
      });
  }, [downloadIdentity, id, isDownloadingMedia, mediaTitle, mediaType, promptEditorRuntime?.token, runtimeDownloadUrl, v2AssetDownload]);
  const replaceMedia = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    mediaReplaceRuntime?.onReplace?.(id, mediaType);
  };
  const handleImageShortcutClick = (
    event: MouseEvent<HTMLButtonElement>,
    actionId: CanvasImageShortcutActionId
  ) => {
    event.preventDefault();
    event.stopPropagation();
    if (actionId === "grid-split") {
      setGridSplitMenuOpen((open) => !open);
      return;
    }
    if (actionId === "crop") {
      setGridSplitMenuOpen(false);
      imageShortcutRuntime?.onCrop?.(id);
      return;
    }
    imageShortcutRuntime?.onAction?.(id, actionId);
  };
  const handleGridSplitOptionClick = (
    event: MouseEvent<HTMLButtonElement>,
    rows: number,
    cols: number
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setGridSplitMenuOpen(false);
    imageShortcutRuntime?.onGridSplit?.(id, rows, cols);
  };
  const handleVideoExtractFramesClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    videoShortcutRuntime?.onExtractFrames?.(id);
  };
  const handleVideoSeparateAudioClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    videoShortcutRuntime?.onSeparateAudio?.(id);
  };
  const handleImageMarkupSave = (
    strokes: CanvasImageMarkupStroke[],
    annotatedImageUrl?: string,
    imageDimensions?: CanvasImageMarkupImageDimensions,
    rects?: CanvasImageMarkupRect[],
    texts?: CanvasImageMarkupText[]
  ) => {
    imageMarkupRuntime?.onSave?.(id, strokes, annotatedImageUrl, imageDimensions, rects, texts);
  };
  const handleImageMarkupCancel = () => {
    imageMarkupRuntime?.onCancel?.(id);
  };
  const handleImageCropSave = (
    cropRegion: CanvasImageCropRegion,
    croppedImageUrl?: string,
    imageDimensions?: CanvasImageCropImageDimensions
  ) => {
    imageCropRuntime?.onSave?.(id, cropRegion, croppedImageUrl, imageDimensions);
  };
  const handleImageCropCancel = () => {
    imageCropRuntime?.onCancel?.(id);
  };
  const syncWaveformProgress = useCallback(() => {
    const audio = audioRef.current;
    const waveform = waveformRef.current;
    if (!audio || !waveform) {
      return;
    }

    const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    const currentTime = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    const progressPercent = duration > 0
      ? Math.min(100, Math.max(0, (currentTime / duration) * 100))
      : 0;
    waveform.style.setProperty("--canvas-audio-progress", `${progressPercent.toFixed(2)}%`);
  }, []);
  const toggleAudioPlayback = (event?: SyntheticEvent) => {
    event?.stopPropagation();
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    if (isAudioPlaying) {
      audio.pause();
      setPlayingAudioUrl("");
      return;
    }

    setPlayingAudioUrl(runtimeMediaUrl);
    try {
      const playback = audio.play();
      if (playback && typeof playback.catch === "function") {
        void playback.catch(() => setPlayingAudioUrl(""));
      }
    } catch {
      setPlayingAudioUrl("");
    }
  };
  const syncAudioTiming = () => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }

    setAudioTiming({
      url: runtimeMediaUrl,
      currentTime: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
      duration: Number.isFinite(audio.duration) ? audio.duration : undefined
    });
    syncWaveformProgress();
  };

  useEffect(() => {
    if (!isAudioPlaying) {
      return;
    }

    let frameId = 0;
    const tick = () => {
      syncWaveformProgress();
      frameId = window.requestAnimationFrame(tick);
    };
    frameId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [isAudioPlaying, syncWaveformProgress]);

  useEffect(() => {
    if (!isAudioNode || !runtimeMediaUrl || isBusy || isFailed ||
      typeof window === "undefined" || typeof fetch !== "function") {
      return;
    }

    const AudioContextCtor =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) {
      return;
    }

    let isCancelled = false;
    let audioContext: AudioContext | null = null;
    const abortController = new AbortController();
    const closeContext = () => {
      const context = audioContext;
      audioContext = null;
      if (context) void context.close().catch(() => undefined);
    };

    // Audio results reveal their waveform and duration immediately; only
    // playback waits for a user gesture. Decoding never connects an audio source.
    void (async () => {
      try {
        const response = await fetch(runtimeMediaUrl, { signal: abortController.signal });
        if (isCancelled) return;
        if (!response.ok) {
          throw new Error("Unable to load audio waveform");
        }

        const encodedAudio = await response.arrayBuffer();
        if (isCancelled) return;
        audioContext = new AudioContextCtor();
        const decodedAudio = await audioContext.decodeAudioData(encodedAudio.slice(0));
        const bars = buildCanvasAudioWaveformBars(decodedAudio);
        if (!isCancelled) {
          setDecodedAudioWaveform({ url: runtimeMediaUrl, bars,
            duration: readPositiveMediaNumber(decodedAudio.duration) || undefined });
        }
      } catch {
        // Keep the dynamic playhead even when signed media cannot be decoded in-browser.
      } finally {
        closeContext();
      }
    })();

    return () => {
      isCancelled = true;
      abortController.abort();
      closeContext();
    };
  }, [isAudioNode, runtimeMediaUrl, isBusy, isFailed]);

  const articleClassName = [
    "canvas-node",
    "canvas-node--media",
    `canvas-node--media-${mediaType}`,
    isImageNode && isMediaPending ? "canvas-node--media-busy" : "",
    isFailed ? "canvas-node--media-failed" : "",
    hasResultMedia ? "canvas-node--media-result" : "",
    isPortraitMedia ? "canvas-node--media-portrait" : "",
    selected ? "canvas-node--selected" : ""
  ].filter(Boolean).join(" ");
  const progressLabel =
    explicitProgressLabel ||
    (isUploadNode
      ? copy.status.uploading(progress)
      : status === "queued"
        ? copy.status.queued
        : copy.status.generating(progress));

  const frameWidth = mediaFrame.articleStyle["--canvas-media-width" as keyof CSSProperties];
  const frameAspectRatio = mediaFrame.mediaStyle?.aspectRatio;
  useEffect(() => {
    // Imported nodes may retain fixed outer dimensions. Image/video metadata can
    // still resize their inner frame and move the handles without firing the
    // outer ResizeObserver. Keep explicit refreshes batched at settled zooms;
    // the handle's visual control scales independently of its measured anchor.
    return scheduleCanvasNodeInternals(flowStore.getState, id, updateNodeInternals);
  }, [id, frameWidth, frameAspectRatio, viewportZoom, flowStore, updateNodeInternals]);
  const nodeStackStyle = {
    "--canvas-node-floating-ui-scale": `${1 / viewportZoom}`,
    "--canvas-node-floating-toolbar-top": `${-58 / viewportZoom}px`
  } as CSSProperties;
  const quickMenuSelected = data.__quickMenuSelected;
  const mediaToolbarSelected =
    typeof quickMenuSelected === "boolean"
      ? quickMenuSelected
      : Boolean(selected || imageShortcutRuntime?.selected || videoShortcutRuntime?.selected);
  const showMediaToolbarActions = Boolean(
    mediaToolbarSelected &&
      !isMediaPending &&
      !isImageMarkupActive &&
      !isImageCropActive &&
      (canReplaceMedia || showPreviewAction || downloadUrl || canAddSubject)
  );
  const showImageShortcutToolbar = imageShortcutActions.length > 0;
  const showPanoramaToolbar = Boolean(
    mediaToolbarSelected && isPanoramaImageNode && hasMediaActions && !isMediaPending
  );
  const showStandaloneMediaToolbar = Boolean(
    showMediaToolbarActions && !showVideoShortcutActions && !showImageShortcutToolbar && !showPanoramaToolbar
  );
  const audioSourceIdentity = getCanvasAudioSourceIdentity(data);
  const canEditAudio = Boolean(isAudioNode && runtimeMediaUrl && !isBusy && !isFailed && audioShortcutRuntime?.onSave);
  const activeAudioEditor = canEditAudio && mediaToolbarSelected && audioEditor?.identity === audioSourceIdentity &&
    audioEditor?.scopeKey === audioShortcutRuntime?.scopeKey ? audioEditor : null;
  const openAudioEditor = async (event: MouseEvent<HTMLButtonElement>, mode: CanvasAudioEditMode) => {
    event.preventDefault();
    event.stopPropagation();
    audioRef.current?.pause();
    setPlayingAudioUrl("");
    const request = { mode, identity: audioSourceIdentity, scopeKey: audioShortcutRuntime?.scopeKey };
    setAudioEditor(request);
    try {
      const url = audioShortcutRuntime?.resolveSource ? await audioShortcutRuntime.resolveSource(id) : runtimeMediaUrl;
      setAudioEditor(current => current === request ? { ...request, url } : current);
    } catch (error) {
      setAudioEditor(current => current === request ? { ...request,
        error: error instanceof Error ? error.message : "读取音频失败，请重试。" } : current);
    }
  };
  useEffect(() => {
    setAudioEditor(current => !mediaToolbarSelected || !canEditAudio || current?.identity !== audioSourceIdentity ||
      current?.scopeKey !== audioShortcutRuntime?.scopeKey ? null : current);
  }, [mediaToolbarSelected, canEditAudio, audioSourceIdentity, audioShortcutRuntime?.scopeKey]);
  const addSubjectToolbarButton = canAddSubject ? (
    <span className="canvas-node__image-shortcut-wrap">
      <button type="button" className="canvas-node__image-shortcut canvas-node__image-shortcut--media-action nodrag nopan"
        aria-label={addSubjectLabel} data-canvas-tooltip={addSubjectLabel}
        onClick={(event) => { event.preventDefault(); event.stopPropagation(); setSubjectDialogAssetId(assetId); }}>
        <Library size={18} aria-hidden="true" />
        <span>{addSubjectLabel}</span>
      </button>
    </span>
  ) : null;
  const mediaToolbarButtons = showMediaToolbarActions ? (
    <>
      {canReplaceMedia ? (
        <span className="canvas-node__image-shortcut-wrap">
          <button
            type="button"
            className="canvas-node__image-shortcut canvas-node__image-shortcut--media-action nodrag nopan"
            aria-label={copy.replaceAria(mediaTitle)}
            data-canvas-tooltip={copy.replaceTooltip}
            onClick={replaceMedia}
          >
            <Upload size={18} aria-hidden="true" />
            <span>{copy.replace}</span>
          </button>
        </span>
      ) : null}
      {showPreviewAction ? (
        <span className="canvas-node__image-shortcut-wrap">
          <button
            type="button"
            className="canvas-node__image-shortcut canvas-node__image-shortcut--media-action nodrag nopan"
            aria-label={copy.previewAria}
            data-canvas-tooltip={copy.previewTooltip}
            onClick={openMediaPreview}
          >
            <ExternalLink size={18} aria-hidden="true" />
            <span>{copy.preview}</span>
          </button>
        </span>
      ) : null}
      {downloadUrl ? (
        <span className="canvas-node__image-shortcut-wrap">
          <button
            type="button"
            className="canvas-node__image-shortcut canvas-node__image-shortcut--media-action nodrag nopan"
            disabled={isDownloadingMedia}
            aria-label={copy.downloadAria}
            data-download-url={runtimeDownloadUrl}
            data-canvas-tooltip={copy.downloadTooltip}
            onClick={handleDownloadMedia}
          >
            <Download size={18} aria-hidden="true" />
            <span>{copy.download}</span>
          </button>
        </span>
      ) : null}
      {addSubjectToolbarButton}
    </>
  ) : null;

  return (
    <div ref={stackRef} className="canvas-node-stack" style={nodeStackStyle}>
      {showPanoramaToolbar ? (
        <div
          role="toolbar"
          aria-label={copy.panorama.tools}
          className="canvas-node__image-shortcuts nodrag nopan"
          onPointerDown={(event) => event.stopPropagation()}
        >
          <span className="canvas-node__image-shortcut-wrap">
            <button type="button" className="canvas-node__image-shortcut" aria-label={copy.panorama.preview} onClick={(event) => openPanoramaPreview(event)}>
              <Orbit size={18} aria-hidden="true" />
              <span>{copy.preview}</span>
            </button>
          </span>
          <span className="canvas-node__image-shortcut-wrap">
            <button type="button" className="canvas-node__image-shortcut" aria-label={copy.panorama.captureCurrent} onClick={(event) => requestPanoramaCapture(event, "current")}>
              <Camera size={18} aria-hidden="true" />
              <span>{copy.panorama.captureCurrent}</span>
            </button>
          </span>
          <span className="canvas-node__image-shortcut-wrap">
            <button type="button" className="canvas-node__image-shortcut" aria-label={copy.panorama.captureCardinal} onClick={(event) => requestPanoramaCapture(event, "cardinal")}>
              <Grid2X2 size={18} aria-hidden="true" />
              <span>{copy.panorama.captureCardinal}</span>
            </button>
          </span>
          {downloadUrl ? (
            <span className="canvas-node__image-shortcut-wrap">
              <button type="button" className="canvas-node__image-shortcut" disabled={isDownloadingMedia} aria-label={copy.downloadAria} onClick={handleDownloadMedia}>
                <Download size={18} aria-hidden="true" />
                <span>{copy.download}</span>
              </button>
            </span>
          ) : null}
          {addSubjectToolbarButton}
        </div>
      ) : null}
      {showVideoShortcutActions ? (
        <div
          role="toolbar"
          aria-label={copy.videoTools.actions}
          className="canvas-node__image-shortcuts nodrag nopan"
          onPointerDown={(event) => event.stopPropagation()}
        >
          {canUseVideoFrameExtraction ? (
            <span className="canvas-node__image-shortcut-wrap">
              <button
                type="button"
                className="canvas-node__image-shortcut"
                aria-label={copy.videoTools.extractFrames}
                data-canvas-tooltip={copy.videoTools.extractFramesTitle}
                disabled={videoShortcutRuntime?.submittingAction === "extract-frames"}
                onClick={handleVideoExtractFramesClick}
              >
                <Image size={18} aria-hidden="true" />
                <span>{videoShortcutRuntime?.submittingAction === "extract-frames" ? copy.videoTools.extractingFrames : copy.videoTools.extractFrames}</span>
              </button>
            </span>
          ) : null}
          {canUseVideoAudioSeparation ? (
            <span className="canvas-node__image-shortcut-wrap">
              <button
                type="button"
                className="canvas-node__image-shortcut"
                aria-label={copy.videoTools.separateAudio}
                data-canvas-tooltip={copy.videoTools.separateAudio}
                disabled={videoShortcutRuntime?.submittingAction === "separate-audio"}
                onClick={handleVideoSeparateAudioClick}
              >
                <Music size={18} aria-hidden="true" />
                <span>{videoShortcutRuntime?.submittingAction === "separate-audio" ? copy.videoTools.separatingAudio : copy.videoTools.separateAudio}</span>
              </button>
            </span>
          ) : null}
          {mediaToolbarButtons}
        </div>
      ) : null}
      {showImageShortcutToolbar ? (
        <div
          role="toolbar"
          aria-label={copy.imageTools.actions}
          className="canvas-node__image-shortcuts nodrag nopan"
          onPointerDown={(event) => event.stopPropagation()}
        >
          {imageShortcutActions.map((action) => {
            const ActionIcon = imageShortcutIcon[action.id];

            return (
              <span key={action.id} className="canvas-node__image-shortcut-wrap">
                <button
                  type="button"
                  className="canvas-node__image-shortcut"
                  aria-label={copy.imageTools.shortcuts[action.id].title}
                  data-canvas-tooltip={copy.imageTools.shortcuts[action.id].title}
                  onClick={(event) => handleImageShortcutClick(event, action.id)}
                >
                  <ActionIcon size={18} aria-hidden="true" />
                  <span>{copy.imageTools.shortcuts[action.id].label}</span>
                  {action.id === "grid-split" ? <ChevronDown size={15} aria-hidden="true" /> : null}
                </button>
                {action.id === "grid-split" && gridSplitMenuOpen ? (
                  <div
                    role="menu"
                    aria-label={copy.imageTools.gridSplit}
                    className="canvas-node__image-shortcut-menu"
                  >
                    {canvasImageGridSplitOptions.map((option) => (
                      <button
                        key={`${option.rows}x${option.cols}`}
                        type="button"
                        role="menuitem"
                        className="canvas-node__image-shortcut-menu-item"
                        onClick={(event) => handleGridSplitOptionClick(event, option.rows, option.cols)}
                      >
                        {copy.imageTools.gridOption(option.rows * option.cols, `${option.rows}x${option.cols}`)}
                      </button>
                    ))}
                  </div>
                ) : null}
              </span>
            );
          })}
          {mediaToolbarButtons}
        </div>
      ) : null}
      {showStandaloneMediaToolbar ? (
        <div
          role="toolbar"
          aria-label={copy.actions}
          className="canvas-node__image-shortcuts nodrag nopan"
          onPointerDown={(event) => event.stopPropagation()}
        >
          {canEditAudio ? ([{ mode: "trim", label: "截取", icon: Scissors }, { mode: "speed", label: "变速", icon: Gauge }] as const).map(({ mode, label, icon: ToolIcon }) => (
            <span className="canvas-node__image-shortcut-wrap" key={mode}>
              <button type="button" className="canvas-node__image-shortcut nodrag nopan"
                aria-label={label} aria-pressed={activeAudioEditor?.mode === mode}
                data-canvas-tooltip={label} onClick={(event) => openAudioEditor(event, mode)}>
                <ToolIcon size={18} aria-hidden="true" /><span>{label}</span>
              </button>
            </span>
          )) : null}
          {mediaToolbarButtons}
        </div>
      ) : null}
      {activeAudioEditor ? (
        <NodeToolbar nodeId={id} isVisible position={Position.Bottom} align="center" offset={16}>
          <CanvasAudioEditorPopover>
          <Suspense fallback={<div role="status">正在打开音频编辑器…</div>}>
            {activeAudioEditor.error ? <div className="canvas-audio-editor" role="alert">{activeAudioEditor.error}
              <button type="button" onClick={() => setAudioEditor(null)}>关闭</button></div>
              : !activeAudioEditor.url ? <div role="status">正在读取音频…</div> :
            <CanvasAudioEditor key={`${audioSourceIdentity}:${activeAudioEditor.mode}`} audioUrl={resolveCanvasMediaUrl(activeAudioEditor.url)}
              title={mediaTitle} mode={activeAudioEditor.mode} onCancel={() => setAudioEditor(null)}
              onSave={async (file, details) => {
                await audioShortcutRuntime!.onSave(id, file, details, activeAudioEditor.mode, {
                  identity: activeAudioEditor.identity, scopeKey: activeAudioEditor.scopeKey
                });
                setAudioEditor(null);
              }} />}
          </Suspense>
          </CanvasAudioEditorPopover>
        </NodeToolbar>
      ) : null}
      <CanvasNodeHandle
        type="target"
        position={Position.Left}
        id="target"
        className={[
          "canvas-node__handle",
          "canvas-node__handle--target",
          isReferenceOnlyNode ? "canvas-node__handle--lineage-target" : ""
        ].filter(Boolean).join(" ")}
        aria-label={isReferenceOnlyNode ? undefined : `Connect into ${mediaType} node`}
        aria-hidden={isReferenceOnlyNode ? "true" : undefined}
        isConnectable={isReferenceOnlyNode ? false : undefined}
      />
      <article
        className={articleClassName}
        data-media-id={mediaId || undefined}
        style={mediaFrame.articleStyle}
      >
        <div className="canvas-node__topline canvas-node__topline--media">
          <span className="canvas-node__media-title">
            <Icon size={14} aria-hidden="true" />
            <CanvasNodeTitle nodeId={id} data={data} displayTitle={mediaTitle} />
          </span>
        </div>
        <div
          className={[
            "canvas-node__media",
            isImageMarkupActive ? "canvas-node__media--markup" : "",
            isImageCropActive ? "canvas-node__media--crop" : ""
          ].filter(Boolean).join(" ")}
          style={mediaFrame.mediaStyle}
          onMouseEnter={mediaType === "video" ? videoPreview.onMouseEnter : undefined}
          onMouseLeave={mediaType === "video" ? videoPreview.onMouseLeave : undefined}
          onPointerDown={mediaType === "video" ? videoPreview.onPointerDown : undefined}
          onPointerCancel={mediaType === "video" ? videoPreview.onPointerCancel : undefined}
        >
          {isImageMarkupActive ? (
            <Suspense fallback={<CanvasImageEditorLoading />}>
              <CanvasImageMarkupEditor
                imageUrl={runtimeMediaUrl}
                token={promptEditorRuntime?.token}
                title={mediaTitle}
                onSave={handleImageMarkupSave}
                onCancel={handleImageMarkupCancel}
                onImageLoad={handleImageLoad}
              />
            </Suspense>
          ) : isImageCropActive ? (
            <Suspense fallback={<CanvasImageEditorLoading />}>
              <CanvasImageCropEditor
                imageUrl={runtimeMediaUrl}
                token={promptEditorRuntime?.token}
                title={mediaTitle}
                onSave={handleImageCropSave}
                onCancel={handleImageCropCancel}
                onImageLoad={handleImageLoad}
              />
            </Suspense>
          ) : (
            <>
              {isBusy ? (
            <div className="canvas-node__media-progress" role="status" aria-label={progressLabel}>
              <span>{progressLabel}</span>
              {typeof progress === "number" ? (
                <span className="canvas-node__media-progress-track" aria-hidden="true">
                  <span style={{ width: `${progress}%` }} />
                </span>
              ) : explicitProgressLabel || isUploadNode ? (
                <span
                  className="canvas-node__media-progress-track canvas-node__media-progress-track--indeterminate"
                  aria-hidden="true"
                >
                  <span />
                </span>
              ) : null}
            </div>
          ) : (isFailed && errorMessage) || uploadUnconfirmed ? (
            <div className="canvas-node__media-error" role="alert">
              <Icon size={22} aria-hidden="true" />
              <span>{isFailed ? errorMessage : copy.status.uploadUnconfirmed}</span>
            </div>
              ) : mediaLoadFailed || (isUploadNode && assetId && !runtimeMediaUrl) ? (
            <div className="canvas-node__media-error" role="status">
              <Icon size={22} aria-hidden="true" />
              <span>{refreshingPreview ? copy.status.stalePreview : copy.status.previewUnavailable}</span>
              {mediaRefreshRuntime?.onRefresh ? <button type="button" className="nodrag nopan" disabled={refreshingPreview}
                onClick={(event) => {
                  event.stopPropagation();
                  void refreshPreview().then(() => setFailedMediaUrl(""));
                }}>{copy.status.retryPreview}</button> : null}
            </div>
              ) : mediaType === "image" && runtimeMediaUrl ? (
            isPanoramaImageNode ? (
              attachPanorama ? <Suspense fallback={<CanvasImageEditorLoading />}>
                <CanvasPanoramaViewer
                  url={runtimeMediaUrl}
                  title={mediaTitle}
                  variant="node"
                  captureRequest={panoramaCaptureRequest?.sourceUrl === runtimeMediaUrl ? panoramaCaptureRequest : null}
                  onCapture={handlePanoramaCapture}
                />
              </Suspense> : <div className="canvas-panorama canvas-panorama--node" aria-hidden="true" />
            ) : shouldRenderAnnotationPreview ? (
              <CanvasImageAnnotationPreview
                sourceUrl={runtimeAnnotationSourceUrl}
                strokes={annotationStrokes}
                rects={annotationRects}
                texts={annotationTexts}
                onImageLoad={handleImageLoad}
                onImageError={handleMediaLoadError}
              />
            ) : cropRegion ? (
              <div className="canvas-node__media-crop">
                <img
                  src={runtimeMediaUrl}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  style={cropImageStyle}
                  onLoad={handleImageLoad}
                  onError={handleMediaLoadError}
                />
              </div>
            ) : (
              <>
                <img src={displayImageUrl} alt="" loading="lazy" decoding="async" draggable={false} onLoad={handlePreviewLoad} onError={handlePreviewError} />
                {isPanoramaCapturePreviewLoading ? (
                  <div
                    className="canvas-node__media-progress canvas-node__media-progress--overlay"
                    role="status"
                    aria-label={copy.status.loadingPreview}
                  >
                    <span>{copy.status.loadingPreview}</span>
                    <span
                      className="canvas-node__media-progress-track canvas-node__media-progress-track--indeterminate"
                      aria-hidden="true"
                    >
                      <span />
                    </span>
                  </div>
                ) : null}
              </>
            )
          ) : mediaType === "video" && runtimeMediaUrl ? (
            <>
              {posterUrl ? <img src={posterUrl} alt="" loading="lazy" decoding="async" draggable={false}
                onLoad={handlePreviewLoad} onError={handlePreviewError} /> :
                <div className="canvas-node__video-placeholder" aria-hidden="true"><Play size={32} /></div>}
              <div ref={videoPreview.hostRef} className="canvas-node__video-host" />
              {videoPreview.video ? <CanvasVideoControls video={videoPreview.video}
                onTogglePlayback={videoPreview.onTogglePlayback} onSeek={videoPreview.onSeek}
                onVolumeChange={videoPreview.onVolumeChange} onToggleMute={videoPreview.onToggleMute} /> : null}
            </>
          ) : mediaType === "audio" && mediaUrl ? (
            <>
              <div className="canvas-node__audio-result" aria-label="Audio result">
                <span
                  ref={waveformRef}
                  className="canvas-node__audio-waveform"
                  style={audioWaveformStyle}
                  data-waveform-source={decodedAudioWaveform.url === runtimeMediaUrl ? "decoded" : "fallback"}
                  aria-hidden="true"
                >
                  {audioWaveformBars.map((height, index) => (
                    <span
                      key={`${height}-${index}`}
                      className="canvas-node__audio-waveform-bar"
                      style={{ height: `${height}%` }}
                    />
                  ))}
                  <span className="canvas-node__audio-playhead" />
                </span>
                <span className="canvas-node__audio-result-footer">
                  <span className="canvas-node__audio-result-label">
                    <Icon size={14} aria-hidden="true" />
                    <span>Audio</span>
                  </span>
                  <span className="canvas-node__audio-time" role={audioDuration ? undefined : "status"}>
                    {audioDuration ? `${audioCurrentLabel} / ${audioDurationLabel}` : copy.status.loadingAudio}
                  </span>
                  <button
                    type="button"
                    className={[
                      "canvas-node__audio-play",
                      "canvas-node__audio-play-button",
                      "nodrag",
                      "nopan",
                      isAudioPlaying ? "canvas-node__audio-play--active" : ""
                    ].filter(Boolean).join(" ")}
                    aria-label={isAudioPlaying ? "Pause audio result" : "Play audio result"}
                    aria-pressed={isAudioPlaying}
                    data-canvas-tooltip={isAudioPlaying ? "Pause audio result" : "Play audio result"}
                    onClick={toggleAudioPlayback}
                  >
                    {isAudioPlaying ? (
                      <Pause size={14} fill="currentColor" />
                    ) : (
                      <Play size={14} fill="currentColor" />
                    )}
                  </button>
                </span>
              </div>
              <audio
                ref={audioRef}
                className="canvas-node__audio-element"
                src={runtimeMediaUrl}
                preload="metadata"
                onError={handleMediaLoadError}
                onLoadedMetadata={() => { automaticRefreshUsed.current = false; syncAudioTiming(); }}
                onDurationChange={syncAudioTiming}
                onTimeUpdate={syncAudioTiming}
                onPlay={() => {
                  setPlayingAudioUrl(runtimeMediaUrl);
                  syncAudioTiming();
                }}
                onPause={() => {
                  setPlayingAudioUrl("");
                  syncAudioTiming();
                }}
                onEnded={() => {
                  setPlayingAudioUrl("");
                  syncAudioTiming();
                }}
              />
            </>
          ) : (
            <Icon size={26} />
          )}
            </>
          )}
        </div>
        {!isImageNode ? (
          <>
            {errorMessage ? <p className="canvas-node__prompt canvas-node__prompt--error">{errorMessage}</p> : null}
            {promptPreview ? <p className="canvas-node__prompt canvas-node__prompt--media-preview">{promptPreview}</p> : null}
          </>
        ) : null}
      </article>
      <CanvasNodeHandle
        type="source"
        position={Position.Right}
        id="source"
        className="canvas-node__handle canvas-node__handle--source"
        aria-label={`Connect from ${mediaType} node`}
      />
      {isReferenceOnlyNode ? null : <CanvasNodePromptAnchor nodeId={id} data={data} selected={selected} />}
      {canAddSubject && subjectDialogAssetId === assetId ? (
        <Suspense fallback={null}>
          <AddSubjectDialog asset={{ assetId, name: previewTitle, mediaKind: mediaType, previewUrl: runtimeMediaUrl || undefined }}

            onClose={() => setSubjectDialogAssetId("")} />
        </Suspense>
      ) : null}
    </div>
  );
}, (previous, next) => previous.id === next.id && previous.data === next.data && previous.selected === next.selected);
