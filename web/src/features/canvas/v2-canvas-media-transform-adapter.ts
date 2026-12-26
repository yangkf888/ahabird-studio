export type V2CanvasExtractedFrame = Readonly<{
  nodeId: string;
  kind: "first" | "last";
  assetId: string;
  url: string;
  mimeType: "image/jpeg";
}>;
export type BoundV2CanvasMediaTransformAdapter = Readonly<{
  extractFrames: (input: { documentId: string; sourceNodeId: string }) => Promise<Readonly<{
    operationId: string;
    frames: readonly V2CanvasExtractedFrame[];
  }>>;
  separateAudio: (input: { documentId: string; sourceNodeId: string }) => Promise<Readonly<{
    operationId: string;
    audio: Readonly<{ nodeId: string; assetId: string; url: string; mimeType: "audio/mp4" }>;
  }>>;
}>;

