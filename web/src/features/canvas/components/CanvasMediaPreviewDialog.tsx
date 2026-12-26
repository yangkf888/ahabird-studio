import { linkReference } from "../../../studio/ObjectStorage";
import { Link2, Download, Loader2, X } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { MediaPreviewContent } from "../../../components/ui/media-preview-content";
import { resolveMediaUrlFallback } from "../../../lib/media-url-fallbacks";
import { downloadCanvasMediaFile } from "../canvasDownloads";
import type { CanvasImageCropRegion } from "../canvasImageCrop";
import type { CanvasMediaPreviewRequest } from "./CanvasStage";
import type { CanvasPanoramaCapture } from "./CanvasPanoramaViewer";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";

const CanvasPanoramaViewer = lazy(() =>
  import("./CanvasPanoramaViewer").then((module) => ({ default: module.CanvasPanoramaViewer }))
);

export interface CanvasMediaPreviewDialogProps {
  preview: CanvasMediaPreviewRequest;
  onClose: () => void;
  token?: string | null;
  onDownload?: () => Promise<void>;
  onPanoramaCapture?: (sourceNodeId: string, captures: CanvasPanoramaCapture[]) => void;
}

function readCropNumber(value: unknown) {
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : 0;
}

function resolvePreviewCropRegion(value: unknown): Pick<CanvasImageCropRegion, "x" | "y" | "width" | "height"> | null {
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

function CanvasImageCropPreview({
  url,
  title,
  cropRegion
}: {
  url: string;
  title: string;
  cropRegion: Pick<CanvasImageCropRegion, "x" | "y" | "width" | "height">;
}) {
  const [failedResourceKey, setFailedResourceKey] = useState<string | null>(null);
  const [fallbackUrlKey, setFallbackUrlKey] = useState("");
  const [sourceDimensions, setSourceDimensions] = useState({ width: 0, height: 0 });
  const urlFallback = resolveMediaUrlFallback(String(url || "").trim(), {
    primaryBaseUrl: "",
    fallbackBaseUrl: ""
  });
  const urlKey = `image:${urlFallback.primaryUrl}:${urlFallback.fallbackUrl}`;
  const useFallbackUrl = fallbackUrlKey === urlKey;
  const resolvedUrl = useFallbackUrl && urlFallback.fallbackUrl ? urlFallback.fallbackUrl : urlFallback.primaryUrl;
  const resourceKey = `image:${resolvedUrl}`;
  const loadFailed = failedResourceKey === resourceKey;
  const cropAspectWidth = (sourceDimensions.width || 1) * cropRegion.width;
  const cropAspectHeight = (sourceDimensions.height || 1) * cropRegion.height;
  const cropFrameStyle = {
    "--canvas-media-preview-crop-ratio": `${cropAspectWidth / cropAspectHeight}`,
    aspectRatio: `${cropAspectWidth} / ${cropAspectHeight}`
  } as CSSProperties;
  const cropImageStyle = {
    width: `${100 / cropRegion.width}%`,
    height: `${100 / cropRegion.height}%`,
    transform: `translate(-${cropRegion.x * 100}%, -${cropRegion.y * 100}%)`
  } as CSSProperties;
  const handleLoadError = () => {
    if (!useFallbackUrl && urlFallback.fallbackUrl) {
      setFallbackUrlKey(urlKey);
      return;
    }
    setFailedResourceKey(resourceKey);
  };
  const handleImageLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const image = event.currentTarget;
    setFailedResourceKey(null);
    setSourceDimensions({
      width: Number(image.naturalWidth || image.width || 0),
      height: Number(image.naturalHeight || image.height || 0)
    });
  };

  if (!resolvedUrl || loadFailed) {
    return <MediaPreviewContent kind="image" url="" title={title} />;
  }

  return (
    <div className="canvas-media-preview__crop" style={cropFrameStyle}>
      <img
        key={resourceKey}
        src={resolvedUrl}
        alt={title}
        draggable={false}
        className="canvas-media-preview__crop-image"
        style={cropImageStyle}
        onLoad={handleImageLoad}
        onError={handleLoadError}
      />
    </div>
  );
}

export function CanvasMediaPreviewDialog({ preview, onClose, token, onDownload, onPanoramaCapture }: CanvasMediaPreviewDialogProps) {
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const copy = catalog.mediaEditors.preview;
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const panel = useRef<HTMLDivElement>(null), close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLButtonElement>(".studio-canvas-preview-close")?.focus();
    const keydown = (event: KeyboardEvent) => {
      const root = panel.current;
      if (document.querySelector("dialog[open]")) return;
      if (!root || (!root.contains(document.activeElement) && document.activeElement !== document.body) || document.fullscreenElement) return;
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close.current(); return; }
      if (event.key !== "Tab") return;
      const controls = Array.from(root.querySelectorAll<HTMLElement>('button:not([disabled]), video[controls], audio[controls], [tabindex="0"]'));
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", keydown);
    return () => { document.removeEventListener("keydown", keydown); if (previous?.isConnected) previous.focus(); };
  }, []);
  const localAssetId = [preview.url, preview.downloadUrl]
    .map(url => url?.match(/^\/api\/media\/([a-f0-9-]{36})(?:[?#]|$)/i)?.[1])
    .find(Boolean);
  const cropRegion = preview.mediaType === "image" ? resolvePreviewCropRegion(preview.cropRegion) : null;
  const handleDownload = useCallback((event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if ((!preview.downloadUrl && !onDownload) || downloading) {
      return;
    }

    setDownloading(true);
    setDownloadError("");
    const download = Promise.resolve().then(() => onDownload
      ? onDownload()
      : downloadCanvasMediaFile({
          url: preview.downloadUrl as string,
          title: preview.title,
          mediaType: preview.mediaType,
          token
        }));
    void download
      .catch((error) => {
        setDownloadError(error instanceof Error ? error.message : catalog.workspace.batchDownloadNotices.failed);
      })
      .finally(() => {
        setDownloading(false);
      });
  }, [catalog.workspace.batchDownloadNotices.failed, downloading, onDownload, preview.downloadUrl, preview.mediaType, preview.title, token]);

  return createPortal(
    <div
      className="canvas-media-preview studio-canvas-media-preview"
      role="dialog"
      aria-label={copy.dialogAria}
      aria-modal="true"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div ref={panel} className={`canvas-media-preview__panel${preview.viewMode === "panorama" ? " canvas-media-preview__panel--panorama" : ""}`}>
        <div className="canvas-media-preview__toolbar">
          <span className="canvas-media-preview__title">{preview.title || copy.defaultTitle}</span>
          <span className="canvas-media-preview__actions">
            {localAssetId && !cropRegion && (
              <button
                type="button"
                className="canvas-media-preview__button"
                aria-label="生成外链"
                data-canvas-tooltip="生成外链"
                onClick={() => linkReference(localAssetId, preview.title || "参考素材")}
              >
                <Link2 size={16} aria-hidden="true" />
              </button>
            )}
            {preview.downloadUrl || onDownload ? (
              <button
                type="button"
                className="canvas-media-preview__button"
                disabled={downloading}
                aria-busy={downloading}
                aria-label={copy.download}
                data-download-url={preview.downloadUrl || undefined}
                data-canvas-tooltip={copy.download}
                onClick={handleDownload}
              >
                {downloading ? <Loader2 size={16} className="agent-chat-spin" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
              </button>
            ) : null}
            <button
              type="button"
              className="canvas-media-preview__button studio-canvas-preview-close"
              aria-label={copy.close}
              data-canvas-tooltip={copy.close}
              onClick={onClose}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </span>
        </div>
        {downloadError ? <p role="alert" className="studio-canvas-preview-error">{downloadError}</p> : null}
        <div className="canvas-media-preview__body">
          {preview.viewMode === "panorama" && preview.mediaType === "image" ? (
            <Suspense fallback={<div className="canvas-panorama__status">{copy.openingPanorama}</div>}>
              <CanvasPanoramaViewer
                url={preview.url}
                title={preview.title || copy.panoramaTitle}
                captureIntent={preview.panoramaCaptureMode}
                onCapture={preview.sourceNodeId && onPanoramaCapture
                  ? (captures) => onPanoramaCapture(preview.sourceNodeId as string, captures)
                  : undefined}
              />
            </Suspense>
          ) : cropRegion ? (
            <CanvasImageCropPreview
              url={preview.url}
              title={preview.title || copy.defaultTitle}
              cropRegion={cropRegion}
            />
          ) : (
            <MediaPreviewContent
              kind={preview.mediaType}
              url={preview.url}
              title={preview.title || copy.defaultTitle}
            />
          )}
        </div>
      </div>
    </div>, document.body
  );
}
