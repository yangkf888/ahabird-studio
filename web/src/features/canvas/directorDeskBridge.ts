import type { CanvasNode, CanvasSnapshot } from "./types";

export type DirectorDeskCapture = {
  dataUrl: string;
  fileName: string;
};

export type DirectorDeskPanoramaInput = {
  edgeId: string;
  sourceNodeId: string;
  imageUrl: string;
  fileName: string;
};

function normalizeString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeDirectorDeskCaptures(value: unknown): DirectorDeskCapture[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item, index) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        return null;
      }
      const record = item as Record<string, unknown>;
      const dataUrl = normalizeString(record.dataUrl);
      if (!dataUrl.startsWith("data:image/")) {
        return null;
      }
      return {
        dataUrl,
        fileName: normalizeString(record.fileName) || `director-desk-capture-${index + 1}.png`
      };
    })
    .filter((item): item is DirectorDeskCapture => Boolean(item));
}

export function getDirectorDeskPanoramaInput(
  snapshot: CanvasSnapshot,
  directorNodeId: string
): DirectorDeskPanoramaInput | null {
  const edge = snapshot.edges.find((item) => item.target === directorNodeId);
  if (!edge) {
    return null;
  }

  const source = snapshot.nodes.find((item) => item.id === edge.source);
  if (!source || source.data.kind !== "image") {
    return null;
  }

  const imageUrl = normalizeString(source.data.sourceUrl || source.data.downloadUrl || source.data.mediaUrl);
  if (!imageUrl) {
    return null;
  }

  return {
    edgeId: edge.id,
    sourceNodeId: source.id,
    imageUrl,
    fileName: normalizeString(source.data.originalName || source.data.title) || "画布全景图.png"
  };
}

export function getDirectorDeskNode(snapshot: CanvasSnapshot, nodeId: string | null): CanvasNode | null {
  if (!nodeId) {
    return null;
  }
  const node = snapshot.nodes.find((item) => item.id === nodeId);
  return node?.data.kind === "director" ? node : null;
}
