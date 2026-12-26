import {StudioError} from "../../lib/api";
import { readTaskFailure, type V2TaskFailure } from "../tasks/task-failure";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const NODE_ID = /^[A-Za-z0-9][A-Za-z0-9:._-]{0,127}$/u;
const ROUTE_KEY = /^msr_[A-Za-z0-9_-]{24}$/u;
const plain = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" &&
  !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype);
const exact = (value: Record<string, unknown>, fields: readonly string[]) => {
  const keys = Object.keys(value);
  return keys.length === fields.length && keys.every((key) => fields.includes(key));
};
const timestamp = (value: unknown): value is string => {
  if (typeof value !== "string") return false;
  const date = new Date(value);
  return !Number.isNaN(date.getTime()) && date.toISOString() === value;
};
const safeText = (value: unknown, maximum: number): value is string => typeof value === "string" &&
  value === value.trim() && value.length > 0 && value.length <= maximum && !Array.from(value).some((character) => {
    const point = character.codePointAt(0) ?? 0;
    return point <= 31 || point === 127;
  });
const invalid = () => new StudioError({
  message: "服务响应格式不正确，请稍后重试。", status: 502, code: "V2_RESPONSE_INVALID"
});
const validVideoFacts = (value: Record<string, unknown>) => Number.isSafeInteger(value.durationSeconds) &&
  Number(value.durationSeconds) >= 1 && Number(value.durationSeconds) <= 3600 &&
  safeText(value.resolution, 64) && safeText(value.aspectRatio, 64) &&
  typeof value.generateAudio === "boolean" && typeof value.watermark === "boolean";
type V2CanvasNodeGenerationCommon = Readonly<{
  failure?: V2TaskFailure;
  id: string;
  documentId: string;
  nodeId: string;
  sourceStateVersion: number;
  taskId: string;
  routeKey: string;
  status: "queued" | "running" | "success" | "failed";
  disposition: "current" | "ready_to_apply" | "superseded";
  createdAt: string;
  updatedAt: string;
}>;
export type V2CanvasVideoGenerationItem = V2CanvasNodeGenerationCommon & Readonly<{
  kind: "video";
  duration: number;
  resolution: string;
  ratio: string;
  generateAudio: boolean;
  watermark: boolean;
  result: Readonly<{ mediaId: string; assetId: string }> | null;
}>;
export type V2CanvasTextGenerationItem = V2CanvasNodeGenerationCommon & Readonly<{
  kind: "text";
  result: Readonly<{ nodeId: string; text: string }> | null;
}>;
export type V2CanvasImageGenerationItem = V2CanvasNodeGenerationCommon & Readonly<{
  kind: "image";
  resolution: string;
  ratio: string;
  result: Readonly<{ mediaId: string; assetId: string; additionalImages?: readonly Readonly<{ mediaId: string; assetId: string }>[] }> | null;
}>;
export type V2CanvasAudioGenerationItem = V2CanvasNodeGenerationCommon & Readonly<{ kind: "audio"; result: Readonly<{ mediaId: string; assetId: string }> | null }>;
export type V2CanvasNodeGenerationItem = V2CanvasAudioGenerationItem | V2CanvasVideoGenerationItem |
  V2CanvasTextGenerationItem | V2CanvasImageGenerationItem;

const safeDocumentText = (value: unknown): value is string => typeof value === "string" &&
  value === value.trim() && value.length > 0 && value.length <= 100_000 &&
  !Array.from(value).some((character) => {
    const point = character.codePointAt(0) ?? 0;
    return (point <= 31 && point !== 9 && point !== 10 && point !== 13) || point === 127;
  });

export const readV2CanvasNodeGenerationItem = (value: unknown): V2CanvasNodeGenerationItem => {
  if (plain(value) && Object.hasOwn(value, "failure")) {
    const { failure, ...base } = value;
    const item = readV2CanvasNodeGenerationItem(base);
    if (item.status !== "failed") throw invalid();
    try { return Object.freeze({ ...item, failure: readTaskFailure(failure) }); } catch { throw invalid(); }
  }
  if (!plain(value) || !UUID.test(String(value.id)) || !UUID.test(String(value.documentId)) ||
    !NODE_ID.test(String(value.nodeId)) || !["video", "text", "image", "audio"].includes(String(value.kind)) ||
    !Number.isSafeInteger(value.sourceStateVersion) || Number(value.sourceStateVersion) < 0 ||
    !UUID.test(String(value.taskId)) || !ROUTE_KEY.test(String(value.routeKey)) ||
    !["queued", "running", "success", "failed"].includes(String(value.status)) ||
    !["current", "ready_to_apply", "superseded"].includes(String(value.disposition)) ||
    !timestamp(value.createdAt) || !timestamp(value.updatedAt)) throw invalid();
  const common = {
    id: String(value.id), documentId: String(value.documentId), nodeId: String(value.nodeId),
    sourceStateVersion: Number(value.sourceStateVersion), taskId: String(value.taskId), routeKey: String(value.routeKey),
    status: value.status as V2CanvasNodeGenerationItem["status"],
    disposition: value.disposition as V2CanvasNodeGenerationItem["disposition"],
    createdAt: value.createdAt, updatedAt: value.updatedAt
  };
  if (value.kind === "text") {
    if (!exact(value, ["id", "documentId", "nodeId", "kind", "sourceStateVersion", "taskId", "routeKey",
      "status", "disposition", "result", "createdAt", "updatedAt"])) throw invalid();
    let result: V2CanvasTextGenerationItem["result"] = null;
    if (value.result !== null) {
      if (!plain(value.result) || !exact(value.result, ["nodeId", "text"]) ||
        !NODE_ID.test(String(value.result.nodeId)) || !safeDocumentText(value.result.text)) throw invalid();
      result = Object.freeze({ nodeId: String(value.result.nodeId), text: value.result.text });
    }
    if ((value.status === "success") !== Boolean(result)) throw invalid();
    return Object.freeze({ ...common, kind: "text", result });
  }
  if (value.kind === "audio") {
    if (!exact(value, ["id", "documentId", "nodeId", "kind", "sourceStateVersion", "taskId", "routeKey", "status", "disposition", "result", "createdAt", "updatedAt"])) throw invalid();
    let result: V2CanvasAudioGenerationItem["result"] = null;
    if (value.result !== null) {
      if (!plain(value.result) || !exact(value.result, ["mediaId", "assetId"]) || !UUID.test(String(value.result.mediaId)) || !UUID.test(String(value.result.assetId))) throw invalid();
      result = { mediaId: String(value.result.mediaId), assetId: String(value.result.assetId) };
    }
    if ((value.status === "success") !== Boolean(result)) throw invalid();
    return Object.freeze({ ...common, kind: "audio", result });
  }
  if (value.kind === "image") {
    if (!exact(value, ["id", "documentId", "nodeId", "kind", "sourceStateVersion", "taskId",
      "routeKey", "resolution", "ratio", "status", "disposition", "result", "createdAt", "updatedAt"]) ||
      typeof value.resolution !== "string" || !/^[A-Za-z0-9_.-]{1,16}$/u.test(value.resolution) ||
      typeof value.ratio !== "string" || !(value.ratio === "auto" || /^[1-9]\d{0,4}:[1-9]\d{0,4}$/u.test(value.ratio))) throw invalid();
    let result: V2CanvasImageGenerationItem["result"] = null;
    if (value.result !== null) {
      if (!plain(value.result)) throw invalid();
      const { additionalImages, ...first } = value.result;
      const readMedia = (item: unknown) => {
        if (!plain(item) || !exact(item, ["mediaId", "assetId"]) || !UUID.test(String(item.mediaId)) || !UUID.test(String(item.assetId))) throw invalid();
        return Object.freeze({ mediaId: String(item.mediaId), assetId: String(item.assetId) });
      };
      result = readMedia(first);
      if (additionalImages !== undefined) {
        if (!Array.isArray(additionalImages) || !additionalImages.length || additionalImages.length > 7) throw invalid();
        const images = [result, ...Array.from(additionalImages, readMedia)];
        if ((["assetId", "mediaId"] as const).some(key => new Set(images.map(image => image[key])).size !== images.length)) throw invalid();
        result = Object.freeze({ ...result, additionalImages: Object.freeze(images.slice(1)) });
      }
    }
    if ((value.status === "success") !== Boolean(result)) throw invalid();
    return Object.freeze({ ...common, kind: "image", resolution: String(value.resolution),
      ratio: String(value.ratio), result });
  }
  if (!exact(value, ["id", "documentId", "nodeId", "kind", "sourceStateVersion", "taskId",
    "routeKey", "duration", "resolution", "ratio", "generateAudio", "watermark", "status", "disposition",
    "result", "createdAt", "updatedAt"]) || !validVideoFacts({ durationSeconds: value.duration,
    resolution: value.resolution, aspectRatio: value.ratio, generateAudio: value.generateAudio, watermark: value.watermark })) throw invalid();
  let result: V2CanvasVideoGenerationItem["result"] = null;
  if (value.result !== null) {
    if (!plain(value.result) || !exact(value.result, ["mediaId", "assetId"]) ||
      !UUID.test(String(value.result.mediaId)) || !UUID.test(String(value.result.assetId))) throw invalid();
    result = Object.freeze({ mediaId: String(value.result.mediaId), assetId: String(value.result.assetId) });
  }
  if ((value.status === "success") !== Boolean(result)) throw invalid();
  return Object.freeze({
    ...common, kind: "video",
    duration: Number(value.duration), resolution: String(value.resolution), ratio: String(value.ratio),
    generateAudio: value.generateAudio as boolean, watermark: value.watermark as boolean,
    result
  });
};

