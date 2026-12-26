import type { GenerationComposerOption } from "../GenerationComposer";
import type { GenerationParameterField } from "../GenerationParameterFields";
import type { GenerationCatalog } from "../../../localization/catalogs/generation";

export type DirectGenerationModeLabels = {
  textToImage: string;
  imageToImage: string;
  textToVideo: string;
  imageToVideo: string;
  imageToVideoFrames: string;
  firstLastFrames: string;
  referenceToVideo: string;
  multimodalReference: string;
  multiImageReference: string;
  reference: string;
  edit: string;
};

export function localizeDirectGenerationModeOptions(
  options: readonly GenerationComposerOption[],
  labels: DirectGenerationModeLabels
): GenerationComposerOption[] {
  return options.map((option) => {
    const value = option.value.trim().toLowerCase();
    if (value === "t2v" || value === "text_2_video") return { ...option, label: labels.textToVideo };
    if (value === "i2v" || value === "image_2_video") {
      return {
        ...option,
        label: String(option.label).includes("首尾帧") ? labels.imageToVideoFrames : labels.imageToVideo
      };
    }
    if (value === "t2i") return { ...option, label: labels.textToImage };
    if (value === "i2i") return { ...option, label: labels.imageToImage };
    if (value === "frames" || value === "first-last-frame" || value === "first_and_last_frames_2_video") {
      return { ...option, label: labels.firstLastFrames };
    }
    if (value === "multimodal") return { ...option, label: labels.multimodalReference };
    if (value === "reference_2_video") return { ...option, label: labels.referenceToVideo };
    if (value === "reference") {
      return {
        ...option,
        label: String(option.label).includes("多图") ? labels.multiImageReference : labels.reference
      };
    }
    if (value === "edit") return { ...option, label: labels.edit };
    return option;
  });
}

export type GenerationAdvancedParameterCopy =
  GenerationCatalog["generationDock"]["parameters"]["advanced"];

export function localizeGenerationParameterFields(
  fields: readonly GenerationParameterField[],
  copy: GenerationAdvancedParameterCopy
): GenerationParameterField[] {
  return fields.map((field) => {
    const localizedLabel = copy.fields[field.id] || field.label;
    const localizedHelperText = field.helperText;

    if (field.type === "choices" || field.type === "select" || field.type === "discrete-range") {
      return {
        ...field,
        label: localizedLabel,
        helperText: localizedHelperText,
        options: field.options.map((option) => {
          const normalizedValue = String(option.value || "").trim().toLowerCase();
          const localizedOption = copy.options[`${field.id}:${normalizedValue}`] ||
            copy.options[normalizedValue] ||
            option.label;
          return { ...option, label: localizedOption };
        })
      } as GenerationParameterField;
    }

    if (field.type === "text" || field.type === "textarea") {
      const placeholderKey = field.id === "emotion" &&
        typeof field.placeholder === "string" &&
        field.placeholder.includes("参考")
        ? "emotion-reference"
        : field.id;
      const localizedPlaceholder = copy.placeholders[placeholderKey] || field.placeholder;
      return {
        ...field,
        label: localizedLabel,
        helperText: localizedHelperText,
        placeholder: localizedPlaceholder
      } as GenerationParameterField;
    }

    return {
      ...field,
      label: localizedLabel,
      helperText: localizedHelperText
    } as GenerationParameterField;
  });
}
