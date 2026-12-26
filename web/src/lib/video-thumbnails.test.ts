// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  buildUploadedVideoThumbnailUrl,
  isImagePreviewUrl,
  isVideoPreviewUrl,
  resolveVideoPosterUrl
} from "./video-thumbnails";

describe("video thumbnail helpers", () => {
  const video = "/api/media/local-asset";
  const poster = "/api/posters/local-asset";

  it("uses the local poster endpoint for Studio videos without forwarding query parameters", () => {
    expect(buildUploadedVideoThumbnailUrl(video)).toBe(poster);
    expect(buildUploadedVideoThumbnailUrl(window.location.origin + video + "?download=1#t=4")).toBe(poster);
    expect(resolveVideoPosterUrl(video, video)).toBe(poster);
  });

  it("keeps explicit image and local posters", () => {
    expect(resolveVideoPosterUrl(video, "/covers/demo.jpg")).toBe("/covers/demo.jpg");
    expect(resolveVideoPosterUrl(video, "/api/posters/other")).toBe("/api/posters/other");
    expect(buildUploadedVideoThumbnailUrl(poster)).toBe("");
  });

  it("does not derive local posters from external, nested or temporary media paths", () => {
    for (const value of [
      "https://example.org" + video,
      "//example.org" + video,
      "blob:http://localhost/demo",
      "/api/inspiration-media/cover",
      "/api/media/one/two",
      "/api/media/%2E%2E",
      "/api/media/",
      "/clips/demo.mov"
    ]) {
      expect(buildUploadedVideoThumbnailUrl(value)).toBe("");
    }
  });

  it("classifies image and video preview urls", () => {
    expect(isVideoPreviewUrl("/clips/reference.mov")).toBe(true);
    expect(isVideoPreviewUrl("blob:http://localhost/demo")).toBe(true);
    expect(isImagePreviewUrl("/covers/demo.jpg")).toBe(true);
    expect(isImagePreviewUrl("data:image/png;base64,abc")).toBe(true);
    expect(isImagePreviewUrl(poster)).toBe(true);
  });
});
