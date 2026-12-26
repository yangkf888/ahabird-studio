// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { canvasPngDataUrlToFile } from "./canvasDerivedImages";
import { createCanvasPanoramaCaptureDataUrl } from "./canvasPanoramaCapture";

const validPngDataUrl = `data:image/png;base64,${btoa(
  String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00)
)}`;

describe("createCanvasPanoramaCaptureDataUrl", () => {
  it("produces PNG data accepted by the persistent derived-image pipeline", () => {
    const toDataURL = vi.fn((type?: string) => (
      type === "image/png" ? validPngDataUrl : "data:image/jpeg;base64,/9j/"
    ));

    const dataUrl = createCanvasPanoramaCaptureDataUrl({ toDataURL });

    expect(toDataURL).toHaveBeenCalledWith("image/png");
    expect(() => canvasPngDataUrlToFile(dataUrl, "720 panorama front")).not.toThrow();
  });
});
