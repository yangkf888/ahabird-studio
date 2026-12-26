import { loadCanvasImageSource } from "./canvasImageSource";

export type CanvasImageCropRegion = {
  x: number;
  y: number;
  width: number;
  height: number;
  row?: number;
  col?: number;
  rows?: number;
  cols?: number;
};

export type CanvasImageCropResult = {
  url: string;
  width: number;
  height: number;
};

function clamp01(value: number) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

function loadImage(sourceUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const normalizedUrl = String(sourceUrl || "").trim();
    const browserOrigin = typeof window !== "undefined" && window.location?.origin ? window.location.origin : "";

    if (browserOrigin && !normalizedUrl.startsWith("data:") && !normalizedUrl.startsWith("blob:")) {
      try {
        const parsed = new URL(normalizedUrl, browserOrigin);
        if (parsed.origin !== browserOrigin) {
          image.crossOrigin = "anonymous";
        }
      } catch {
        // Relative or malformed URLs can still be attempted without changing credentials mode.
      }
    }
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Failed to load grid split image"));
    image.src = normalizedUrl;
  });
}

export async function renderCanvasImageCropDataUrl(
  sourceUrl: string,
  cropRegion: CanvasImageCropRegion,
  options: { token?: string | null } = {}
): Promise<CanvasImageCropResult | null> {
  const normalizedUrl = String(sourceUrl || "").trim();
  if (!normalizedUrl || typeof document === "undefined" || typeof Image === "undefined") {
    return null;
  }

  let loadedSource: Awaited<ReturnType<typeof loadCanvasImageSource>> | null = null;
  try {
    loadedSource = await loadCanvasImageSource(normalizedUrl, options);
    const image = await loadImage(loadedSource.url);
    const sourceWidth = Number(image.naturalWidth || image.width || 0);
    const sourceHeight = Number(image.naturalHeight || image.height || 0);
    if (!Number.isFinite(sourceWidth) || !Number.isFinite(sourceHeight) || sourceWidth <= 0 || sourceHeight <= 0) {
      return null;
    }

    const cropX = Math.round(clamp01(cropRegion.x) * sourceWidth);
    const cropY = Math.round(clamp01(cropRegion.y) * sourceHeight);
    const cropWidth = Math.max(1, Math.round(clamp01(cropRegion.width) * sourceWidth));
    const cropHeight = Math.max(1, Math.round(clamp01(cropRegion.height) * sourceHeight));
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
      width: cropWidth,
      height: cropHeight
    };
  } catch {
    return null;
  } finally {
    loadedSource?.revoke();
  }
}
