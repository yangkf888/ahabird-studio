// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";
import { canvasPngDataUrlToFile, persistCanvasDerivedImage } from "./canvasDerivedImages";

const upload = vi.fn();
const validPngDataUrl = `data:image/png;base64,${btoa(
  String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00)
)}`;

beforeEach(() => upload.mockReset());

describe("canvasDerivedImages", () => {
  it("rejects svg or corrupt bytes instead of downloading them with a png extension", () => {
    expect(() => canvasPngDataUrlToFile(
      "data:image/svg+xml;charset=utf-8,%3Csvg%3E%3C%2Fsvg%3E",
      "annotation"
    )).toThrow(/PNG/);
    expect(() => canvasPngDataUrlToFile(
      "data:image/png;base64,Y29ycnVwdA==",
      "annotation"
    )).toThrow(/损坏/);
  });

  it("registers every derived png as a persistent library asset and returns its durable URL", async () => {
    upload.mockResolvedValue({
      url: "/api/media/view/derived-image",
      assetId: "derived-asset",
      type: "image"
    });

    await expect(persistCanvasDerivedImage("token", validPngDataUrl, "Crop result", upload)).resolves.toEqual({
      url: "/api/media/view/derived-image",
      assetId: "derived-asset"
    });

    expect(upload).toHaveBeenCalledTimes(1);
    const [token, file, options] = upload.mock.calls[0];
    expect(token).toBe("token");
    expect(file.name).toBe("Crop result.png");
    expect(file.type).toBe("image/png");
    expect(options).toEqual({
      persistToLibrary: true,
      requireAssetRecord: true
    });
  });

  it("rejects an upload response that did not create a formal asset record", async () => {
    upload.mockResolvedValue({
      url: "https://r2.example.com/orphan.png",
      assetId: null,
      type: "image"
    });

    await expect(
      persistCanvasDerivedImage("token", validPngDataUrl, "Annotation result", upload)
    ).rejects.toThrow(/正式资产/);
  });

  it("uses the current asset uploader with mandatory asset registration", async () => {
    const upload = vi.fn().mockResolvedValue({
      url: "https://r2.example.com/derived.png?signature=temporary",
      assetId: "11111111-1111-4111-8111-111111111111",
      type: "image"
    });

    await expect(persistCanvasDerivedImage("v2-token", validPngDataUrl, "Crop result", upload)).resolves.toEqual({
      url: "https://r2.example.com/derived.png?signature=temporary",
      assetId: "11111111-1111-4111-8111-111111111111"
    });
    expect(upload).toHaveBeenCalledWith("v2-token", expect.any(File), {
      persistToLibrary: true,
      requireAssetRecord: true
    });
  });

  it("reports an upload failure without completing the derived image", async () => {
    const upload = vi.fn().mockRejectedValue(new Error("资产上传失败"));
    await expect(persistCanvasDerivedImage("v2-token", validPngDataUrl, "Crop result", upload))
      .rejects.toThrow("资产上传失败");
  });
});

it("fails closed when no current uploader was supplied", async () => {
  await expect(Reflect.apply(persistCanvasDerivedImage, null, ["token", validPngDataUrl, "Crop result"]))
    .rejects.toThrow("上传能力尚不可用");
});
