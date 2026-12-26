import type { RuntimeModelSceneCatalogResponse } from "../model-scenes/catalog";
import { readPublicModelCapabilityContract, type V2PublicModelCapabilityContract } from "../model-scenes/model-capability";

const ROUTE = /^msr_[A-Za-z0-9_-]{24}$/u;
const CLONE = /^cloned:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
export type CanvasSpeechValues = Readonly<{ voice: string; rate: string; instruction: string }>;
export type V2CanvasAudioCatalog = Readonly<{ catalogVersion: string; sceneKey: "canvas.audio";
  defaultRouteKey: string; choices: readonly Readonly<{ routeKey: string; label: string; modelCapability: V2PublicModelCapabilityContract }>[] }>;
const invalid = () => new TypeError("Canvas Audio generation input is unavailable");
export function readV2CanvasAudioCatalog(catalog: RuntimeModelSceneCatalogResponse): V2CanvasAudioCatalog {
  const scene = catalog.scenes["canvas.audio"];
  if (!/^v1\.[A-Za-z0-9_-]{24}$/u.test(catalog.catalogVersion || "") || !scene || scene.capability !== "audio" ||
    scene.sceneType !== "selectable" || !scene.visibleToUser || !scene.allowUserSelection || !scene.options.length) throw invalid();
  const choices = scene.options.map(option => {
    if (!ROUTE.test(option.routeKey || "") || option.model !== option.routeKey || option.bindingId !== option.routeKey ||
      option.providerId !== "" || option.providerLabel !== "" || option.credentialLabel !== "" || option.generationTool !== "wbt_22") throw invalid();
    const modelCapability = readPublicModelCapabilityContract(option.modelCapability);
    if (modelCapability.schema.inputContractVersion !== "speech.v1" || !modelCapability.schema.fields.some(field => field.path === "voice")) throw invalid();
    return { routeKey: option.routeKey!, label: option.label, modelCapability };
  });
  if (new Set(choices.map(choice => choice.routeKey)).size !== choices.length || !choices.some(choice => choice.routeKey === scene.defaultRouteKey)) throw invalid();
  return { catalogVersion: catalog.catalogVersion!, sceneKey: "canvas.audio", defaultRouteKey: scene.defaultRouteKey!, choices };
}
export function resolveCanvasSpeechValues(capability: V2PublicModelCapabilityContract | undefined,
  input: Partial<CanvasSpeechValues> = {}): CanvasSpeechValues {
  const fields = capability?.schema.fields;
  const voice = fields?.find(field => field.path === "voice");
  const rate = fields?.find(field => field.path === "rate");
  return { voice: input.voice ?? String(voice?.default || ""), rate: String(input.rate ?? rate?.default ?? "1"), instruction: input.instruction ?? "" };
}
export function createV2CanvasAudioIntent({ catalog, routeKey, ...input }: { catalog: V2CanvasAudioCatalog; routeKey: string } & Partial<CanvasSpeechValues>) {
  const choice = catalog.choices.find(item => item.routeKey === routeKey);
  if (!choice || !ROUTE.test(routeKey)) throw invalid();
  const fields = choice.modelCapability.schema.fields;
  const voiceField = fields.find(field => field.path === "voice");
  const rateField = fields.find(field => field.path === "rate");
  const params = resolveCanvasSpeechValues(choice.modelCapability, input);
  if (!(voiceField?.enum?.includes(params.voice) || voiceField?.allowCustomVoices && CLONE.test(params.voice)) ||
    !rateField?.enum?.includes(params.rate) || params.instruction.length > 1000 || params.instruction.includes("\0")) throw invalid();
  return { catalogVersion: catalog.catalogVersion, sceneKey: "canvas.audio" as const, routeKey, type: "audio" as const, params };
}
