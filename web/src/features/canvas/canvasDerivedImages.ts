import type { AssetUploadResponse } from "../assets/types";

export type CanvasDerivedImageUploader = (token: string, file: File, options: { persistToLibrary?: boolean; requireAssetRecord?: boolean }) => Promise<AssetUploadResponse>;

export type CanvasDerivedImageAsset = {
  url: string;
  assetId?: string;
};

const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function normalizeString(value: unknown): string {
  return String(value || "").trim();
}

function sanitizePngFileName(value: string): string {
  const baseName = normalizeString(value)
    .replace(/[\\/:*?"<>|]+/g, " - ")
    .replace(/\s+/g, " ")
    .replace(/^\.+|\.+$/g, "")
    .trim() || "canvas-image";
  return /\.png$/i.test(baseName) ? baseName : `${baseName}.png`;
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export function canvasPngDataUrlToFile(dataUrl: string, fileName: string): File {
  const normalized = normalizeString(dataUrl);
  const match = normalized.match(/^data:image\/png;base64,([a-z0-9+/=\s]+)$/i);
  if (!match?.[1]) {
    throw new Error("画布图片没有生成有效的 PNG 数据");
  }

  const bytes = decodeBase64(match[1].replace(/\s+/g, ""));
  const hasPngSignature = pngSignature.every((value, index) => bytes[index] === value);
  if (!hasPngSignature) {
    throw new Error("画布图片生成的 PNG 数据已损坏");
  }

  const buffer = new ArrayBuffer(bytes.length);
  new Uint8Array(buffer).set(bytes);
  return new File([buffer], sanitizePngFileName(fileName), { type: "image/png" });
}

export async function persistCanvasDerivedImage(
  token: string,
  dataUrl: string,
  fileName: string,
  uploadAsset: CanvasDerivedImageUploader
): Promise<CanvasDerivedImageAsset> {
  const normalizedToken = normalizeString(token);
  if (!normalizedToken) {
    throw new Error("请先打开本地工作空间再生成画布派生图片");
  }

  if (typeof uploadAsset !== "function") throw new Error("画布派生图片上传能力尚不可用");
  const file = canvasPngDataUrlToFile(dataUrl, fileName);
  const result = await uploadAsset(normalizedToken, file, {
    persistToLibrary: true,
    requireAssetRecord: true
  });
  const url = normalizeString(result.url || result.fileUrl);
  if (!url) {
    throw new Error("画布派生图片上传后没有返回可用地址");
  }

  const assetId = normalizeString(result.assetId);
  if (!assetId) {
    throw new Error("画布派生图片没有登记为正式资产");
  }
  return {
    url,
    assetId
  };
}
