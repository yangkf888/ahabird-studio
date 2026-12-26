import type { RuntimeModelSceneCatalogResponse } from "../model-scenes/catalog";

const ROUTE_KEY = /^msr_[A-Za-z0-9_-]{24}$/u;
const CATALOG_VERSION = /^v1\.[A-Za-z0-9_-]{24}$/u;

export type CanvasAgentLane = "agent.text" | "agent.vision" | "agent.video";
export function canvasTextInputLane({ referenceImageCount = 0, referenceVideoCount = 0 }: {
  referenceImageCount?: number; referenceVideoCount?: number;
} = {}): CanvasAgentLane {
  return referenceVideoCount > 0 ? "agent.video" : referenceImageCount > 0 ? "agent.vision" : "agent.text";
}

export type V2CanvasTextCatalog = Readonly<{
  catalogVersion: string;
  sceneKey: CanvasAgentLane;
  routeKey: string;
}>;

const invalid = (): never => { throw new TypeError("Canvas Text catalog is unavailable"); };

export function readV2CanvasTextCatalog(
  catalog: RuntimeModelSceneCatalogResponse,
  references: { referenceImageCount?: number; referenceVideoCount?: number } = {}
): V2CanvasTextCatalog {
  const sceneKey = canvasTextInputLane(references);
  const scene = catalog?.scenes?.[sceneKey];
  const option = scene?.defaultOption;
  if (!CATALOG_VERSION.test(String(catalog?.catalogVersion || "")) || !scene ||
    scene.sceneKey !== sceneKey || scene.capability !== "prompt" || scene.sceneType !== "fixed" ||
    scene.allowUserSelection || !option || !ROUTE_KEY.test(String(scene.defaultRouteKey || "")) ||
    option.routeKey !== scene.defaultRouteKey || option.bindingId !== scene.defaultRouteKey ||
    option.model !== scene.defaultRouteKey || option.providerId !== "" ||
    String(option.providerLabel || "") !== "" || String(option.credentialLabel || "") !== "") return invalid();
  return Object.freeze({
    catalogVersion: String(catalog.catalogVersion),
    sceneKey,
    routeKey: String(scene.defaultRouteKey)
  });
}

export function createV2CanvasTextIntent({
  catalog,
  referenceImageCount,
  referenceVideoCount
}: {
  catalog: V2CanvasTextCatalog;
  referenceImageCount: number;
  referenceVideoCount: number;
}) {
  if (catalog.sceneKey !== canvasTextInputLane({ referenceImageCount, referenceVideoCount }) ||
    !CATALOG_VERSION.test(catalog.catalogVersion) ||
    !ROUTE_KEY.test(catalog.routeKey) || !Number.isSafeInteger(referenceImageCount) || referenceImageCount < 0 ||
    !Number.isSafeInteger(referenceVideoCount) || referenceVideoCount < 0 ||
    referenceImageCount + referenceVideoCount > 8) {
    throw new TypeError("Canvas Text intent is invalid");
  }
  return Object.freeze({
    catalogVersion: catalog.catalogVersion,
    sceneKey: catalog.sceneKey,
    routeKey: catalog.routeKey,
    type: "prompt",
    params: Object.freeze({ requestCount: 1, referenceImageCount, referenceVideoCount })
  });
}
