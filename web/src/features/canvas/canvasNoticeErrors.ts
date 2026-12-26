import {normalizeRequestErrorMessage} from "../../lib/api"
export function normalizeCanvasNoticeErrorMessage(error:unknown,fallback:string,_catalog?:unknown,_options?:{ publicGenerationOnly:boolean }){
  return normalizeRequestErrorMessage(error,fallback)
}
