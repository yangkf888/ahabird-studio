import { AudioLines, Image, Plus, Video, X } from "lucide-react";
import { useCallback, useState, type ReactNode } from "react";
import { cn } from "../../lib/cn";
import { GenerationReferencePreview, ReferenceHoverLayer, isBrowserPreviewUrl } from "../../components/ui/reference-hover-preview";
export { getReferenceHoverPlacement } from "../../components/ui/reference-hover-preview";
import { useReferencePointerReorder } from "./useReferencePointerReorder";

export type GenerationReferenceKind = "image" | "video" | "audio";

export type GenerationReferenceAsset = {
  id: string;
  label: string;
  badgeLabel?: string;
  previewUrl?: string;
  originalUrl?: string;
  onRemove?: () => void;
  onReplace?: () => void;
};

export type GenerationReferenceSlot = {
  id?: string;
  kind: GenerationReferenceKind;
  label: string;
  assets: readonly GenerationReferenceAsset[];
  supported?: boolean;
  disabled?: boolean;
  limit?: number | null;
  onAdd?: () => void;
  onReorder?: (fromIndex: number, toIndex: number) => void;
};

export type GenerationReferenceSlotsProps = {
  slots: readonly GenerationReferenceSlot[];
  ariaLabel?: string;
  className?: string;
  copy?: GenerationReferenceSlotsCopy;
  showHoverPreviews?: boolean;
  showOrderBadges?: boolean;
  leadingContent?: ReactNode;
};

export type GenerationReferenceSlotsCopy = {
  addPrefix: string;
  unsupportedPrefix: string;
  replacePrefix: string;
  removePrefix: string;
  appendPrefix: string;
  countSuffix: string;
  limitSuffix: string;
};

const DEFAULT_REFERENCE_COPY: GenerationReferenceSlotsCopy = {
  addPrefix: "添加",
  unsupportedPrefix: "当前模型不支持",
  replacePrefix: "替换",
  removePrefix: "删除",
  appendPrefix: "继续添加",
  countSuffix: "个",
  limitSuffix: "已达到上限"
};

const ICONS = {
  image: Image,
  video: Video,
  audio: AudioLines
} as const;

export function GenerationReferenceSlots({
  slots,
  ariaLabel = "参考素材",
  className,
  copy = DEFAULT_REFERENCE_COPY,
  showHoverPreviews = true,
  showOrderBadges = false,
  leadingContent
}: GenerationReferenceSlotsProps) {
  const [draggedAsset, setDraggedAsset] = useState<{ slotId: string; assetId: string } | null>(null);
  const [dragTarget, setDragTarget] = useState<{ slotId: string; index: number } | null>(null);
  const [hoverPreviewAspectRatios, setHoverPreviewAspectRatios] = useState<Record<string, number>>({});
  const [activePreview, setActivePreview] = useState<{ slotId: string; assetId: string; anchor: HTMLElement } | null>(null);
  const closePreview = useCallback(() => setActivePreview(null), []);
  const pointerReorder = useReferencePointerReorder(slots, closePreview);
  const activeDrag = pointerReorder.preview || draggedAsset;
  const activeSlot = slots.find((slot, index) => (slot.id || `${slot.kind}-${index}`) === activePreview?.slotId);
  const activeAsset = activeSlot?.assets.find(asset => asset.id === activePreview?.assetId);
  const activeUrl = isBrowserPreviewUrl(activeAsset?.originalUrl) ? activeAsset?.originalUrl
    : isBrowserPreviewUrl(activeAsset?.previewUrl) ? activeAsset?.previewUrl : undefined;
  const activeKey = activePreview ? `${activePreview.slotId}:${activePreview.assetId}` : "";
  const assetOrderNumbers: Record<GenerationReferenceKind, number> = {
    image: 0,
    video: 0,
    audio: 0
  };

  return (
    <><div className={cn("generation-reference-slots", className)} aria-label={ariaLabel}>
      {leadingContent}
      {slots.map((slot, slotIndex) => {
        const slotId = slot.id || `${slot.kind}-${slotIndex}`;
        const Icon = ICONS[slot.kind];
        const supported = slot.supported !== false && Boolean(slot.onAdd);
        const atLimit =
          typeof slot.limit === "number" && slot.limit > 0 && slot.assets.length >= slot.limit;
        const previewIds = pointerReorder.preview?.slotId === slotId ? pointerReorder.preview.ids : null;
        const displayAssets = previewIds ? previewIds.map(id => slot.assets.find(asset => asset.id === id)).filter((asset): asset is GenerationReferenceAsset => Boolean(asset)) : slot.assets;

        if (slot.assets.length === 0) {
          return (
            <button
              type="button"
              className="generation-reference-slot generation-reference-slot--empty"
              key={slot.id || slot.kind}
              aria-label={`${copy.addPrefix}${slot.label}`}
              title={supported ? `${copy.addPrefix}${slot.label}` : `${copy.unsupportedPrefix}${slot.label}`}
              disabled={!supported || slot.disabled}
              onClick={slot.onAdd}
            >
              <Plus size={17} className="generation-reference-slot__plus" aria-hidden="true" />
              <Icon size={16} aria-hidden="true" />
              <span>{slot.label}</span>
            </button>
          );
        }

        return (
          <div
            className={cn("generation-reference-slot generation-reference-slot--populated",
              activeDrag?.slotId === slotId && "generation-reference-slot--reordering",
              pointerReorder.preview?.slotId === slotId && "generation-reference-slot--pointer-reordering")}
            key={slot.id || slot.kind}
            aria-label={`${slot.label}: ${slot.assets.length}${copy.countSuffix}`}
          >
            <div className="generation-reference-slot__stack" data-reference-slot-id={slotId}>
              {displayAssets.map((asset, index) => {
                const orderNumber = ++assetOrderNumbers[slot.kind];
                const reorderable = Boolean(
                  slot.onReorder && slot.assets.length > 1 && !slot.disabled
                );
                const isDragging =
                  activeDrag?.slotId === slotId && activeDrag.assetId === asset.id;
                const isDragTarget =
                  dragTarget?.slotId === slotId && dragTarget.index === index && !isDragging;
                const hasHoverPreview = showHoverPreviews && slot.kind !== "audio" &&
                  (isBrowserPreviewUrl(asset.originalUrl) || isBrowserPreviewUrl(asset.previewUrl));
                const openPreview = (anchor: HTMLElement) => {
                  if (hasHoverPreview && !activeDrag && !pointerReorder.isActive() && !pointerReorder.suppressClick()) setActivePreview({ slotId, assetId: asset.id, anchor });
                };

                return (
                  <div
                    className={cn(
                      "generation-reference-asset",
                      reorderable && "generation-reference-asset--draggable",
                      isDragging && "generation-reference-asset--dragging",
                      isDragTarget && "generation-reference-asset--drag-target"
                    )}
                    key={asset.id}
                    data-reference-asset-id={asset.id}
                    draggable={reorderable}
                    onPointerDown={event => pointerReorder.onPointerDown(event, slotId, asset.id)}
                    onClickCapture={event => {
                      if (pointerReorder.suppressClick()) { event.preventDefault(); event.stopPropagation(); }
                    }}
                    tabIndex={hasHoverPreview && !asset.onReplace ? 0 : undefined}
                    aria-label={hasHoverPreview && !asset.onReplace ? asset.label : undefined}
                    onMouseEnter={(event) => openPreview(event.currentTarget)}
                    onMouseLeave={closePreview}
                    onFocus={(event) => openPreview(event.currentTarget)}
                    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) closePreview(); }}
                    onKeyDown={(event) => event.stopPropagation()}
                    onDragStart={(event) => {
                      if (pointerReorder.isActive()) { event.preventDefault(); return; }
                      if (!reorderable) return;
                      closePreview();
                      event.dataTransfer?.setData("text/plain", asset.id);
                      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
                      setDraggedAsset({ slotId, assetId: asset.id });
                      setDragTarget(null);
                    }}
                    onDragOver={(event) => {
                      if (!reorderable || draggedAsset?.slotId !== slotId) return;
                      event.preventDefault();
                      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
                      setDragTarget(current => current?.slotId === slotId && current.index === index
                        ? current : { slotId, index });
                    }}
                    onDrop={(event) => {
                      if (!reorderable || draggedAsset?.slotId !== slotId) return;
                      event.preventDefault();
                      const fromIndex = slot.assets.findIndex(item => item.id === draggedAsset.assetId);
                      if (fromIndex >= 0 && fromIndex !== index) {
                        slot.onReorder?.(fromIndex, index);
                      }
                      setDraggedAsset(null);
                      setDragTarget(null);
                    }}
                    onDragEnd={() => {
                      setDraggedAsset(null);
                      setDragTarget(null);
                    }}
                  >
                    {showOrderBadges ? (
                      <span className="generation-reference-asset__order" aria-hidden="true">
                        {slot.assets[index]?.badgeLabel || orderNumber}
                      </span>
                    ) : null}
                    {asset.onReplace ? (
                      <button
                        type="button"
                        className="generation-reference-asset__replace"
                        aria-label={`${copy.replacePrefix}${asset.label}`}
                        title={`${copy.replacePrefix}${asset.label}`}
                        disabled={slot.disabled}
                        onClick={() => { closePreview(); asset.onReplace?.(); }}
                      >
                        <GenerationReferencePreview kind={slot.kind} url={asset.previewUrl} />
                      </button>
                    ) : (
                      <span className="generation-reference-asset__preview">
                        <GenerationReferencePreview kind={slot.kind} url={asset.previewUrl} />
                      </span>
                    )}
                    {asset.onRemove ? (
                      <button
                        type="button"
                        className="generation-reference-asset__remove"
                        aria-label={`${copy.removePrefix}${asset.label}`}
                        title={`${copy.removePrefix}${asset.label}`}
                        onClick={() => { closePreview(); asset.onRemove?.(); }}
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                );
              })}
              {supported ? (
                <button
                  type="button"
                  className="generation-reference-slot__append"
                  aria-label={`${copy.appendPrefix}${slot.label}`}
                  title={atLimit ? `${slot.label}${copy.limitSuffix}` : `${copy.appendPrefix}${slot.label}`}
                  disabled={slot.disabled || atLimit}
                  onClick={slot.onAdd}
                >
                  <Plus size={17} aria-hidden="true" />
                  <span>{slot.label}</span>
                </button>
              ) : null}
            </div>
            <div className="generation-reference-slot__drag-layer" aria-hidden="true" />
          </div>
        );
      })}
    </div>{showHoverPreviews && activePreview && activeSlot && activeAsset && activeUrl && activeSlot.kind !== "audio"
      ? <ReferenceHoverLayer key={activeKey} anchor={activePreview.anchor} kind={activeSlot.kind} label={activeAsset.label}
          url={activeUrl} aspectRatio={hoverPreviewAspectRatios[activeKey]} onClose={closePreview}
          onAspectRatioChange={ratio => setHoverPreviewAspectRatios(current => current[activeKey] === ratio
            ? current : { ...current, [activeKey]: ratio })} /> : null}</>
  );
}
