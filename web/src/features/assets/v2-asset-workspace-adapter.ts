import * as assets from "./api"
import { apiRequest } from "../../lib/api"
import type { AssetItem } from "./types"
import type { V2AssetAccess, V2AssetDeletionPreviewResult } from "./v2-asset-client"
import type { DownloadActionOptions } from "../media/browserDownload"
const view = (id: string): V2AssetAccess => ({
  access: "view",
  url: assets.mediaPath(id),
  expiresAt: "9999-01-01T00:00:00.000Z",
})
type DeleteOptions = { isCurrent?: () => boolean; idempotencyKey?: string; subjectReferencesFingerprint?: string }
export const assetAdapter = {
  list: assets.fetchAssetList,
  upload: assets.uploadAssetFile,
  touch: assets.markAssetUsed,
  remove: (scope: string, id: string, _options?: DeleteOptions) => assets.deleteAsset(scope, id),
  removeMany: (_scope: string, assetIds: string[], _options?: DeleteOptions) =>
    apiRequest<{ deletedCount: number }>("/assets/remove", { body: { assetIds } }),
  setFavorite: assets.updateAssetProtection,
  previewDeletion: (_scope: string, assetIds: string[], _options?: DeleteOptions) =>
    apiRequest<V2AssetDeletionPreviewResult>("/assets/usage", { body: { assetIds } }),
  download: (scope: string, asset: AssetItem) => assets.downloadAssetFile(asset, scope),
  downloadMany: (scope: string, ids: string[], options?: DownloadActionOptions) =>
    assets.downloadAssetBundle(scope, ids, options),
  view: async (_scope: string, id: string) => assets.mediaPath(id),
  viewAccess: async (_scope: string, id: string, _signal?: AbortSignal) => view(id),
  viewBatch: async (_scope: string, ids: readonly string[], _signal?: AbortSignal) =>
    new Map(ids.map((id) => [id, view(id)])),
}
export type V2AssetWorkspaceAdapter = typeof assetAdapter
