import { useEffect, useMemo, useState, type ReactNode, type SyntheticEvent } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "../../lib/cn";
import { resolveMediaUrlFallback } from "../../lib/media-url-fallbacks";
import { resolveRuntimeUrl } from "../../lib/runtime";
import { resolveVideoPosterUrl } from "../../lib/video-thumbnails";
import { useMediaVisibility } from "../../features/media/useMediaVisibility";

type MediaSurfaceKind = "image" | "video" | "audio";
type MediaDimensions = {
  width: number;
  height: number;
};

type MediaSurfaceProps = {
  kind: MediaSurfaceKind;
  url?: string | null;
  posterUrl?: string | null;
  alt?: string;
  className?: string;
  mediaClassName?: string;
  emptyLabel?: string;
  loading?: boolean;
  audioLabel?: string;
  videoIcon?: ReactNode;
  deferVideoLoad?: boolean;
  onMediaDimensionsChange?: (dimensions: MediaDimensions) => void;
};

function resolveMediaSurfaceUrl(value: string): string {
  const raw = String(value || "").trim();
  if (!raw) {
    return "";
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^(?:https?:|blob:|data:)/i.test(raw)) {
    return "";
  }
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? resolveRuntimeUrl(raw) : raw;
}

export function MediaSurface({
  kind,
  url,
  posterUrl,
  alt = "preview",
  className,
  mediaClassName,
  emptyLabel = "暂无预览",
  loading = false,
  audioLabel = "AUDIO",
  videoIcon,
  deferVideoLoad = false,
  onMediaDimensionsChange
}: MediaSurfaceProps) {
  const primaryBaseUrl = "";
  const fallbackBaseUrl = "";
  const normalizedUrl = resolveMediaSurfaceUrl(String(url || "").trim());
  const normalizedPosterUrl = resolveMediaSurfaceUrl(String(posterUrl || "").trim());
  const mediaFallbackOptions = useMemo(
    () => ({
      primaryBaseUrl,
      fallbackBaseUrl
    }),
    [fallbackBaseUrl, primaryBaseUrl]
  );
  const urlFallback = useMemo(
    () => resolveMediaUrlFallback(normalizedUrl, mediaFallbackOptions),
    [mediaFallbackOptions, normalizedUrl]
  );
  const posterSourceUrl = useMemo(
    () =>
      kind === "video"
        ? resolveVideoPosterUrl(urlFallback.primaryUrl, normalizedPosterUrl)
        : normalizedPosterUrl,
    [kind, normalizedPosterUrl, urlFallback.primaryUrl]
  );
  const posterFallback = useMemo(
    () => resolveMediaUrlFallback(posterSourceUrl, mediaFallbackOptions),
    [mediaFallbackOptions, posterSourceUrl]
  );
  const [fallbackUrlKey, setFallbackUrlKey] = useState("");
  const [fallbackPosterKey, setFallbackPosterKey] = useState("");
  const [failedUrlKey, setFailedUrlKey] = useState("");
  const [failedPosterKey, setFailedPosterKey] = useState("");
  const [loadedVideoKey, setLoadedVideoKey] = useState("");
  const urlKey = `${kind}:${urlFallback.primaryUrl}:${urlFallback.fallbackUrl}`;
  const posterKey = `poster:${posterFallback.primaryUrl}:${posterFallback.fallbackUrl}`;
  const useFallbackUrl = fallbackUrlKey === urlKey;
  const useFallbackPosterUrl = fallbackPosterKey === posterKey;
  const urlLoadFailed = failedUrlKey === urlKey;
  const posterLoadFailed = failedPosterKey === posterKey;
  const resolvedUrl = useFallbackUrl && urlFallback.fallbackUrl ? urlFallback.fallbackUrl : urlFallback.primaryUrl;
  const resolvedPosterUrl =
    posterLoadFailed
      ? ""
      : useFallbackPosterUrl && posterFallback.fallbackUrl
        ? posterFallback.fallbackUrl
        : posterFallback.primaryUrl;
  // Image cards receive a signed derivative in posterUrl; keep the original as a fallback.
  const imagePreviewUrl = kind === "image" && posterFallback.primaryUrl !== urlFallback.primaryUrl ? resolvedPosterUrl : "";
  const videoKey = `video:${resolvedUrl}`;
  const videoEnabled = kind === "video" && !loading && Boolean(resolvedUrl) && !urlLoadFailed &&
    !resolvedPosterUrl && (!deferVideoLoad || posterLoadFailed);
  const { ref: videoRef, visible: videoVisible } = useMediaVisibility<HTMLVideoElement>(videoKey, videoEnabled);

  useEffect(() => {
    if (!videoVisible || useFallbackUrl || !urlFallback.fallbackUrl) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      if (loadedVideoKey !== videoKey) {
        setFallbackUrlKey(urlKey);
      }
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [
    kind,
    loadedVideoKey,
    resolvedPosterUrl,
    resolvedUrl,
    urlFallback.fallbackUrl,
    urlKey,
    useFallbackUrl,
    videoKey,
    videoVisible
  ]);

  const handleUrlError = () => {
    if (!useFallbackUrl && urlFallback.fallbackUrl) {
      setFallbackUrlKey(urlKey);
      return;
    }
    setFailedUrlKey(urlKey);
  };

  const handlePosterError = () => {
    if (!useFallbackPosterUrl && posterFallback.fallbackUrl) {
      setFallbackPosterKey(posterKey);
      return;
    }
    setFailedPosterKey(posterKey);
  };

  const handleImageLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    onMediaDimensionsChange?.({
      width: event.currentTarget.naturalWidth,
      height: event.currentTarget.naturalHeight
    });
  };

  const handleVideoMetadata = (event: SyntheticEvent<HTMLVideoElement>) => {
    setLoadedVideoKey(videoKey);
    onMediaDimensionsChange?.({
      width: event.currentTarget.videoWidth,
      height: event.currentTarget.videoHeight
    });
  };

  if (loading) {
    return (
      <div className={cn("flex items-center justify-center bg-[var(--panel)]", className)}>
        <Loader2 size={20} className="ui-muted animate-spin" />
      </div>
    );
  }

  if ((!resolvedUrl || urlLoadFailed) && !imagePreviewUrl && !(kind === "video" && resolvedPosterUrl)) {
    return (
      <div className={cn("ui-empty-copy flex items-center justify-center bg-[var(--panel)] text-sm", className)}>
        {emptyLabel}
      </div>
    );
  }

  if (kind === "image") {
    return (
      <img
        src={imagePreviewUrl || resolvedUrl}
        alt={alt}
        loading="lazy"
        decoding="async"
        onLoad={handleImageLoad}
        onError={imagePreviewUrl ? handlePosterError : handleUrlError}
        className={cn("h-full w-full object-cover", className, mediaClassName)}
      />
    );
  }

  if (kind === "audio") {
    return (
      <div className={cn("flex flex-col items-center justify-center gap-2 bg-[var(--panel)] text-[var(--primary)]", className)}>
        <div className="rounded-full bg-[var(--primary-soft)] px-4 py-3 text-sm font-semibold">
          {audioLabel}
        </div>
        <span className="ui-helper-text">{"音频素材"}</span>
      </div>
    );
  }

  if (resolvedPosterUrl) {
    return (
      <div className={cn("relative bg-[var(--panel)]", className)}>
        <img
          src={resolvedPosterUrl}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={handleImageLoad}
          onError={handlePosterError}
          className={cn("h-full w-full object-cover", mediaClassName)}
        />
        {videoIcon ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black/20 text-white">
            {videoIcon}
          </div>
        ) : null}
      </div>
    );
  }

  if (kind === "video" && deferVideoLoad && !posterLoadFailed) {
    return (
      <div className={cn("flex items-center justify-center bg-[var(--panel)] text-sm text-[var(--subtext)]", className)}>
        {videoIcon || emptyLabel}
      </div>
    );
  }

  return (
    <video
      key={videoKey}
      ref={videoRef}
      src={videoVisible ? resolvedUrl : undefined}
      poster={resolvedPosterUrl || undefined}
      muted
      playsInline
      preload="metadata"
      onLoadedMetadata={handleVideoMetadata}
      onError={handleUrlError}
      className={cn("h-full w-full object-cover", className, mediaClassName)}
    />
  );
}
