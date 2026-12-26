import { useRef, useState, type PointerEvent, type SyntheticEvent } from "react";
import { Crop, RotateCcw, X } from "lucide-react";
import type { CanvasImageCropRegion } from "../canvasImageCrop";
import type { CanvasImageCropImageDimensions } from "../canvasImageShortcuts";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";
import { useCanvasImageSource } from "../canvasImageSource";

export interface CanvasImageCropEditorProps {
  imageUrl: string;
  token?: string | null;
  title: string;
  onSave: (
    cropRegion: CanvasImageCropRegion,
    croppedImageUrl?: string,
    imageDimensions?: CanvasImageCropImageDimensions
  ) => void;
  onCancel: () => void;
  onImageLoad?: (event: SyntheticEvent<HTMLImageElement>) => void;
}

type CropDragMode = "move" | "nw" | "ne" | "sw" | "se";

type CropDragState = {
  mode: CropDragMode;
  pointerX: number;
  pointerY: number;
  cropRegion: CanvasImageCropRegion;
};

const defaultCropRegion = {
  x: 0.1,
  y: 0.1,
  width: 0.8,
  height: 0.8
};
const minCropSize = 0.05;

function clamp(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

function roundCropValue(value: number) {
  return Math.round(value * 10000) / 10000;
}

function normalizeCropRegion(region: CanvasImageCropRegion): CanvasImageCropRegion {
  const width = clamp(region.width, minCropSize, 1);
  const height = clamp(region.height, minCropSize, 1);
  const x = clamp(region.x, 0, 1 - width);
  const y = clamp(region.y, 0, 1 - height);

  return {
    x: roundCropValue(x),
    y: roundCropValue(y),
    width: roundCropValue(width),
    height: roundCropValue(height)
  };
}

function getImageDimensions(image: HTMLImageElement | null): CanvasImageCropImageDimensions | null {
  const width = Number(image?.naturalWidth || 0);
  const height = Number(image?.naturalHeight || 0);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  return { width, height };
}

async function renderCroppedImageDataUrl(
  image: HTMLImageElement | null,
  cropRegion: CanvasImageCropRegion
): Promise<{ url: string; dimensions: CanvasImageCropImageDimensions } | null> {
  const sourceDimensions = getImageDimensions(image);
  if (!image || !sourceDimensions) {
    return null;
  }

  try {
    if (!image.complete && typeof image.decode === "function") {
      await image.decode();
    }
  } catch {
    // Save the crop metadata even when image decoding cannot be confirmed.
  }

  try {
    const cropX = Math.round(cropRegion.x * sourceDimensions.width);
    const cropY = Math.round(cropRegion.y * sourceDimensions.height);
    const cropWidth = Math.max(1, Math.round(cropRegion.width * sourceDimensions.width));
    const cropHeight = Math.max(1, Math.round(cropRegion.height * sourceDimensions.height));
    const canvas = document.createElement("canvas");
    canvas.width = cropWidth;
    canvas.height = cropHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      return null;
    }

    context.drawImage(image, cropX, cropY, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);

    return {
      url: canvas.toDataURL("image/png"),
      dimensions: {
        width: cropWidth,
        height: cropHeight
      }
    };
  } catch {
    return null;
  }
}

function stopCropPointerEvent(event: PointerEvent) {
  event.stopPropagation();
}

function safelySetPointerCapture(element: Element, pointerId: number) {
  try {
    element.setPointerCapture?.(pointerId);
  } catch {
    // Pointer capture is a convenience, not a requirement for finishing the crop.
  }
}

function safelyReleasePointerCapture(element: Element, pointerId: number) {
  try {
    element.releasePointerCapture?.(pointerId);
  } catch {
    // Missing capture should not cancel the crop interaction.
  }
}

function resizeCropRegion(
  mode: CropDragMode,
  start: CanvasImageCropRegion,
  deltaX: number,
  deltaY: number
): CanvasImageCropRegion {
  if (mode === "move") {
    return normalizeCropRegion({
      ...start,
      x: start.x + deltaX,
      y: start.y + deltaY
    });
  }

  let x = start.x;
  let y = start.y;
  let width = start.width;
  let height = start.height;

  if (mode === "nw" || mode === "sw") {
    x = start.x + deltaX;
    width = start.width - deltaX;
  }
  if (mode === "ne" || mode === "se") {
    width = start.width + deltaX;
  }
  if (mode === "nw" || mode === "ne") {
    y = start.y + deltaY;
    height = start.height - deltaY;
  }
  if (mode === "sw" || mode === "se") {
    height = start.height + deltaY;
  }

  return normalizeCropRegion({ x, y, width, height });
}

export function CanvasImageCropEditor({
  imageUrl,
  token,
  title,
  onSave,
  onCancel,
  onImageLoad
}: CanvasImageCropEditorProps) {
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const copy = catalog.mediaEditors.crop;
  const imageRef = useRef<HTMLImageElement | null>(null);
  const editableImageSource = useCanvasImageSource(imageUrl, token);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<CropDragState | null>(null);
  const [cropRegion, setCropRegion] = useState<CanvasImageCropRegion>(defaultCropRegion);
  const [saving, setSaving] = useState(false);

  const startCropDrag = (event: PointerEvent<HTMLElement>, mode: CropDragMode) => {
    event.preventDefault();
    event.stopPropagation();
    dragStateRef.current = {
      mode,
      pointerX: event.clientX,
      pointerY: event.clientY,
      cropRegion
    };
    safelySetPointerCapture(event.currentTarget, event.pointerId);
  };

  const handleSurfacePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const dragState = dragStateRef.current;
    const surface = surfaceRef.current;
    if (!dragState || !surface) {
      return;
    }

    const rect = surface.getBoundingClientRect();
    const deltaX = (event.clientX - dragState.pointerX) / Math.max(1, rect.width);
    const deltaY = (event.clientY - dragState.pointerY) / Math.max(1, rect.height);
    setCropRegion(resizeCropRegion(dragState.mode, dragState.cropRegion, deltaX, deltaY));
  };

  const stopCropDrag = (event: PointerEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (dragStateRef.current) {
      safelyReleasePointerCapture(event.currentTarget, event.pointerId);
    }
    dragStateRef.current = null;
  };

  const handleSave = async () => {
    if (saving || !editableImageSource.url || !imageRef.current) {
      return;
    }

    setSaving(true);
    const normalizedCropRegion = normalizeCropRegion(cropRegion);
    const croppedImage = await renderCroppedImageDataUrl(imageRef.current, normalizedCropRegion);
    onSave(normalizedCropRegion, croppedImage?.url, croppedImage?.dimensions);
  };

  return (
    <section
      className="canvas-image-crop-editor nodrag nopan"
      aria-label={copy.editorAria(title)}
      onPointerDown={stopCropPointerEvent}
      onPointerMove={stopCropPointerEvent}
      onPointerUp={stopCropPointerEvent}
      onPointerCancel={stopCropPointerEvent}
    >
      <div className="canvas-image-crop-editor__toolbar" role="toolbar" aria-label={copy.toolbar}>
        <span className="canvas-image-crop-editor__label">{copy.tool}</span>
        <button
          type="button"
          className="canvas-image-crop-editor__tool canvas-image-crop-editor__tool--active"
          aria-label={copy.tool}
          aria-pressed="true"
          data-canvas-tooltip={copy.tool}
        >
          <Crop size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="canvas-image-crop-editor__tool"
          aria-label={copy.reset}
          data-canvas-tooltip={copy.reset}
          onClick={() => setCropRegion(defaultCropRegion)}
        >
          <RotateCcw size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="canvas-image-crop-editor__save"
          aria-label={copy.saveAria}
          onClick={() => void handleSave()}
          disabled={saving || !editableImageSource.url}
        >
          {saving ? copy.saving : copy.save}
        </button>
        <button type="button" className="canvas-image-crop-editor__close" aria-label={copy.cancel} onClick={onCancel}>
          <X size={15} aria-hidden="true" />
        </button>
      </div>
      <div
        ref={surfaceRef}
        className="canvas-image-crop-editor__surface"
        aria-label={copy.surface}
        onPointerMove={handleSurfacePointerMove}
        onPointerUp={stopCropDrag}
        onPointerCancel={stopCropDrag}
      >
        {editableImageSource.url ? (
          <img ref={imageRef} src={editableImageSource.url} alt="" draggable={false} onLoad={onImageLoad} />
        ) : (
          <div className="canvas-node__editor-loading" role="status">
            <span>{editableImageSource.error}</span>
          </div>
        )}
        <div className="canvas-image-crop-editor__shade" aria-hidden="true" />
        <div
          className="canvas-image-crop-editor__frame"
          style={{
            left: `${cropRegion.x * 100}%`,
            top: `${cropRegion.y * 100}%`,
            width: `${cropRegion.width * 100}%`,
            height: `${cropRegion.height * 100}%`
          }}
          aria-label={copy.moveFrame}
          onPointerDown={(event) => startCropDrag(event, "move")}
        >
          {(["nw", "ne", "sw", "se"] as const).map((handle) => (
            <button
              key={handle}
              type="button"
              className={`canvas-image-crop-editor__handle canvas-image-crop-editor__handle--${handle}`}
              aria-label={copy.resizeFrame(handle)}
              onPointerDown={(event) => startCropDrag(event, handle)}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
