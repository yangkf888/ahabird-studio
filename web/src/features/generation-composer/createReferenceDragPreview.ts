/** Copy the visible thumbnail without creating another image/video network consumer. */
export function createReferenceDragPreview(source: HTMLElement): HTMLElement {
  const copy = (node: Node): Node => {
    if (node instanceof HTMLImageElement || node instanceof HTMLVideoElement) {
      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      Object.assign(canvas.style, { display: "block", width: "100%", height: "100%" });
      const bounds = node.getBoundingClientRect();
      const density = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(bounds.width * density));
      canvas.height = Math.max(1, Math.round(bounds.height * density));
      const width = node instanceof HTMLImageElement ? node.naturalWidth : node.videoWidth;
      const height = node instanceof HTMLImageElement ? node.naturalHeight : node.videoHeight;
      const ready = node instanceof HTMLImageElement ? node.complete : node.readyState >= 2;
      if (ready && width > 0 && height > 0) {
        try {
          const scale = Math.max(canvas.width / width, canvas.height / height);
          const croppedWidth = canvas.width / scale, croppedHeight = canvas.height / scale;
          // Drawing is allowed for cross-origin media; never read back or export this canvas.
          canvas.getContext("2d")?.drawImage(node, (width - croppedWidth) / 2, (height - croppedHeight) / 2,
            croppedWidth, croppedHeight, 0, 0, canvas.width, canvas.height);
        } catch { /* A not-yet-decoded frame keeps the card's existing neutral background. */ }
      }
      return canvas;
    }
    const cloned = node.cloneNode(false);
    if (cloned instanceof Element) cloned.removeAttribute("id");
    for (const child of node.childNodes) cloned.appendChild(copy(child));
    return cloned;
  };
  const preview = copy(source) as HTMLElement;
  preview.setAttribute("aria-hidden", "true");
  preview.inert = true;
  preview.draggable = false;
  preview.style.pointerEvents = "none";
  return preview;
}
