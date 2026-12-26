// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { buildRuntimeFetchUrl } from "./runtime";

describe("runtime media fetch urls", () => {
  it("does not proxy same-origin media URLs", () => {
    expect(buildRuntimeFetchUrl("/api/media/demo")).toBe(
      `${window.location.origin}/api/media/demo`
    );
  });

  it("keeps third-party URLs out of local download requests", () => {
    expect(() => buildRuntimeFetchUrl("https://cdn.example.com/render/final.mp4?token=abc", { download: true })).toThrow();
  });
});
