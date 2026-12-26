import canvas from "./catalogs/zh-CN/canvas";
import generation from "./catalogs/zh-CN/generation";
import assetCenter from "./catalogs/zh-CN/assetCenter";
const catalogs = {canvas, generation, assetCenter};
export function useCatalog<K extends keyof typeof catalogs>(key:K) {return catalogs[key]}
