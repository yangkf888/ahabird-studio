import { useState, type SyntheticEvent } from "react";
import { cn } from "../../lib/cn";
import { resolveMediaUrlFallback } from "../../lib/media-url-fallbacks";

type MediaPreviewKind = "image" | "video" | "audio";
type MediaPreviewShape = "tall" | "square" | "wide";

type MediaPreviewContentProps = {
  kind: MediaPreviewKind;
  url: string;
  title: string;
  surfaceClassName?: string;
  onMediaShapeChange?: (shape: MediaPreviewShape) => void;
  videoPlaybackMode?: "auto" | "on-demand";
  posterUrl?: string | null;
};

const PREVIEW_MISSING_MESSAGE = "文件不存在或已被删除";

function resolveMediaPreviewShape(width: number, height: number): MediaPreviewShape | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  if (width > height * 1.08) {
    return "wide";
  }
  if (height > width * 1.08) {
    return "tall";
  }
  return "square";
}

export function MediaPreviewContent({
  kind,
  url,
  title,
  surfaceClassName,
  onMediaShapeChange,
  videoPlaybackMode = "auto",
  posterUrl
}: MediaPreviewContentProps) {
  const [failedResourceKey, setFailedResourceKey] = useState<string | null>(null);
  const urlFallback = resolveMediaUrlFallback(String(url || "").trim(), {
    primaryBaseUrl: "",
    fallbackBaseUrl: ""
  });
  const [fallbackUrlKey, setFallbackUrlKey] = useState("");
  const [mediaShapeState, setMediaShapeState] = useState<{
    key: string;
    shape: MediaPreviewShape;
  } | null>(null);
  const urlKey = `${kind}:${urlFallback.primaryUrl}:${urlFallback.fallbackUrl}`;
  const useFallbackUrl = fallbackUrlKey === urlKey;
  const resolvedUrl = useFallbackUrl && urlFallback.fallbackUrl ? urlFallback.fallbackUrl : urlFallback.primaryUrl;
  const resourceKey = `${kind}:${resolvedUrl}`;
  const loadFailed = failedResourceKey === resourceKey;
  const mediaShape = mediaShapeState?.key === resourceKey ? mediaShapeState.shape : "";

  const handleLoadError = () => {
    if (!useFallbackUrl && urlFallback.fallbackUrl) {
      setFallbackUrlKey(urlKey);
      return;
    }
    setFailedResourceKey(resourceKey);
  };

  const reportMediaShape = (shape: MediaPreviewShape | null) => {
    if (!shape) {
      return;
    }
    setMediaShapeState({ key: resourceKey, shape });
    onMediaShapeChange?.(shape);
  };

  const handleVideoMetadata = (event: SyntheticEvent<HTMLVideoElement>) => {
    reportMediaShape(resolveMediaPreviewShape(event.currentTarget.videoWidth, event.currentTarget.videoHeight));
  };

  const handleImageLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    reportMediaShape(resolveMediaPreviewShape(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight));
  };

  if (!resolvedUrl || loadFailed) {
    return (
      <div
        className={cn(
          "flex min-h-[220px] w-full max-w-full items-center justify-center rounded-lg border border-white/15 bg-black/45 px-6 py-12 text-center text-sm text-white/80 sm:min-h-[260px]",
          surfaceClassName
        )}
      >
        {PREVIEW_MISSING_MESSAGE}
      </div>
    );
  }

  if (kind === "video") {
    return (
      <video
        key={resourceKey}
        src={resolvedUrl}
        poster={posterUrl || undefined}
        controls
        autoPlay={videoPlaybackMode === "auto"}
        playsInline
        preload={videoPlaybackMode === "on-demand" ? "none" : "auto"}
        controlsList={videoPlaybackMode === "on-demand" ? "nodownload noremoteplayback" : undefined}
        disablePictureInPicture={videoPlaybackMode === "on-demand"}
        disableRemotePlayback={videoPlaybackMode === "on-demand"}
        onContextMenu={videoPlaybackMode === "on-demand" ? (event) => event.preventDefault() : undefined}
        onLoadedMetadata={handleVideoMetadata}
        onError={handleLoadError}
        data-media-shape={mediaShape || undefined}
        className={cn("h-full w-full max-h-full max-w-full rounded-lg object-contain", surfaceClassName)}
      />
    );
  }

  if (kind === "audio") {
    return (
      <div
        className={cn(
          "media-preview-audio-stage flex min-h-[220px] w-full max-w-full flex-col items-center justify-center gap-6 px-5 py-12 text-center sm:min-h-[260px]",
          surfaceClassName
        )}
      >
        <div className="text-xl font-medium text-white">{title}</div>
        <audio
          key={resourceKey}
          src={resolvedUrl}
          controls
          autoPlay
          onError={handleLoadError}
          className="h-12 w-full min-w-[280px] max-w-[560px] [color-scheme:dark] sm:min-w-[360px]"
        />
      </div>
    );
  }

  return (
    <img
      key={resourceKey}
      src={resolvedUrl}
      alt={title}
      onLoad={handleImageLoad}
      onError={handleLoadError}
      data-media-shape={mediaShape || undefined}
      className={cn("h-full w-full max-h-full max-w-full rounded-lg object-contain", surfaceClassName)}
    />
  );
}
