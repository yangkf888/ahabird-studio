import { describe, expect, it } from "vitest";

import {
  IMAGE_PROMPT_SHORTCUTS,
  IMAGE_STORYBOARD_STYLE_OPTIONS,
  extractImageShortcutPreviewPrompt,
  extractImageShortcutUserPrompt,
  normalizeImageStoryboardStyleId,
  resolveImageShortcutUserPromptForSubmit
} from "./image-prompt-shortcuts";

describe("imagePromptShortcuts", () => {
  it("exposes the image prompt shortcuts in the expected order", () => {
    expect(IMAGE_PROMPT_SHORTCUTS.map((shortcut) => shortcut.label)).toEqual([
      "多视角",
      "故事板",
      "白底宫格"
    ]);
  });

  it("exposes storyboard style options for the expanded storyboard shortcut", () => {
    expect(IMAGE_STORYBOARD_STYLE_OPTIONS.map((style) => style.label)).toEqual([
      "自动匹配",
      "UGC真实",
      "广告商业",
      "漫剧分镜",
      "通用分镜"
    ]);
  });

  it("normalizes unknown storyboard styles to auto", () => {
    expect(normalizeImageStoryboardStyleId("commercial")).toBe("commercial");
    expect(normalizeImageStoryboardStyleId("unknown")).toBe("auto");
    expect(normalizeImageStoryboardStyleId(null)).toBe("auto");
  });

  it("keeps ordinary preview prompts visible even when they mention storyboard terms", () => {
    const userPrompt = [
      "Core Story: dirty car -> controlled wash -> clean result.",
      "Panel 1: show the dusty mat.",
      "Reference Images: use image 1 as product and image 2 as creator.",
      "User Prompt: keep this text exactly as user input."
    ].join("\n");

    expect(extractImageShortcutPreviewPrompt(userPrompt)).toBe(userPrompt);
    expect(extractImageShortcutUserPrompt(userPrompt)).toBe(userPrompt);
  });

  it("preserves grid instructions in current preview and input readers while trimming surrounding whitespace", () => {
      const userPrompt = "  Use a strict 3x3 grid layout in contact sheet style.\nReference Images: keep the supplied product photos.  ";
      expect(extractImageShortcutUserPrompt(userPrompt)).toBe(userPrompt.trim());
      expect(extractImageShortcutPreviewPrompt(userPrompt)).toBe(userPrompt.trim());
    });

  it("uses the preserved draft prompt for submit when the visible prompt is empty", () => {
    const userPrompt = [
      "Create one 15-second vertical 9:16 TikTok Shop UGC video.",
      "Timeline:",
      "0-2s: Open with a dusty car mat.",
      "2-6s: Show the cordless pressure washer spraying water."
    ].join("\n");
    const resolvedPrompt = resolveImageShortcutUserPromptForSubmit({
      quickPrompt: null,
      draftPrompt: userPrompt,
      visiblePrompt: ""
    });

    expect(resolvedPrompt).toBe(userPrompt);
  });

  it("uses the visible form prompt for submit even when state drafts are empty", () => {
    const userPrompt = "Create one 15-second vertical 9:16 TikTok Shop UGC video.";

    expect(
      resolveImageShortcutUserPromptForSubmit({
        formPrompt: userPrompt,
        quickPrompt: null,
        draftPrompt: "",
        visiblePrompt: ""
      })
    ).toBe(userPrompt);
  });

  it("treats an empty visible form prompt as an intentional empty prompt", () => {
    expect(
      resolveImageShortcutUserPromptForSubmit({
        formPrompt: "",
        quickPrompt: "old prompt",
        draftPrompt: "old prompt",
        visiblePrompt: "old prompt"
      })
    ).toBe("");
  });

  it("does not resurrect an old visible prompt after the user intentionally clears the field", () => {
    expect(
      resolveImageShortcutUserPromptForSubmit({
        quickPrompt: "",
        draftPrompt: "",
        visiblePrompt: "old product video prompt"
      })
    ).toBe("");
  });
});
