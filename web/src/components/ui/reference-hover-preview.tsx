import { AudioLines, Image, Video } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import "./reference-hover-preview.css";

export type GenerationReferenceKind = "image" | "video" | "audio";
type HoverAnchorRect = Pick<DOMRect, "left" | "top" | "right" | "bottom" | "width">;
type HoverPlacementOptions = { placement?: "above" | "beside"; avoidRects?: readonly HoverAnchorRect[] };
export type ReferenceHoverLayerProps = {
  anchor: HTMLElement; kind: GenerationReferenceKind; label: string; url: string; aspectRatio?: number;
  onAspectRatioChange?: (ratio: number) => void; onClose: () => void;
  placement?: "above" | "beside"; getAvoidRects?: () => DOMRect[]; zIndex?: number;
};

const ICONS = {
  image: Image,
  video: Video,
  audio: AudioLines
} as const;

export const isBrowserPreviewUrl = (value: string | undefined) => {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized) return false;
  if (/^(?:blob:|data:)/iu.test(normalized)) return true;
  try {
    return ["http:", "https:"].includes(new URL(normalized, "https://preview.invalid").protocol);
  } catch {
    return false;
  }
};

export function GenerationReferencePreview({
  kind,
  url,
  onAspectRatioChange
}: {
  kind: GenerationReferenceKind;
  url?: string;
  onAspectRatioChange?: (aspectRatio: number) => void;
}) {
  const Icon = ICONS[kind];
  const previewUrl = isBrowserPreviewUrl(url) ? url : undefined;

  if (previewUrl && kind === "image") {
    return (
      <img
        src={previewUrl}
        alt=""
        draggable={false}
        onLoad={(event) => {
          const { naturalWidth, naturalHeight } = event.currentTarget;
          if (naturalWidth > 0 && naturalHeight > 0) {
            onAspectRatioChange?.(naturalWidth / naturalHeight);
          }
        }}
      />
    );
  }
  if (previewUrl && kind === "video") {
    return (
      <video
        src={previewUrl}
        draggable={false}
        muted
        playsInline
        preload="metadata"
        aria-hidden="true"
        onLoadedMetadata={(event) => {
          const { videoWidth, videoHeight } = event.currentTarget;
          if (videoWidth > 0 && videoHeight > 0) {
            onAspectRatioChange?.(videoWidth / videoHeight);
          }
        }}
      />
    );
  }
  return <Icon size={19} aria-hidden="true" />;
}

export function getReferenceHoverPreviewSize(aspectRatio: number | undefined) {
  const width = 280, maxHeight = 420;
  if (!aspectRatio || !Number.isFinite(aspectRatio) || aspectRatio <= 0) {
    return { width, height: width };
  }
  const height = Math.min(maxHeight, width / aspectRatio);
  return {
    width: Math.max(1, height * aspectRatio),
    height
  };
}

export function getReferenceHoverPlacement(anchor: HoverAnchorRect,
  size: { width: number; height: number }, viewport: { left: number; top: number; width: number; height: number },
  options: HoverPlacementOptions = {}) {
  const margin = 10, gap = 10;
  if (options.placement === "beside") {
    const blocks = options.avoidRects?.length ? options.avoidRects : [anchor];
    const bounds = { left: Math.min(...blocks.map(rect => rect.left)), right: Math.max(...blocks.map(rect => rect.right)),
      top: Math.min(...blocks.map(rect => rect.top)), bottom: Math.max(...blocks.map(rect => rect.bottom)) };
    const area = { left: viewport.left + margin, top: viewport.top + margin,
      right: viewport.left + viewport.width - margin, bottom: viewport.top + viewport.height - margin };
    const regions = [
      { side: "right", left: Math.max(area.left, bounds.right + gap), right: area.right, top: area.top, bottom: area.bottom },
      { side: "left", left: area.left, right: Math.min(area.right, bounds.left - gap), top: area.top, bottom: area.bottom },
      { side: "above", left: area.left, right: area.right, top: area.top, bottom: Math.min(area.bottom, bounds.top - gap) },
      { side: "below", left: area.left, right: area.right, top: Math.max(area.top, bounds.bottom + gap), bottom: area.bottom }
    ].map(region => ({ ...region, scale: Math.min(1, (region.right - region.left) / size.width, (region.bottom - region.top) / size.height) }))
      .filter(region => region.scale > 0);
    // Try a full-size preview right, then left; otherwise use the largest unobstructed region.
    const region = regions.find(item => ["right", "left"].includes(item.side) && item.scale === 1) ||
      regions.sort((a, b) => b.scale - a.scale)[0];
    if (!region) return { left: area.left, top: area.top, width: 0, height: 0 };
    const width = size.width * region.scale, height = size.height * region.scale;
    const beside = region.side === "right" || region.side === "left";
    const preferredLeft = region.side === "right" ? region.left : region.side === "left" ? region.right - width
      : anchor.left + anchor.width / 2 - width / 2;
    const preferredTop = beside ? anchor.top : region.side === "above" ? region.bottom - height : region.top;
    return { left: Math.max(region.left, Math.min(preferredLeft, region.right - width)),
      top: Math.max(region.top, Math.min(preferredTop, region.bottom - height)), width, height };
  }
  const scale = Math.min(1, Math.max(1, viewport.width - margin * 2) / size.width,
    Math.max(1, viewport.height - margin * 2) / size.height);
  const width = size.width * scale, height = size.height * scale;
  const left = Math.max(viewport.left + margin, Math.min(anchor.left + anchor.width / 2 - width / 2,
    viewport.left + viewport.width - width - margin));
  const preferredTop = anchor.top - height - gap >= viewport.top + margin
    ? anchor.top - height - gap : anchor.bottom + gap;
  const top = Math.max(viewport.top + margin, Math.min(preferredTop, viewport.top + viewport.height - height - margin));
  return { left, top, width, height };
}

export function ReferenceHoverLayer({ anchor, kind, label, url, aspectRatio, onAspectRatioChange, onClose,
  placement: placementMode = "above", getAvoidRects, zIndex = 560 }: ReferenceHoverLayerProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const [measuredAspect, setMeasuredAspect] = useState<{ url: string; ratio: number } | null>(null);
  const { width, height } = getReferenceHoverPreviewSize(aspectRatio ?? (measuredAspect?.url === url ? measuredAspect.ratio : undefined));
  useLayoutEffect(() => {
    const preview = ref.current;
    if (!preview) return;
    let frame = 0;
    let lastGeometry = "";
    const update = () => {
      if (!anchor.isConnected) { onClose(); return; }
      const visualViewport = window.visualViewport;
      const viewport = { left: visualViewport?.offsetLeft ?? 0, top: visualViewport?.offsetTop ?? 0,
        width: visualViewport?.width ?? window.innerWidth, height: visualViewport?.height ?? window.innerHeight };
      const rect = anchor.getBoundingClientRect();
      if (rect.bottom < viewport.top || rect.top > viewport.top + viewport.height ||
        rect.right < viewport.left || rect.left > viewport.left + viewport.width) { onClose(); return; }
      const placement = getReferenceHoverPlacement(rect, { width, height }, viewport,
        { placement: placementMode, avoidRects: getAvoidRects?.() });
      const geometry = JSON.stringify(placement);
      if (geometry === lastGeometry) return;
      lastGeometry = geometry;
      Object.assign(preview.style, { left: `${placement.left}px`, top: `${placement.top}px`,
        width: `${placement.width}px`, height: `${placement.height}px`, visibility: placement.width > 0 && placement.height > 0 ? "visible" : "hidden" });
    };
    const followAnchor = () => { update(); frame = window.requestAnimationFrame(followAnchor); };
    update();
    // Canvas transforms do not emit layout/scroll events. Follow only while open.
    frame = window.requestAnimationFrame(followAnchor);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [anchor, width, height, onClose, placementMode, getAvoidRects]);
  useEffect(() => {
    const video = ref.current?.querySelector("video");
    if (!video) return;
    video.muted = true;
    video.loop = true;
    void video.play().catch(() => undefined);
    return () => { video.pause(); };
  }, [kind, url]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault(); event.stopPropagation(); onClose();
    };
    document.addEventListener("keydown", escape, true);
    return () => document.removeEventListener("keydown", escape, true);
  }, [onClose]);
  return createPortal(<span ref={ref} role="tooltip" aria-label={label}
    className="reference-hover-preview reference-hover-layer generation-reference-asset__hover-preview generation-reference-hover-layer"
    style={{ position: "fixed", visibility: "hidden", zIndex, "--generation-reference-preview-width": `${width}px`,
      "--generation-reference-preview-height": `${height}px` } as CSSProperties}>
    <GenerationReferencePreview kind={kind} url={url} onAspectRatioChange={ratio => {
      setMeasuredAspect(current => current?.url === url && current.ratio === ratio ? current : { url, ratio });
      onAspectRatioChange?.(ratio);
    }} />
  </span>, document.body);
}

