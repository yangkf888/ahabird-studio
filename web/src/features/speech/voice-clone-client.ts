import { apiRequest } from "../../lib/api";

export type VoiceClone = Readonly<{ id: string; name: string; status: "creating" | "ready" | "failed" | "uncertain";
  voiceRef: string; targetModel: "speech-31-v1"; createdAt: string; errorCode: string | null }>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const plain = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));
const invalid = () => new TypeError("克隆音色响应无效，请刷新重试。");
export const readVoiceClone = (value: unknown): VoiceClone => {
  if (!plain(value) || Object.keys(value).sort().join() !== "createdAt,errorCode,id,name,status,targetModel,voiceRef" ||
    !UUID.test(String(value.id)) || value.voiceRef !== `cloned:${value.id}` ||
    typeof value.name !== "string" || !value.name.trim() || value.name.length > 80 ||
    !["creating", "ready", "failed", "uncertain"].includes(String(value.status)) ||
    value.targetModel !== "speech-31-v1" || typeof value.createdAt !== "string" ||
    !Number.isFinite(Date.parse(value.createdAt)) || (value.errorCode !== null &&
      (typeof value.errorCode !== "string" || !/^[A-Z][A-Z0-9_]{1,127}$/u.test(value.errorCode)))) throw invalid();
  return Object.freeze({ ...value }) as VoiceClone;
};
export const createVoiceCloneClient = () => Object.freeze({
  list: async (token: string) => {
    const value = await apiRequest<{ items: unknown[] }>("/voice-clones", { token });
    if (!Array.isArray(value.items)) throw invalid();
    const items = value.items.map(readVoiceClone);
    if (new Set(items.map(item => item.id)).size !== items.length) throw invalid();
    return items;
  },
  create: async (token: string, input: { name: string; assetId: string }, idempotencyKey: string) => {
    if (!UUID.test(input.assetId) || !input.name.trim() || input.name.length > 80 || !idempotencyKey) throw invalid();
    const settings=await apiRequest<{version:string;baseUrl:string;audioTarget?:{channelName:string;groupName:string;baseUrl:string};overrides:{audio?:{baseUrl:string}}}>("/settings")
    const target = settings.audioTarget
      ? settings.audioTarget.channelName + " / " + settings.audioTarget.groupName + "（" + settings.audioTarget.baseUrl + "）"
      : settings.overrides.audio?.baseUrl ?? settings.baseUrl;
    if(!window.confirm(`要把这段音频发送到 ${target} 创建音色「${input.name}」吗？请确认已获得声音使用授权。服务商可能收费。`))throw new Error("已取消音色创建。")
    const value = await apiRequest<{ item: unknown }>("/voice-clones", { token, method: "POST",
      headers: { "Idempotency-Key": idempotencyKey }, body: {...input,version:settings.version,consent:true} });
    return readVoiceClone(value.item);
  }
});
