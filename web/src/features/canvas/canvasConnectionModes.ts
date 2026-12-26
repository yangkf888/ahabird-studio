import { resolveCanvasVideoParameters, type CanvasVideoModelOption } from "./canvasVideoModelOptions";
import type { CanvasNodeData } from "./types";

export function getCanvasVideoReferenceMode(option: Partial<CanvasVideoModelOption> | null | undefined): string | null {
  for (const value of ["multimodal", "reference", "REFERENCE_2_VIDEO"]) {
    if (option?.generationModeOptions?.some(mode => mode.value === value)) return value;
  }
  return null;
}

/** Candidates remain within this exact catalog choice, never another model. */
export function getCanvasVideoConnectionModeVariants(option: CanvasVideoModelOption | null, data: CanvasNodeData): Partial<CanvasNodeData>[] {
  if (!option) return [];
  const preference = ["multimodal", "reference", "REFERENCE_2_VIDEO", "i2v", "frames"];
  // Keep the currently declared reference operation available to normalization,
  // including after a model change leaves references in another slot layout.
  return option.generationModeOptions.filter(mode => mode.value !== data.generationMode ||
    ["multimodal", "reference", "REFERENCE_2_VIDEO"].includes(mode.value))
    .sort((a, b) => {
      const left = preference.indexOf(a.value), right = preference.indexOf(b.value);
      return (left < 0 ? preference.length : left) - (right < 0 ? preference.length : right);
    }).map(mode => resolveCanvasVideoParameters(option, {
      generationMode: mode.value, aspectRatio: data.aspectRatio, resolution: data.resolution,
      duration: data.duration, advanced: data.advanced, multiPrompt: data.multiPrompt
    }));
}
