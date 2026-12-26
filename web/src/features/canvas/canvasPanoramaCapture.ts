type CanvasCaptureSurface = Pick<HTMLCanvasElement, "toDataURL">;

export function createCanvasPanoramaCaptureDataUrl(canvas: CanvasCaptureSurface) {
  return canvas.toDataURL("image/png");
}
