import { Plus } from "lucide-react";
import { GenerationReferenceSlots, type GenerationReferenceSlot, type GenerationReferenceSlotsCopy } from "./GenerationReferenceSlots";
import "./reference-attachments.css";

export function ReferenceAttachments({ slots, onAdd, disabled, ariaLabel = "参考素材", copy, title = "添加参考素材" }: {
  slots: readonly GenerationReferenceSlot[];
  onAdd: () => void;
  disabled: boolean;
  ariaLabel?: string;
  copy?: GenerationReferenceSlotsCopy;
  title?: string;
}) {
  const selectedSlots = slots.filter(slot => slot.assets.length > 0).map(slot => ({ ...slot, onAdd: undefined }));
  return <div className="generation-reference-attachments" aria-label={ariaLabel}>
    <GenerationReferenceSlots slots={selectedSlots} copy={copy} showOrderBadges leadingContent={
      <button type="button" className="generation-reference-attachments__add" aria-label="添加参考素材" title={title}
        disabled={disabled} onClick={onAdd}><Plus size={21} strokeWidth={1.8} aria-hidden="true" /></button>
    } />
  </div>;
}
