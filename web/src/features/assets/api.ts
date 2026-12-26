import { apiRequest } from "../../lib/api"
import { triggerBrowserDownload, assertDownloadCurrent, type DownloadActionOptions } from "../media/browserDownload"
import type {
  AssetListResponse,
  AssetType,
  AssetUploadOptions,
  AssetUploadResponse,
  AssetItem,
  AssetUseResponse,
  WorkspaceFeedResponse,
  AssetFavoriteFilter,
  LibraryTypeFilter,
} from "./types"
export type AssetQueryParams = {
  page?: number
  limit?: number
  type?: LibraryTypeFilter
  source?: import("./types").AssetSourceFilter
  favorite?: AssetFavoriteFilter
  search?: string
  includePreviewUrls?: boolean
  previewAssetId?: string
  onProgress?: (page: AssetListResponse) => void
}
export function fetchAssetList(_scope: string, params: AssetQueryParams = {}, signal?: AbortSignal) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params))
    if (typeof value === "string" || typeof value === "number") query.set(key, String(value))
  return apiRequest<AssetListResponse>("/assets?" + query, { signal })
}
export function uploadAssetFile(_scope: string, file: File, _options?: AssetUploadOptions) {
  return apiRequest<AssetUploadResponse>("/assets", {
    body: file,
    headers: { "X-Filename": encodeURIComponent(file.name) },
  })
}
export const deleteAsset = async (_scope: string, id: string) => {
  await apiRequest("/assets/" + id, { method: "DELETE" })
}
export const markAssetUsed = (_scope: string, id: string) =>
  apiRequest<AssetUseResponse>("/assets/" + id, { method: "PATCH", body: { used: true } })
export const updateAssetProtection = (_scope: string, id: string, value: boolean) =>
  apiRequest<AssetUseResponse>("/assets/" + id, { method: "PATCH", body: { favorite: value } })
export function fetchWorkspaceTasks(
  _scope: string,
  options: { cursor?: string | null; limit?: number; onProgress?: (p: WorkspaceFeedResponse) => void } = {},
  signal?: AbortSignal,
) {
  return apiRequest<WorkspaceFeedResponse>(
    "/tasks?limit=" + (options.limit ?? 40) + "&cursor=" + encodeURIComponent(options.cursor || ""),
    { signal },
  )
}
export const mediaPath = (id: string) => "/api/media/" + encodeURIComponent(id)
export function getAssetSelectionPayload(asset: AssetItem) {
  return {
    id: asset.id,
    assetId: asset.id,
    url: asset.publicUrl || mediaPath(asset.id),
    type: (asset.type || "image") as AssetType,
  }
}
export async function downloadAssetFile(asset: AssetItem, _scope: string | null) {
  triggerBrowserDownload(mediaPath(asset.id) + "?download=1", asset.originalName || "素材")
}
export async function downloadAssetBundle(_scope: string, assetIds: string[], options?: DownloadActionOptions) {
  assertDownloadCurrent(options)
  const result = await apiRequest<{ url: string; fileName: string }>("/bundles", { body: { assetIds } })
  assertDownloadCurrent(options)
  triggerBrowserDownload(result.url, result.fileName)
}
