import type { Edge, Node, Viewport, XYPosition } from "@xyflow/react";

export type CanvasNodeKind = "text" | "image" | "video" | "audio" | "director" | "generation" | "task" | "output";
export type CanvasMediaType = "image" | "video" | "audio";
export type CanvasTaskStatus = "idle" | "queued" | "running" | "success" | "failed";
export const CANVAS_TEXT_BACKGROUNDS = ["default", "teal", "indigo", "purple", "orange", "yellow"] as const;
export type CanvasTextBackground = typeof CANVAS_TEXT_BACKGROUNDS[number];
export type CanvasArtifactReference = { artifactId: string; revisionId: string; characterCount: number };

export type CanvasSourceMediaReference = {
  nodeId: string;
  mediaType: CanvasMediaType;
  url: string;
  assetId?: string;
  title?: string;
};

export type CanvasNodeData = Record<string, unknown> & {
  kind: CanvasNodeKind;
  title: string;
  titleEdited?: boolean;
  prompt?: string;
  outputText?: string;
  textBackground?: CanvasTextBackground;
  artifactReference?: CanvasArtifactReference;
  assetId?: string;
  mediaUrl?: string;
  // Ephemeral, already-authorized display resources. Never part of the safe document.
  thumbnailUrl?: string;
  thumbnailWidth?: number;
  thumbnailHeight?: number;
  posterUrl?: string;
  playbackUrl?: string;
  // Bind the response-only derivative to its original source; replacement
  // paths cannot accidentally play an earlier Asset's retained derivative.
  playbackSourceUrl?: string;
  previewVariants?: Array<{ url: string; width: number; height: number }>;
  downloadUrl?: string;
  sourceUrl?: string;
  source?: string;
  canvasRole?: "reference" | "task" | "output";
  originalName?: string;
  size?: number | null;
  durationSeconds?: number | null;
  mediaWidth?: number | null;
  mediaHeight?: number | null;
  mediaId?: string;
  media_id?: string;
  mediaType?: CanvasMediaType;
  taskId?: string;
  status?: CanvasTaskStatus;
  progress?: number;
  progressLabel?: string;
  model?: string;
  providerId?: string;
  credentialLabel?: string;
  routeKey?: string;
  aspectRatio?: string;
  resolution?: string;
  duration?: string;
  generationMode?: string;
  customMode?: boolean;
  instrumental?: boolean;
  style?: string;
  titleText?: string;
  negativeTags?: string;
  vocalGender?: string;
  voice?: string;
  rate?: string;
  instruction?: string;
  voiceCloneName?: string;
  sampleRate?: string | number;
  speed?: string | number;
  gain?: string | number;
  intervalSilence?: string | number;
  emotionText?: string;
  imagePromptShortcutId?: string | null;
  imageStoryboardStyleId?: string;
  imageStylePresetId?: string | null;
  panorama720?: boolean;
  advanced?: Record<string, string>;
  multiPrompt?: Array<{ prompt: string; duration: string | number }>;
  imageCount?: number;
  imageTransparentBackground?: boolean;
  imageResultsAppliedTaskId?: string;
  imageWidth?: number;
  imageHeight?: number;
  imageQuality?: string;
  imageOutputFormat?: string;
  imageGoogleSearch?: boolean;
  referenceAssetIds?: string[];
  referenceNodeIds?: string[];
  referenceMediaUrlsBySlot?: Record<string, string[]>;
  referenceMediaAssetIdsBySlot?: Record<string, string[]>;
  referenceMediaNodeIdsBySlot?: Record<string, string[]>;
  referenceMediaDurationSecondsBySlot?: Record<string, number>;
  referenceImageOriginalUrls?: string[];
  referenceMediaOriginalUrlsBySlot?: Record<string, string[]>;
  contextNodeIds?: string[];
  contextText?: string;
  contextItems?: Array<{ nodeId: string; title?: string; text: string }>;
  promptSourceNodeId?: string;
  sourceMedia?: CanvasSourceMediaReference[];
  sourceMediaNodeIds?: string[];
  errorMessage?: string;
  completedAt?: string;
  createdFromNodeIds?: string[];
  directorProject?: unknown;
  directorCaptureCount?: number;
};

export type CanvasNode = Node<CanvasNodeData, CanvasNodeKind>;
export type CanvasEdgeData = Record<string, unknown> & {
  canvasConnection?: boolean;
  sourceKind?: CanvasNodeKind;
  targetKind?: CanvasNodeKind;
  sourceMediaType?: CanvasMediaType;
  active?: boolean;
};
export type CanvasEdge = Edge<CanvasEdgeData>;

export type CanvasGroup = {
  id: string;
  title: string;
  background?: CanvasTextBackground;
  nodeIds: string[];
  edgeIds: string[];
};

export type CanvasImportSource = {
  type: "storyboard-chapter";
  seriesId: string;
  chapterId: string;
};

export type CanvasSnapshot = {
  version: 1;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  groups?: CanvasGroup[];
  importSource?: CanvasImportSource;
  viewport: Viewport;
  updatedAt: string;
};

export type AddCanvasNodeInput = {
  id?: string;
  kind: CanvasNodeKind;
  title: string;
  position: XYPosition;
  data?: Partial<CanvasNodeData>;
};

export type CanvasDocumentRecord = {
  id: string;
  projectType?: "canvas" | "novel" | "comic" | "commerce";
  stateVersion?: number;
  title: string;
  snapshot: CanvasSnapshot;
  createdAt: string | null;
  updatedAt: string | null;
};

export type CanvasDocumentListResponse = {
  items: CanvasDocumentRecord[];
};
