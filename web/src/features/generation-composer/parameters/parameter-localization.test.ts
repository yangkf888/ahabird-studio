import { describe, expect, it } from "vitest";

import { localizeDirectGenerationModeOptions } from "./parameter-localization";

const labels = {
  textToImage: "Text to image",
  imageToImage: "Image to image",
  textToVideo: "Text to video",
  imageToVideo: "Image to video",
  imageToVideoFrames: "Image to video / keyframes",
  firstLastFrames: "First and last frames",
  referenceToVideo: "Reference images to video",
  multimodalReference: "Multimodal references",
  multiImageReference: "Multiple image references",
  reference: "Reference to video",
  edit: "Edit video"
};

describe("localizeDirectGenerationModeOptions", () => {
  it("localizes the three HappyHorse 1.1 modes without collapsing their meaning", () => {
    expect(
      localizeDirectGenerationModeOptions(
        [
          { value: "t2v", label: "文生视频" },
          { value: "first-last-frame", label: "首尾帧" },
          { value: "reference", label: "多图参考" }
        ],
        labels
      )
    ).toEqual([
      { value: "t2v", label: "Text to video" },
      { value: "first-last-frame", label: "First and last frames" },
      { value: "reference", label: "Multiple image references" }
    ]);
  });
});
