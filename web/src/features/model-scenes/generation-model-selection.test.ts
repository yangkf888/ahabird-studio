import { describe, expect, it } from "vitest";
import {
  buildGenerationPrimaryModelChoiceState,
  resolveSelectedGenerationChoice
} from "./generation-model-selection";
import type { ResolvedGenerationModelChoice } from "./provider-model-choices";
import type { ImageTool, VideoTool } from "./generation-schema";

const choice = (model: string, routeKey: string): ResolvedGenerationModelChoice<"grok_video"> => ({
  value: routeKey,
  label: model,
  model,
  tool: "grok_video",
  providerId: "example-gamma",
  credentialLabel: "default",
  routeKey
});

const choiceWithDefaults = (
  model: string,
  routeKey: string,
  flags: Partial<ResolvedGenerationModelChoice<"grok_video">> = {}
): ResolvedGenerationModelChoice<"grok_video"> => ({
  ...choice(model, routeKey),
  ...flags
});

describe("buildGenerationPrimaryModelChoiceState", () => {
  it("keeps the resolved image product selected when history stores a member alias", () => {
    const first = { value: "first-product", model: "msr_first", label: "First", tool: "image_nano_2" as const };
    const selected = { value: "aggregate::image::second", model: "msr_text", label: "Second", tool: "image_gpt_image_2" as const,
      routeKeys: ["msr_text", "msr_edit"] };
    const config = { ...selected, model: "msr_edit", routeKey: "msr_edit" };
    const result = buildGenerationPrimaryModelChoiceState({ activePrimary: "image", imageModelOptions: [first, selected],
      selectedImageChoice: "msr_edit", selectedImageConfig: config, videoModelOptions: [], selectedVideoChoice: "",
      selectedVideoConfig: { value: "", model: "", label: "", tool: "seedance_video" } });
    expect(result.currentPrimaryChoiceValue).toBe(selected.value);
    expect(result.selectedPrimaryModelChoice?.model).toBe("msr_edit");
  });
  const firstVideo = {
    value: "video::example-gamma::default::first",
    label: "First Video",
    model: "first-video",
    tool: "sora_series" as VideoTool
  };
  const secondVideo = {
    value: "video::example-gamma::default::second",
    label: "Second Video",
    model: "second-video",
    tool: "grok_video" as VideoTool
  };
  const image = {
    value: "image::example-gamma::default::image",
    label: "Image",
    model: "image-model",
    tool: "image_nano_2" as ImageTool
  };

  it("uses the explicit selected video route when it is still available", () => {
    const state = buildGenerationPrimaryModelChoiceState({
      activePrimary: "video",
      imageModelOptions: [image],
      selectedImageChoice: "",
      selectedImageConfig: image,
      selectedVideoChoice: secondVideo.value,
      selectedVideoConfig: firstVideo,
      videoModelOptions: [firstVideo, secondVideo]
    });

    expect(state.primaryModelChoices).toEqual([firstVideo, secondVideo]);
    expect(state.currentPrimaryChoiceValue).toBe(secondVideo.value);
    expect(state.selectedPrimaryModelChoice).toBe(secondVideo);
  });

  it("returns empty state outside visual tabs", () => {
    const state = buildGenerationPrimaryModelChoiceState({
      activePrimary: "prompt",
      imageModelOptions: [image],
      selectedImageChoice: image.value,
      selectedImageConfig: image,
      selectedVideoChoice: firstVideo.value,
      selectedVideoConfig: firstVideo,
      videoModelOptions: [firstVideo]
    });

    expect(state.primaryModelChoices).toEqual([]);
    expect(state.currentPrimaryChoiceValue).toBe("");
    expect(state.selectedPrimaryModelChoice).toBeNull();
  });
});

describe("resolveSelectedGenerationChoice", () => {
  const choices = [
    choice("bytedance/seedance-1.5-pro", "video::example-gamma::default::bytedance/seedance-1.5-pro"),
    choice("gemini-omni-video", "video::example-gamma::default::gemini-omni-video")
  ];

  it("uses selected route key before payload model", () => {
    expect(resolveSelectedGenerationChoice({
      choices,
      selectedValue: "video::example-gamma::default::gemini-omni-video",
      payloadModel: "bytedance/seedance-1.5-pro",
      defaultModel: "bytedance/seedance-1.5-pro"
    })?.model).toBe("gemini-omni-video");
  });

  it("falls back to payload-compatible choice only when no explicit selection exists", () => {
    expect(resolveSelectedGenerationChoice({
      choices,
      selectedValue: "",
      payloadModel: "gemini-omni-video",
      defaultModel: "bytedance/seedance-1.5-pro"
    })?.model).toBe("gemini-omni-video");
  });

  it("uses configured default model when neither selection nor payload matches", () => {
    expect(resolveSelectedGenerationChoice({
      choices,
      selectedValue: "",
      payloadModel: "missing-model",
      defaultModel: "bytedance/seedance-1.5-pro"
    })?.model).toBe("bytedance/seedance-1.5-pro");
  });

  it("uses scene option order instead of stale default flags when there is no explicit selection", () => {
    const orderedChoices = [
      choiceWithDefaults("video-reference-alt", "video::example-beta::default::video-reference-alt"),
      choiceWithDefaults("bytedance/seedance-1.5-pro", "video::example-gamma::default::bytedance/seedance-1.5-pro", {
        isDefault: true,
        isDefaultModel: true
      })
    ];

    expect(resolveSelectedGenerationChoice({
      choices: orderedChoices,
      selectedValue: "",
      payloadModel: ""
    })?.model).toBe("video-reference-alt");
  });
});
