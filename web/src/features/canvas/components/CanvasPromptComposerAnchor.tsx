import { memo, useCallback, useContext, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { CanvasRuntimeMediaContext, type CanvasRuntimeMediaStore } from "../canvasRuntimeMediaStore";
import { createPortal } from "react-dom";
import type { CanvasNodeData, CanvasTextBackground } from "../types";
import type { CanvasSkillAction } from "../canvas-agent-skill";
import {
  getCanvasExplicitImageReferenceUrls,
  getCanvasReferenceAssetIdsForSlot,
  getCanvasReferenceUrlsForSlot
} from "../canvasImageReferences";
import {
  findGenerationAudioModelProfile as findCanvasAudioModelOption,
  findGenerationImageModelProfile as findCanvasImageModelOption,
  findGenerationVideoModelProfile as findCanvasVideoModelOption,
  resolveGenerationAudioMediaSlots as resolveCanvasAudioMediaSlots,
  resolveGenerationVideoMediaSlots as resolveCanvasVideoMediaSlots,
  resolveGenerationVideoParameters as resolveCanvasVideoParameters,
  type GenerationImageModelProfile as CanvasImageModelOption,
  type GenerationAudioModelProfile as CanvasAudioModelOption,
  type GenerationVideoMediaSlot as CanvasVideoMediaSlot,
  type GenerationVideoModelProfile as CanvasVideoModelOption
} from "../../generation-composer/modelProfiles";
import {
  CanvasPromptComposer,
  type CanvasModelCatalogStatus,
  type CanvasPromptComposerModelOption,
  type CanvasPromptComposerParameters,
  type CanvasPromptComposerReferenceSlot,
  type CanvasPromptComposerSourceMedia,
  type CanvasPromptComposerVariant
} from "./CanvasPromptComposer";
import {
  normalizeImagePromptShortcutId,
  normalizeImageStoryboardStyleId
} from "../../prompt-shortcuts/image-prompt-shortcuts";
import { normalizeImageStylePresetId } from "../../prompt-shortcuts/image-style-presets";
import { useCanvasPromptAnchorBounds } from "../hooks/useCanvasPromptAnchorBounds";
import { canvasPromptGap } from "../canvasPromptAnchorBounds";
import "../styles/canvas-composer-sizing.css";
import type { PromptMentionSuggestion, PromptMentionSelectHandler } from "../../../lib/prompt-mentions";

export type CanvasPromptComposerConfig = {
  ariaLabel: string;
  label: string;
  modeLabel: string;
  placeholder: string;
  templates: string[];
  variant?: CanvasPromptComposerVariant;
  videoModelNotice?: string;
  panorama720?: boolean;
  defaultParameters?: CanvasPromptComposerParameters;
  modelOptions?: CanvasPromptComposerModelOption[];
  hideParameterSettings?: boolean;
  lockedParameters?: Partial<CanvasPromptComposerParameters>;
};

type CanvasPromptEditorParameterPatch = Partial<CanvasPromptComposerParameters>;

export type CanvasPromptEditorRuntime = {
  onRefreshReferencePreview?: (nodeId: string, url: string) => void;
  mentionSuggestions?: PromptMentionSuggestion[];
  getMentionSuggestions?: () => PromptMentionSuggestion[];
  mentionScopeKey?: string;
  onMentionSelect?: (nodeId: string, ...args: Parameters<PromptMentionSelectHandler>) => ReturnType<PromptMentionSelectHandler>;
  onSelectSpeechSample?: (nodeId: string) => void;
  beforeCreateSpeechVoice?: () => Promise<boolean>;
  speechScopeKey?: string;
  onReadArtifact?: (nodeId: string) => Promise<{ title: string; text: string }>;
  onArtifactReferenceBlocked?: () => void;
  dockToWorkspace?: boolean;
  selected: boolean;
  config: CanvasPromptComposerConfig | null;
  onPromptChange: (nodeId: string, prompt: string) => void;
  onManualTextChange?: (nodeId: string, text: string) => void;
  onTextContentChange?: (nodeId: string, text: string) => void;
  onTextBackgroundChange?: (nodeId: string, background: CanvasTextBackground) => void;
  onTextTitleChange?: (nodeId: string, title: string) => void;
  onNodeTitleChange?: (nodeId: string, title: string) => void;
  onParameterChange?: (nodeId: string, patch: CanvasPromptEditorParameterPatch) => void;
  onPromptSubmit?: (nodeId: string) => void;
  onManualTextCreate?: (nodeId: string) => void;
  onReferenceImageRemove?: (nodeId: string, imageUrl?: string) => void;
  onReferenceImageReorder?: (nodeId: string, orderedUrls: string[]) => void;
  onReferenceMediaRemove?: (nodeId: string, slot: CanvasVideoMediaSlot, url?: string) => void;
  onReferenceMediaReorder?: (
    nodeId: string,
    slot: CanvasVideoMediaSlot,
    orderedUrls: string[]
  ) => void;
  canSubmit?: boolean;
  submitting?: boolean;
  viewportZoom?: number;
  token?: string | null;
  modelCatalogEnabled?: boolean;
  modelCatalogStatus?: CanvasModelCatalogStatus;
  v2ImagePromptOnly?: boolean;
  onSkillSelect?: (nodeId: string, action: CanvasSkillAction) => void;
};

type CanvasNodeDataWithPromptEditor = CanvasNodeData & {
  __promptEditor?: CanvasPromptEditorRuntime | null;
};

function normalizeString(value: unknown) {
  return String(value || "").trim();
}

function normalizeViewportZoom(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function normalizeTextSourceMedia(data: CanvasNodeData): CanvasPromptComposerSourceMedia[] {
  if (data.kind !== "text" || !Array.isArray(data.sourceMedia)) {
    return [];
  }

  return data.sourceMedia.flatMap((item) => {
    const mediaType = item.mediaType;
    const url = normalizeString(item.url);
    if ((mediaType !== "image" && mediaType !== "video") || !url) {
      return [];
    }
    const nodeId = normalizeString(item.nodeId);
    const title = normalizeString(item.title);
    const assetId = normalizeString(item.assetId);

    return [{
      ...(nodeId ? { nodeId } : {}),
      mediaType,
      url,
      ...(title ? { title } : {}),
      ...(assetId ? { assetId } : {})
    }];
  });
}

function resolveComposerParameters(
  data: CanvasNodeData,
  config: CanvasPromptComposerConfig
): CanvasPromptComposerParameters {
  const resolved: CanvasPromptComposerParameters = {
    ...config.defaultParameters,
    voice: data.voice ?? config.defaultParameters?.voice, rate: data.rate ?? config.defaultParameters?.rate, instruction: data.instruction ?? config.defaultParameters?.instruction, voiceCloneName: data.voiceCloneName,
    imageCount: data.imageCount, imageTransparentBackground: data.imageTransparentBackground,
    imageWidth: data.imageWidth, imageHeight: data.imageHeight, imageQuality: data.imageQuality,
    imageOutputFormat: data.imageOutputFormat, imageGoogleSearch: data.imageGoogleSearch,
    routeKey: normalizeString(data.routeKey || config.defaultParameters?.routeKey || ""),
    aspectRatio: data.kind === "image" && data.source === "narrative-subject" ? "16:9"
      : normalizeString(data.aspectRatio || config.defaultParameters?.aspectRatio || ""),
    resolution: normalizeString(data.resolution || config.defaultParameters?.resolution || ""),
    duration: normalizeString(data.duration || config.defaultParameters?.duration || ""),
    generationMode: normalizeString(data.generationMode || config.defaultParameters?.generationMode || ""),
    customMode: Boolean(data.customMode ?? config.defaultParameters?.customMode),
    instrumental: Boolean(data.instrumental ?? config.defaultParameters?.instrumental),
    style: normalizeString(data.style || config.defaultParameters?.style || ""),
    title: normalizeString(data.titleText || config.defaultParameters?.titleText || config.defaultParameters?.title || ""),
    titleText: normalizeString(data.titleText || config.defaultParameters?.titleText || config.defaultParameters?.title || ""),
    negativeTags: normalizeString(data.negativeTags || config.defaultParameters?.negativeTags || ""),
    vocalGender: normalizeString(data.vocalGender || config.defaultParameters?.vocalGender || ""),
    sampleRate: data.sampleRate ?? config.defaultParameters?.sampleRate,
    speed: data.speed ?? config.defaultParameters?.speed,
    gain: data.gain ?? config.defaultParameters?.gain,
    intervalSilence: data.intervalSilence ?? config.defaultParameters?.intervalSilence,
    emotionText: normalizeString(data.emotionText || config.defaultParameters?.emotionText || ""),
    imagePromptShortcutId: normalizeImagePromptShortcutId(
      normalizeString(data.imagePromptShortcutId || config.defaultParameters?.imagePromptShortcutId || "")
    ),
    imageStoryboardStyleId: normalizeImageStoryboardStyleId(
      normalizeString(data.imageStoryboardStyleId || config.defaultParameters?.imageStoryboardStyleId || "auto")
    ),
    imageStylePresetId: normalizeImageStylePresetId(
      normalizeString(data.imageStylePresetId || config.defaultParameters?.imageStylePresetId || "")
    ),
    advanced: {
      ...(config.defaultParameters?.advanced || {}),
      ...(typeof data.advanced === "object" && data.advanced ? data.advanced : {})
    },
    multiPrompt: Array.isArray(data.multiPrompt)
      ? data.multiPrompt.map((shot) => ({
          prompt: normalizeString(shot?.prompt),
          duration: normalizeString(shot?.duration)
        }))
      : config.defaultParameters?.multiPrompt
  };
  return {
    ...resolved,
    ...(config.lockedParameters || {})
  };
}

function resolveSelectedVideoModelOption(
  data: CanvasNodeData,
  config: CanvasPromptComposerConfig
) {
  const modelOptions = (config.modelOptions || [])
    .filter((option) => option.value && option.label) as Array<
      Pick<CanvasVideoModelOption, "value" | "label"> & Partial<Omit<CanvasVideoModelOption, "value" | "label">>
    >;
  const parameters = resolveComposerParameters(data, config);
  const explicitRouteKey = normalizeString(parameters.routeKey);
  const explicitModelOption = findCanvasVideoModelOption(modelOptions, explicitRouteKey);
  const selectedRouteKey =
    explicitModelOption
      ? explicitModelOption.value
      : modelOptions[0]?.value || explicitRouteKey;
  const selectedModelOption = findCanvasVideoModelOption(modelOptions, selectedRouteKey) || null;
  return {
    parameters: { ...parameters, ...resolveCanvasVideoParameters(selectedModelOption, parameters) },
    selectedModelOption
  };
}

function resolveSelectedAudioModelOption(
  data: CanvasNodeData,
  config: CanvasPromptComposerConfig
) {
  const modelOptions = (config.modelOptions || [])
    .filter((option) => option.value && option.label) as Array<
      Pick<CanvasAudioModelOption, "value" | "label"> & Partial<Omit<CanvasAudioModelOption, "value" | "label">>
    >;
  const parameters = resolveComposerParameters(data, config);
  const explicitRouteKey = normalizeString(parameters.routeKey);
  const explicitModelOption = findCanvasAudioModelOption(modelOptions, explicitRouteKey);
  const selectedRouteKey =
    explicitModelOption
      ? explicitModelOption.value
      : modelOptions[0]?.value || explicitRouteKey;
  return {
    parameters,
    selectedModelOption: findCanvasAudioModelOption(modelOptions, selectedRouteKey) || null
  };
}

function CanvasPromptSurface({ docked, style, title, viewportZoom, children, onPreviewError }: {
  docked: boolean; style: CSSProperties; title: string; viewportZoom: number; children: ReactNode;
  onPreviewError?: (url: string) => void;
}) {
  const [host, setHost] = useState<Element | null>(null);
  const anchorRef = useCanvasPromptAnchorBounds(!docked, viewportZoom);
  const marker = useCallback((element: HTMLSpanElement | null) => { if (element) setHost(element.closest(".canvas-workspace")); }, []);
  const content = <div ref={anchorRef} className={`canvas-node-prompt-anchor nodrag nopan nowheel${docked ? " canvas-node-prompt-anchor--docked" : ""}`} style={docked ? undefined : style}
    onErrorCapture={event => {
      const media = event.target;
      // Capture also covers native contenteditable token images and portal previews.
      if (media instanceof HTMLImageElement || media instanceof HTMLMediaElement) {
        const url = media.getAttribute("src");
        if (url) onPreviewError?.(url);
      }
    }}>
    {docked && <div className="canvas-node-prompt-anchor__title">编辑节点 · {title}</div>}{children}
  </div>;
  return docked ? <><span ref={marker} />{host ? createPortal(content, host) : null}</> : content;
}

function CanvasNodePromptAnchorContent({
  nodeId,
  data
}: {
  nodeId: string;
  data: CanvasNodeData;
  selected?: boolean;
}) {
  const editor = (data as CanvasNodeDataWithPromptEditor).__promptEditor;
  const config = editor?.selected ? editor.config : null;

  if (data.kind === "text" || !editor || !config) {
    return null;
  }

  const parameters = resolveComposerParameters(data, config);
  const usesV2CanvasImageContract =
    config.variant === "image" &&
    editor.v2ImagePromptOnly === true;
  const imageModelOptions = (config.modelOptions || []) as Array<
    Pick<CanvasImageModelOption, "value" | "label"> & Partial<Omit<CanvasImageModelOption, "value" | "label">>
  >;
  const selectedImageModel = findCanvasImageModelOption(imageModelOptions, parameters.routeKey) || imageModelOptions[0];
  const supportsV2ImageReferences = Number(selectedImageModel?.referenceImageLimit) > 0;
  const videoModelState =
    config.variant === "video" ? resolveSelectedVideoModelOption(data, config) : null;
  const videoMediaSlots =
    videoModelState ? resolveCanvasVideoMediaSlots(videoModelState.selectedModelOption, videoModelState.parameters) : [];
  const audioModelState =
    config.variant === "audio" ? resolveSelectedAudioModelOption(data, config) : null;
  const audioMediaSlots =
    audioModelState ? resolveCanvasAudioMediaSlots(audioModelState.selectedModelOption) : [];
  const referenceSlots: CanvasPromptComposerReferenceSlot[] =
    config.variant === "video"
      ? videoMediaSlots.map((slot) => ({
          ...slot,
          urls: getCanvasReferenceUrlsForSlot(data, slot.key),
          assetIds: getCanvasReferenceAssetIdsForSlot(data, slot.key),
          originalUrls: data.referenceMediaOriginalUrlsBySlot?.[slot.key],
          onRemove: editor.onReferenceMediaRemove
            ? (url) => editor.onReferenceMediaRemove?.(nodeId, slot, url)
            : undefined,
          onReorder: editor.onReferenceMediaReorder
            ? (orderedUrls) => editor.onReferenceMediaReorder?.(nodeId, slot, orderedUrls)
            : undefined
        }))
      : config.variant === "audio"
        ? audioMediaSlots.map((slot) => ({
            ...slot,
            urls: getCanvasReferenceUrlsForSlot(data, slot.key),
            assetIds: data.referenceMediaAssetIdsBySlot?.[slot.key],
            originalUrls: data.referenceMediaOriginalUrlsBySlot?.[slot.key],
            onRemove: editor.onReferenceMediaRemove
              ? (url) => editor.onReferenceMediaRemove?.(nodeId, slot as CanvasVideoMediaSlot, url)
              : undefined,
            onReorder: editor.onReferenceMediaReorder
              ? (orderedUrls) =>
                  editor.onReferenceMediaReorder?.(
                    nodeId,
                    slot as CanvasVideoMediaSlot,
                    orderedUrls
                  )
              : undefined
          }))
      : [];
  const referenceImageUrls =
    config.variant === "image" || config.variant === "video"
      ? getCanvasExplicitImageReferenceUrls(data)
      : [];
  const sourceMedia = normalizeTextSourceMedia(data);
  const submitPrompt = editor.canSubmit && editor.onPromptSubmit ? () => editor.onPromptSubmit?.(nodeId) : undefined;
  const viewportZoom = normalizeViewportZoom(editor.viewportZoom);
  const anchorStyle = {
    "--canvas-node-prompt-anchor-gap": `${canvasPromptGap / viewportZoom}px`,
    "--canvas-node-prompt-anchor-scale": `${1 / viewportZoom}`
  } as CSSProperties;

  return (
    <CanvasPromptSurface docked={Boolean(editor.dockToWorkspace)} style={anchorStyle} title={String(data.title || "生成节点")} viewportZoom={viewportZoom}
      onPreviewError={url => editor.onRefreshReferencePreview?.(nodeId, url)}>
      <CanvasPromptComposer
        speechToken={editor.token} speechScopeKey={`${editor.speechScopeKey || "canvas"}:${nodeId}`}
        onSelectSpeechSample={editor.onSelectSpeechSample ? () => editor.onSelectSpeechSample?.(nodeId) : undefined}
        beforeCreateSpeechVoice={editor.beforeCreateSpeechVoice}
        ariaLabel={config.ariaLabel}
        label={config.label}
        modeLabel={config.modeLabel}
        value={String(data.prompt || "")}
        placeholder={config.placeholder}
        templates={config.templates}
        variant={config.variant}
        videoModelNotice={config.videoModelNotice}
        panorama720={config.panorama720}
        referenceImageCount={config.variant === "image" || config.variant === "video" ? new Set(data.referenceAssetIds || []).size : undefined}
        imageFeatureMode={usesV2CanvasImageContract ? supportsV2ImageReferences ? "references" : "prompt-only" : "full"}
        modelCatalogStatus={editor.modelCatalogStatus}
        onSkillSelect={editor.onSkillSelect ? action => editor.onSkillSelect?.(nodeId, action) : undefined}
        parameters={parameters}
        modelOptions={config.modelOptions}
        hideParameterSettings={config.hideParameterSettings}
        onChange={(prompt) => editor.onPromptChange(nodeId, prompt)}
        mentionSuggestions={editor.mentionSuggestions}
        getMentionSuggestions={editor.getMentionSuggestions}
        mentionScopeKey={`${editor.mentionScopeKey || "canvas"}:${nodeId}`}
        onMentionSelect={editor.onMentionSelect ? suggestion => editor.onMentionSelect!(nodeId, suggestion) : undefined}
        onParameterChange={(patch) => editor.onParameterChange?.(nodeId, patch)}
        referenceSlots={referenceSlots}
        sourceMedia={sourceMedia}
        referenceImageUrls={referenceImageUrls}
        referenceImageOriginalUrls={data.referenceImageOriginalUrls}
        onReferenceImageRemove={
          (config.variant === "image" || config.variant === "video") && editor.onReferenceImageRemove
            ? (imageUrl) => editor.onReferenceImageRemove?.(nodeId, imageUrl)
            : undefined
        }
        onReferenceImageReorder={
          (config.variant === "image" || config.variant === "video") &&
          editor.onReferenceImageReorder
            ? (orderedUrls) => editor.onReferenceImageReorder?.(nodeId, orderedUrls)
            : undefined
        }
        onSubmit={submitPrompt}
        submitting={Boolean(editor.submitting)}
      />
    </CanvasPromptSurface>
  );
}

const SubscribedCanvasPromptAnchor = memo(function SubscribedCanvasPromptAnchor({ nodeId, store }: { nodeId: string; store: CanvasRuntimeMediaStore }) {
  const subscribe = useCallback((listener: () => void) => store.subscribe(nodeId, listener), [store, nodeId]);
  const read = useCallback(() => store.getActiveNode(nodeId), [store, nodeId]);
  const data = useSyncExternalStore(subscribe, read, read);
  return data ? <CanvasNodePromptAnchorContent nodeId={nodeId} data={data} /> : null;
});

export function CanvasNodePromptAnchor(props: { nodeId: string; data: CanvasNodeData; selected?: boolean }) {
  const store = useContext(CanvasRuntimeMediaContext);
  return store ? <SubscribedCanvasPromptAnchor nodeId={props.nodeId} store={store} /> : <CanvasNodePromptAnchorContent {...props} />;
}
