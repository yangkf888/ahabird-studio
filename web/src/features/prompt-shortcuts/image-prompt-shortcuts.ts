export type ImagePromptShortcutId =
  | "multi-view-subject"
  | "storyboard-sheet"
  | "product-white-grid"
  | "panorama-720";

export type ImagePromptShortcut = {
  id: ImagePromptShortcutId;
  label: string;
  fullLabel: string;
  title: string;
};

export type ImageStoryboardStyleId = "auto" | "ugc" | "commercial" | "comic" | "general";

export type ImageStoryboardStyleOption = {
  id: ImageStoryboardStyleId;
  label: string;
  title: string;
};

export const IMAGE_PROMPT_SHORTCUTS: readonly ImagePromptShortcut[] = [
  {
    id: "multi-view-subject",
    label: "多视角",
    fullLabel: "多视角主体图",
    title: "生成主体设定板"
  },
  {
    id: "storyboard-sheet",
    label: "故事板",
    fullLabel: "分镜故事板",
    title: "生成单张分镜故事板"
  },
  {
    id: "product-white-grid",
    label: "白底宫格",
    fullLabel: "宫格商品白底图",
    title: "生成商品白底宫格图"
  }
];

export const IMAGE_STORYBOARD_STYLE_OPTIONS: readonly ImageStoryboardStyleOption[] = [
  { id: "auto", label: "自动匹配", title: "根据用户提示词自动选择 UGC、广告、漫剧或通用风格" },
  { id: "ugc", label: "UGC真实", title: "手持手机感、自然光、真实达人和可信产品演示" },
  { id: "commercial", label: "广告商业", title: "广告级产品叙事、精致布光和品牌质感" },
  { id: "comic", label: "漫剧分镜", title: "漫画/漫剧分镜语言、角色一致和情绪递进" },
  { id: "general", label: "通用分镜", title: "中性故事板，忠实拆解用户提示词" }
];

function normalizePrompt(value: string) {
  return String(value || "").trim();
}

export function normalizeImageStoryboardStyleId(
  value: string | null | undefined
): ImageStoryboardStyleId {
  return IMAGE_STORYBOARD_STYLE_OPTIONS.some((style) => style.id === value)
    ? (value as ImageStoryboardStyleId)
    : "auto";
}

export function normalizeImagePromptShortcutId(
  value: string | null | undefined
): ImagePromptShortcutId | null {
  return value === "panorama-720" || IMAGE_PROMPT_SHORTCUTS.some((shortcut) => shortcut.id === value)
    ? (value as ImagePromptShortcutId)
    : null;
}

export function extractImageShortcutUserPrompt(value: string): string {
  return normalizePrompt(value);
}

export function extractImageShortcutPreviewPrompt(value: string): string {
  return normalizePrompt(value);
}

export function resolveImageShortcutUserPromptForSubmit({
  formPrompt,
  quickPrompt,
  draftPrompt,
  visiblePrompt
}: {
  formPrompt?: string | null;
  quickPrompt: string | null;
  draftPrompt: string;
  visiblePrompt: string;
}): string {
  if (formPrompt !== null && formPrompt !== undefined) {
    return normalizePrompt(formPrompt);
  }

  const normalizedDraftPrompt = normalizePrompt(draftPrompt);

  if (quickPrompt !== null) {
    const normalizedQuickPrompt = normalizePrompt(quickPrompt);
    return normalizedQuickPrompt || normalizedDraftPrompt;
  }

  return normalizedDraftPrompt || normalizePrompt(visiblePrompt);
}
