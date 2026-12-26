import { localScope } from "../../lib/api"
export function useUploadAccess(_scope: string | null, _copy?: unknown) {
  return { canUpload: true, message: "", getDeniedMessage: () => "", scopeKey: localScope }
}
