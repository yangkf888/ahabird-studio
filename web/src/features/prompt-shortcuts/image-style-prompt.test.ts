import { describe, expect, it } from "vitest";
import {
  IMAGE_STYLE_PRESETS,
  IMAGE_STYLE_PRESET_ENGLISH_LABELS
} from "./image-style-presets";
import { readImageStylePrompt, setImageStylePrompt } from "./image-style-prompt";

describe("image style prompt", () => {
  it("recognizes current presets and tokens in existing saved prompts", () => {
    for (const preset of IMAGE_STYLE_PRESETS) {
      expect(readImageStylePrompt(`正文【风格：${preset.label}】`)).toBe(preset.id);
      expect(readImageStylePrompt(`Subject [Style: ${IMAGE_STYLE_PRESET_ENGLISH_LABELS[preset.id]}]`))
        .toBe(preset.id);
    }
  });

  it("reads the first known token while leaving custom styles and ordinary text alone", () => {
    expect(readImageStylePrompt("电影感 Cinematic 【风格：自定义】[Style: Custom]【开心微笑】@图片1"))
      .toBeNull();
    expect(readImageStylePrompt("【风格：自定义】[Style: Cinematic]【风格：水彩】"))
      .toBe("cinematic");
  });

  it("adds a localized token to an empty or populated prompt", () => {
    expect(setImageStylePrompt("", "cinematic")).toBe("【风格：电影感】");
    expect(setImageStylePrompt("A bird", "cinematic")).toBe("A bird 【风格：电影感】");
  });

  it("preserves existing whitespace when appending a new style", () => {
    expect(setImageStylePrompt("  主体\n\t", "watercolor"))
      .toBe("  主体\n\t【风格：水彩】");
    expect(setImageStylePrompt(" \n ", "cinematic"))
      .toBe(" \n 【风格：电影感】");
  });

  it("switches style at the existing position without changing neighboring content", () => {
    const prompt = "  @图片1\n【风格：电影感】\t【开心微笑】 保留产品\n";
    expect(setImageStylePrompt(prompt, "watercolor"))
      .toBe("  @图片1\n【风格：水彩】\t【开心微笑】 保留产品\n");
    expect(setImageStylePrompt("[Style: Cinematic] 主体", "watercolor"))
      .toBe("【风格：水彩】 主体");
  });

  it("collapses repeated known tokens without deleting custom styles, expressions, or references", () => {
    const prompt = "【风格：电影感】\n@图片1 [Style: Watercolor]【开心微笑】【风格：自定义】[Style: Custom]";
    expect(setImageStylePrompt(prompt, "gongbi"))
      .toBe("【风格：古典工笔】\n@图片1 【开心微笑】【风格：自定义】[Style: Custom]");
  });

  it("does not duplicate a repeatedly selected style", () => {
    const prompt = "A bird [Style: Cinematic]  ";
    expect(setImageStylePrompt(prompt, "cinematic")).toBe("A bird 【风格：电影感】  ");
    const selected = setImageStylePrompt("主体", "cinematic");
    expect(setImageStylePrompt(selected, "cinematic")).toBe(selected);
  });

  it("clears only known style tokens and preserves all other characters", () => {
    const prompt = "  【风格：电影感】@图片1\n【开心微笑】 [Style: Watercolor]\t【风格：自定义】[Style: Custom]  ";
    expect(setImageStylePrompt(prompt, null))
      .toBe("  @图片1\n【开心微笑】 \t【风格：自定义】[Style: Custom]  ");
    expect(setImageStylePrompt("[Style: Cinematic]", null)).toBe("");
  });

  it("keeps prompts with no known style unchanged when clearing", () => {
    const prompt = "  保留电影感 [Style: Custom]\n【风格：我的风格】@图片1【开心微笑】\t";
    expect(setImageStylePrompt(prompt, null)).toBe(prompt);
    expect(readImageStylePrompt(prompt)).toBeNull();
  });
});
